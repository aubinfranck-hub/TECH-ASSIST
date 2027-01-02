import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { markOrderPaid } from '../payments/markPaid.js';
import { logAudit } from '../utils/audit.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { JekoError, readJekoSuccess } from '../payments/jeko.js';

export const paymentsRouter = Router();

/** Signature HMAC-SHA256 (hex) du corps brut avec le secret partagé du prestataire. Comparaison à temps constant. */
export function validSignature(rawBody: Buffer | undefined, header: string | undefined, secret: string): boolean {
  if (!rawBody || typeof header !== 'string' || !header) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const given = header.replace(/^sha256=/i, '').trim().toLowerCase();
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const jekoSchema = z.object({
  id: z.string().min(1).max(100),
  status: z.enum(['pending', 'success', 'error']),
  amount: z.object({ amount: z.number().int().positive().safe(), currency: z.literal('XOF') }),
  storeId: z.string().min(1).max(100),
  transactionType: z.string(),
  paymentMethod: z.string().min(1).max(20),
  transactionDetails: z.object({ reference: z.string(), id: z.string().min(1).max(100) }),
});

/**
 * Confirmation automatique du paiement par Jèko (notification TRANSACTION_COMPLETED signée en HMAC-SHA256 hex
 * dans `Jeko-Signature`). Sans secret configuré la route est fermée : personne ne peut marquer une commande payée.
 * Réponse 200 pour toute notification authentique (Jèko désactive un webhook après 15 échecs consécutifs).
 */
paymentsRouter.post('/payments/webhook', async (req: Request, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || !process.env.JEKO_STORE_ID) return res.status(503).json({ error: 'Paiement automatique non configuré' });
  const raw = (req as Request & { rawBody?: Buffer }).rawBody;
  const header = typeof req.headers['jeko-signature'] === 'string' ? req.headers['jeko-signature'] : undefined;
  if (!validSignature(raw, header, secret)) return res.status(401).json({ error: 'Signature invalide' });

  const event = req.headers['jeko-event'];
  if (event !== 'TRANSACTION_COMPLETED') return res.json({ ok: true, ignored: 'event' });

  const parsed = jekoSchema.safeParse(req.body);
  if (!parsed.success) return res.json({ ok: true, ignored: 'format' });
  const p = parsed.data;
  if (p.status !== 'success') return res.json({ ok: true, ignored: p.status });
  if (p.transactionType !== 'payment') return res.json({ ok: true, ignored: p.transactionType });
  if (p.storeId !== process.env.JEKO_STORE_ID) return res.json({ ok: true, ignored: 'store' });

  const orderId = p.transactionDetails.reference;
  if (!UUID.test(orderId)) return res.json({ ok: true, ignored: 'reference' });

  const found = await pool.query('SELECT id FROM orders WHERE id = $1', [orderId]);
  if (!found.rows[0]) return res.json({ ok: true, ignored: 'commande inconnue' });
  const result = await markOrderPaid(orderId, { technicianId: null, jeko: {
    requestId: p.transactionDetails.id, transactionId: p.id, storeId: p.storeId,
    method: p.paymentMethod, amount: p.amount.amount, currency: p.amount.currency,
  } });
  if (!result.ok && result.reason === 'checkout_pending') {
    // Le webhook a pu arriver avant la persistance de la réponse de création.
    return res.status(503).json({ error: 'Demande de paiement en cours de vérification' });
  }
  if (!result.ok && result.reason === 'payment_mismatch') {
    await logAudit(pool, { actorType: 'system', actorId: 'jeko', orderId, action: 'order.payment_mismatch', details: { method: p.paymentMethod, transactionId: p.id, paymentRequestId: p.transactionDetails.id, received: p.amount.amount, currency: p.amount.currency } });
    return res.json({ ok: false, ignored: 'verification' });
  }
  return res.json({ ok: true, alreadyPaid: !result.ok });
});

/** Lien de paiement de la commande, construit depuis un modèle (ex. https://pay.exemple/…?amount={amount}&ref={orderId}). */
export function paymentLink(order: { id: string; amount_fcfa: number }, email?: string): string | null {
  const template = process.env.PAYMENT_LINK_TEMPLATE;
  if (!template) return null;
  return template
    .replaceAll('{orderId}', encodeURIComponent(order.id))
    .replaceAll('{amount}', String(order.amount_fcfa))
    .replaceAll('{email}', encodeURIComponent(email ?? ''));
}

/**
 * Réconciliation administrative (lecture GET authentifiée chez Jèko).
 * Ne crée aucun paiement et ne confirme jamais à partir de la seule saisie de l'admin.
 */
const reconcileSchema = z.object({ requestId: z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/) });
paymentsRouter.post('/admin/orders/:id/reconcile-jeko', requireAuth('admin'), validateBody(reconcileSchema), async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'Commande introuvable' });
  const found = await pool.query('SELECT jeko_state, jeko_request_id FROM orders WHERE id = $1', [req.params.id]);
  if (!found.rows[0]?.jeko_state) return res.status(409).json({ error: 'Aucune demande Jèko locale à réconcilier.' });
  if (found.rows[0].jeko_request_id && found.rows[0].jeko_request_id !== req.body.requestId) {
    return res.status(409).json({ error: 'La demande ne correspond pas à celle enregistrée.' });
  }
  let evidence;
  try { evidence = await readJekoSuccess(req.body.requestId); }
  catch (error) {
    if (error instanceof JekoError) return res.status(502).json({ error: error.message });
    throw error;
  }
  if (!evidence) return res.status(409).json({ error: 'Paiement non confirmé par Jèko. Aucune nouvelle demande créée.' });
  if (evidence.reference !== req.params.id) return res.status(409).json({ error: 'Référence Jèko différente.' });
  const result = await markOrderPaid(req.params.id, { technicianId: null, jeko: { ...evidence, reconciled: true } });
  if (!result.ok && result.reason !== 'already_processed') return res.status(409).json({ error: 'Paiement non vérifié. Contactez le support.' });
  return res.json({ ok: true, alreadyPaid: !result.ok });
});
