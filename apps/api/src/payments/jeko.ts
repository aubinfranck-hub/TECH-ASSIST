/** Client Jèko (Mobile Money : Wave, Orange, MTN, Moov, Djamo) — https://developer.jeko.africa */

export const JEKO_METHODS = ['wave', 'orange', 'mtn', 'moov', 'djamo'] as const;
export type JekoMethod = (typeof JEKO_METHODS)[number];

export function jekoConfigured(): boolean {
  return Boolean(process.env.JEKO_API_KEY && process.env.JEKO_API_KEY_ID && process.env.JEKO_STORE_ID && process.env.PAYMENT_WEBHOOK_SECRET
    && webhookAmountUnit() && secureWebUrl(process.env.PUBLIC_WEB_URL));
}

/** Une seule unité acceptée. La référence Checkout montre des montants transaction en centimes.
 * Les déploiements qui ont vérifié un format différent doivent le configurer explicitement. */
export function webhookAmountUnit(): 'cents' | 'fcfa' | null {
  const unit = process.env.JEKO_WEBHOOK_AMOUNT_UNIT ?? 'cents';
  return unit === 'cents' || unit === 'fcfa' ? unit : null;
}

function secureWebUrl(raw?: string): boolean {
  try { const u = new URL(raw ?? ''); return u.protocol === 'https:' && !u.username && !u.password; }
  catch { return false; }
}

function safeJekoRedirect(raw: string): boolean {
  try {
    const url = new URL(raw);
    return secureWebUrl(raw) && ['pay.jeko.africa', 'link.jeko.africa'].includes(url.hostname) && !url.port;
  } catch { return false; }
}

export class JekoError extends Error {}

/**
 * Crée la demande de paiement : le client est redirigé vers `redirectUrl` pour payer avec sa méthode.
 * `reference` = identifiant de la commande Tech Assist, renvoyé tel quel dans la notification.
 */
export async function createJekoPayment(
  input: { orderId: string; amountFcfa: number; method: JekoMethod },
  fetchImpl: typeof fetch = fetch,
  store = process.env.JEKO_STORE_ID!,
): Promise<{ redirectUrl: string; id: string }> {
  const web = (process.env.PUBLIC_WEB_URL ?? '').replace(/\/$/, '');
  const base = (process.env.JEKO_API_URL ?? 'https://api.jeko.africa').replace(/\/$/, '');
  let res: Response;
  try {
    res = await fetchImpl(`${base}/partner_api/payment_requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': process.env.JEKO_API_KEY!,
        'X-API-KEY-ID': process.env.JEKO_API_KEY_ID!,
      },
      body: JSON.stringify({
        storeId: store,
        amountCents: input.amountFcfa * 100, // 100 centimes = 1 XOF
        currency: 'XOF',
        reference: input.orderId,
        paymentDetails: {
          type: 'redirect',
          data: {
            paymentMethod: input.method,
            successUrl: `${web}/paiement?statut=ok`,
            errorUrl: `${web}/paiement?statut=erreur`,
          },
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new JekoError('Le service de paiement ne répond pas. Réessayez dans un instant.');
  }
  const data = (await res.json().catch(() => null)) as { id?: unknown; redirectUrl?: unknown; storeId?: unknown; reference?: unknown; paymentMethod?: unknown; status?: unknown; type?: unknown } | null;
  if (!res.ok || !data || typeof data.id !== 'string' || data.id.length < 1 || data.id.length > 100
      || typeof data.redirectUrl !== 'string' || !safeJekoRedirect(data.redirectUrl)
      || data.storeId !== store || data.reference !== input.orderId || data.paymentMethod !== input.method
      || data.status !== 'pending' || data.type !== 'redirect') {
    // Ne jamais exposer les détails du prestataire, les clés ou l'URL non validée.
    console.error('[jeko] création du paiement non confirmée', res.status);
    throw new JekoError('Le paiement n’a pas pu être confirmé par le prestataire.');
  }
  return { redirectUrl: data.redirectUrl, id: data.id };
}

/** Réconciliation explicite par requête GET authentifiée : aucun ordre financier n'est créé. */
export async function readJekoSuccess(requestId: string, fetchImpl: typeof fetch = fetch): Promise<{
  reference: string; storeId: string; method: string; requestId: string; transactionId: string; amount: number; currency: 'XOF';
} | null> {
  if (!process.env.JEKO_API_KEY || !process.env.JEKO_API_KEY_ID || !process.env.JEKO_STORE_ID) throw new JekoError('Réconciliation non configurée.');
  const base = (process.env.JEKO_API_URL ?? 'https://api.jeko.africa').replace(/\/$/, '');
  let response: Response;
  try {
    response = await fetchImpl(`${base}/partner_api/payment_requests/${encodeURIComponent(requestId)}`, {
      method: 'GET',
      headers: { 'X-API-KEY': process.env.JEKO_API_KEY, 'X-API-KEY-ID': process.env.JEKO_API_KEY_ID },
      signal: AbortSignal.timeout(15000),
    });
  } catch { throw new JekoError('Impossible de vérifier le paiement auprès de Jèko.'); }
  if (!response.ok) throw new JekoError('La demande de paiement ne peut pas être vérifiée.');
  const p = await response.json().catch(() => null) as {
    id?: unknown; reference?: unknown; storeId?: unknown; paymentMethod?: unknown; type?: unknown;
    status?: unknown; transaction?: { id?: unknown; status?: unknown; amount?: { amount?: unknown; currency?: unknown } };
  } | null;
  if (!p || p.id !== requestId || p.storeId !== process.env.JEKO_STORE_ID || p.type !== 'redirect'
      || typeof p.reference !== 'string' || typeof p.paymentMethod !== 'string') {
    throw new JekoError('Réponse de réconciliation non vérifiable.');
  }
  if (p.status !== 'success') return null;
  const t = p.transaction;
  const amount = t?.amount?.amount;
  if (t?.status !== 'success' || typeof t.id !== 'string' || !t.id || t.id.length > 100
      || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0 || t.amount?.currency !== 'XOF') {
    throw new JekoError('Transaction de réconciliation incomplète.');
  }
  return { reference: p.reference, storeId: p.storeId as string, method: p.paymentMethod,
    requestId, transactionId: t.id, amount, currency: 'XOF' };
}
