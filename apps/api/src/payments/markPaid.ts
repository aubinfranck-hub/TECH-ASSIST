import { pool } from '../db/pool.js';
import { logAudit } from '../utils/audit.js';

export type MarkPaidResult =
  | { ok: true; order: { id: string; status: string; paid_at: Date }; subscription: { id: string; starts_at: Date; ends_at: Date } | null }
  | { ok: false; reason: 'already_processed' | 'checkout_pending' | 'payment_mismatch' };

export interface VerifiedJekoPayment {
  requestId: string;
  transactionId: string;
  storeId: string;
  method: string;
  amount: number;
  currency: 'XOF';
  /** Seulement après GET authentifié du prestataire, pour récupérer une réservation incertaine. */
  reconciled?: true;
}

type PaymentActor = { technicianId: string } | { technicianId: null; jeko: VerifiedJekoPayment };

/**
 * Passe une commande en « payée » (et active l'abonnement lié, le cas échéant). Un seul chemin pour la confirmation
 * manuelle d'un technicien et pour la confirmation automatique du prestataire de paiement : idempotent, la
 * commande n'est payée qu'une fois. `technicianId` est null quand c'est le prestataire qui confirme.
 */
export async function markOrderPaid(orderId: string, by: PaymentActor): Promise<MarkPaidResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Le contrôle du prestataire et le changement d'état partagent le même verrou.
    const locked = await client.query(`SELECT id, status, amount_fcfa, client_email, jeko_state, jeko_store_id,
       jeko_method, jeko_amount_cents, jeko_amount_unit, jeko_request_id, jeko_transaction_id
       FROM orders WHERE id = $1 FOR UPDATE`, [orderId]);
    const current = locked.rows[0];
    const jeko = by.technicianId === null ? by.jeko : null;
    if (!current) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'already_processed' };
    }
    if (jeko) {
      if (current.jeko_state === 'creating' && !jeko.reconciled) {
        await client.query('ROLLBACK');
        return { ok: false, reason: 'checkout_pending' };
      }
      const expectedAmount = current.jeko_amount_unit === 'cents' ? Number(current.jeko_amount_cents)
        : current.jeko_amount_unit === 'fcfa' ? Number(current.jeko_amount_cents) / 100 : NaN;
      const recoverable = jeko.reconciled && ['creating', 'uncertain'].includes(current.jeko_state) && !current.jeko_request_id;
      if ((!['pending','confirmed'].includes(current.jeko_state) && !recoverable) || current.jeko_store_id !== jeko.storeId
          || current.jeko_method !== jeko.method || (!recoverable && current.jeko_request_id !== jeko.requestId)
          || Number(current.jeko_amount_cents) !== Number(current.amount_fcfa) * 100
          || jeko.currency !== 'XOF' || jeko.amount !== expectedAmount || !(expectedAmount > 0)
          || (current.jeko_transaction_id && current.jeko_transaction_id !== jeko.transactionId)) {
        await client.query('ROLLBACK');
        return { ok: false, reason: 'payment_mismatch' };
      }
    } else if (current.jeko_state) {
      // Un technicien ne contourne jamais une demande de paiement ouverte.
      await client.query('ROLLBACK');
      return { ok: false, reason: 'checkout_pending' };
    }
    if (current.status === 'paid') {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'already_processed' };
    }
    // Les renouvellements d'un même compte sont sérialisés pour ne perdre aucune période.
    if (current.client_email) await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['subscription:' + current.client_email]);

    const { rows } = await client.query(
      `UPDATE orders SET status = 'paid', paid_at = now(), paid_by_technician_id = $2,
        jeko_state = CASE WHEN $3::boolean THEN 'confirmed' ELSE jeko_state END,
        jeko_transaction_id = CASE WHEN $3::boolean THEN $4 ELSE jeko_transaction_id END,
        payment_ref = CASE WHEN $3::boolean THEN $4 ELSE payment_ref END,
        jeko_request_id = CASE WHEN $3::boolean THEN $5 ELSE jeko_request_id END
       WHERE id = $1 AND (status = 'pending_payment'
         -- Paiement reçu après l'annulation d'une session partenaire : l'argent est bien encaissé, on le constate.
         OR (status = 'cancelled' AND $3::boolean AND plan_id IN (SELECT id FROM pricing_plans WHERE (metadata->>'viewerSession')::boolean = TRUE)))
       RETURNING id, status, paid_at`,
      [orderId, by.technicianId, jeko !== null, jeko?.transactionId ?? null, jeko?.requestId ?? null],
    );
    if (rows.length === 0) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'payment_mismatch' };
    }
    // Abonnement mensuel : l'activation suit la confirmation du paiement. Un renouvellement avant l'échéance
    // prolonge la période en cours au lieu de la raccourcir.
    const subscription = await client.query(
      `WITH base AS (
         SELECT s.id,
                GREATEST(now(), COALESCE((SELECT max(x.ends_at) FROM subscriptions x
                                          WHERE x.client_email = s.client_email AND x.status = 'active'), now())) AS start_at,
                COALESCE((p.metadata->>'periodDays')::int, 30) AS days
         FROM subscriptions s JOIN pricing_plans p ON p.id = s.plan_id
         WHERE s.order_id = $1 AND s.status = 'pending_payment'
       )
       UPDATE subscriptions s
       SET status = 'active', starts_at = b.start_at, ends_at = b.start_at + make_interval(days => b.days)
       FROM base b WHERE s.id = b.id
       RETURNING s.id, s.starts_at, s.ends_at`,
      [orderId],
    );
    // Complément « technicien » : dès le paiement confirmé, l'assistance concernée comprend un technicien.
    const upgraded = await client.query(
      `UPDATE sessions SET human_included = TRUE
       WHERE id = (SELECT upgrade_session_id FROM orders WHERE id = $1) AND human_included = FALSE
       RETURNING id`,
      [orderId],
    );
    if (upgraded.rows[0]) await logAudit(client, { actorType: 'system', orderId, sessionId: upgraded.rows[0].id, action: 'session.human_added' });
    await logAudit(client, {
      actorType: by.technicianId ? 'technician' : 'system',
      actorId: by.technicianId ?? 'jeko',
      orderId,
      action: 'order.payment_confirmed',
      details: jeko ? { provider: 'jeko', providerRef: jeko.transactionId, paymentRequestId: jeko.requestId } : {},
    });
    if (subscription.rows[0]) {
      await logAudit(client, { actorType: 'system', orderId, action: 'subscription.activated', details: { endsAt: subscription.rows[0].ends_at } });
    }
    await client.query('COMMIT');
    return { ok: true, order: rows[0], subscription: subscription.rows[0] ?? null };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    // Une transaction du prestataire ne peut pas régler deux commandes distinctes.
    if ((err as { code?: string; constraint?: string }).code === '23505'
        && ['idx_orders_jeko_transaction_unique', 'idx_orders_jeko_request_unique'].includes((err as { constraint?: string }).constraint ?? '')) {
      return { ok: false, reason: 'payment_mismatch' };
    }
    throw err;
  } finally {
    client.release();
  }
}
