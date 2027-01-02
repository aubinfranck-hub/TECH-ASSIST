import { pool } from '../db/pool.js';
import { createJekoPayment, JekoError, jekoConfigured, webhookAmountUnit, type JekoMethod } from './jeko.js';
import { logAudit } from '../utils/audit.js';

export class CheckoutError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

/**
 * Réserver la commande AVANT tout appel externe. Un double clic ne crée pas
 * deux demandes. Un timeout ne prouve pas qu'aucun paiement n'a été créé :
 * on conserve la réservation pour réconciliation, sans renvoyer un POST.
 * L'appelant a déjà vérifié qu'il possède la commande.
 */
export async function checkoutJeko(orderId: string, method: JekoMethod): Promise<{ url: string }> {
  if (!jekoConfigured()) throw new CheckoutError(503, 'Paiement en ligne indisponible pour le moment.');
  const store = process.env.JEKO_STORE_ID!;
  const unit = webhookAmountUnit()!;
  const client = await pool.connect();
  let amountFcfa: number;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, status, amount_fcfa, jeko_state, jeko_store_id, jeko_method, jeko_checkout_url
       FROM orders WHERE id = $1 FOR UPDATE`, [orderId],
    );
    const row = rows[0];
    if (!row || row.status !== 'pending_payment' || Number(row.amount_fcfa) <= 0) {
      throw new CheckoutError(409, 'Commande indisponible ou déjà traitée.');
    }
    if (row.jeko_state === 'pending' && row.jeko_store_id === store && row.jeko_method === method && row.jeko_checkout_url) {
      await client.query('COMMIT');
      return { url: row.jeko_checkout_url };
    }
    if (row.jeko_state) {
      throw new CheckoutError(409, 'Une demande de paiement existe déjà. Utilisez le même moyen ou contactez notre équipe pour vérifier son état avant de payer à nouveau.');
    }
    amountFcfa = Number(row.amount_fcfa);
    await client.query(
      `UPDATE orders SET jeko_state = 'creating', jeko_store_id = $2,
       jeko_method = $3, jeko_amount_cents = $4, jeko_amount_unit = $5 WHERE id = $1`,
      [orderId, store, method, amountFcfa * 100, unit],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }

  try {
    const payment = await createJekoPayment({ orderId, amountFcfa, method }, fetch, store);
    const { rowCount } = await pool.query(
      `UPDATE orders SET jeko_state = 'pending', jeko_request_id = $2, jeko_checkout_url = $3
       WHERE id = $1 AND jeko_state = 'creating'`, [orderId, payment.id, payment.redirectUrl],
    );
    if (rowCount !== 1) throw new Error('Réservation Jèko indisponible.');
    return { url: payment.redirectUrl };
  } catch (error) {
    // Pas de deuxième appel automatique, même en cas de 5xx/mauvaise réponse/timeout.
    await pool.query(`UPDATE orders SET jeko_state = 'uncertain' WHERE id = $1 AND jeko_state = 'creating'`, [orderId]);
    await logAudit(pool, { actorType: 'system', actorId: 'jeko', orderId, action: 'order.checkout_uncertain' });
    throw new CheckoutError(502, error instanceof JekoError
      ? 'Création du paiement non confirmée. Contactez notre équipe avant de payer à nouveau.'
      : 'Impossible de vérifier la demande de paiement. Contactez notre équipe avant de réessayer.');
  }
}
