import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api.js';

type Receipt = { type: 'payment_receipt'; reference: string; amountFcfa: number; currency: 'XOF'; paidAt: string; description: string; channel: 'jeko' | 'manual'; transactionId: string | null };
type Bill = { id: string; status: string; amount_fcfa: number; created_at: string; paid_at: string | null;
  plan_name: string; jeko_state: string | null; jeko_method: string | null; jeko_request_id: string | null; jeko_transaction_id: string | null; receipt: Receipt | null };
type Billing = { paymentConfigured: boolean; freeLaunch: boolean; totals: { status: string; count: number; amountFcfa: number }[]; orders: Bill[] };
const fcfa = (n: number) => `${n.toLocaleString('fr-FR')} FCFA`;
const orderLabels: Record<string, string> = { paid: 'Payée', pending_payment: 'En attente', cancelled: 'Annulée', refunded: 'Remboursement enregistré' };
const checkoutLabels: Record<string, string> = { pending: 'En attente Jèko', creating: 'Demande en cours', uncertain: 'À réconcilier', confirmed: 'Jèko confirmé' };

function downloadReceipt(receipt: Receipt) {
  const body = [
    'TECHASSIST • NTIC STRATEGY', 'JUSTIFICATIF INTERNE D’ENCAISSEMENT',
    'Ce document ne constitue pas une facture normalisée fiscale (FNE).',
    `Commande : ${receipt.reference}`, `Service : ${receipt.description}`,
    `Montant : ${fcfa(receipt.amountFcfa)}`, `Date : ${new Date(receipt.paidAt).toLocaleString('fr-FR')}`,
    `Mode : ${receipt.channel === 'jeko' ? 'Jèko' : 'Confirmation manuelle'}`,
    ...(receipt.transactionId ? [`Transaction : ${receipt.transactionId}`] : []),
  ].join('\r\n');
  const href = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a'); link.href = href;
  link.download = `techassist-recu-${receipt.reference}.txt`; link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function AdminBillingPanel() {
  const [data, setData] = useState<Billing | null>(null);
  const [status, setStatus] = useState('all');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Bill | null>(null);
  const [requestId, setRequestId] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try { setData(await api.get<Billing>('/api/admin/billing')); setError(''); }
    catch (err) { setError(err instanceof ApiError ? err.message : 'Facturation indisponible.'); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  async function reconcile(e: React.FormEvent) {
    e.preventDefault(); if (!selected || busy) return;
    setBusy(true); setMessage(''); setError('');
    try {
      await api.post(`/api/admin/orders/${selected.id}/reconcile-jeko`, { requestId: requestId.trim() });
      setSelected(null); setMessage('Paiement vérifié auprès de Jèko.'); await refresh();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Impossible de vérifier le paiement.'); }
    finally { setBusy(false); }
  }

  if (!data) return <section className="ta-card p-5 text-sm">{error || 'Chargement des encaissements…'}</section>;
  const totals = (s: string) => data.totals.find(t => t.status === s) ?? { amountFcfa: 0, count: 0 };
  const orders = data.orders.filter(o => status === 'all' || o.status === status);
  return <section className="space-y-4">
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="text-xl font-black">Encaissements & justificatifs</h3>
        <p className="mt-1 text-sm text-slate-600">Écritures TechAssist, pas le solde bancaire ni des factures fiscales FNE.</p></div>
        <button className="rounded-xl border px-3 py-2 text-sm font-bold" onClick={() => void refresh()}>Actualiser</button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
        <span className="rounded-full bg-slate-100 px-3 py-2">{data.paymentConfigured ? 'Paramètres Jèko présents (encaissement réel à vérifier)' : 'Jèko non configuré : confirmation manuelle'}</span>
        {data.freeLaunch && <span className="rounded-full bg-amber-100 px-3 py-2">Lancement gratuit actif</span>}
      </div>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      {[['Confirmés', 'paid'], ['À encaisser', 'pending_payment'], ['Remboursements enregistrés', 'refunded']].map(([name,key]) => {
        const t = totals(key!); return <div key={key} className="rounded-2xl border bg-white p-4"><p className="text-xs font-bold text-slate-600">{name}</p>
        <p className="mt-2 text-xl font-black">{fcfa(t.amountFcfa)}</p><p className="text-xs text-slate-500">{t.count} commandes · total historique</p></div>;
      })}
    </div>
    {message && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {selected && <form className="rounded-2xl border bg-white p-4" onSubmit={reconcile}>
      <h4 className="font-bold">Vérifier la demande Jèko</h4>
      <p className="mt-1 text-sm text-slate-600">Commande {selected.id}. Consulte le prestataire sans créer de paiement. L’encaissement ne sera enregistré que si la transaction est vérifiée.</p>
      <label className="mt-3 block text-sm font-semibold" htmlFor="jeko-request-id">Identifiant de la demande de paiement</label>
      <input className="ta-input mt-1 w-full" id="jeko-request-id" value={requestId} onChange={e => setRequestId(e.target.value)} required maxLength={100} readOnly={Boolean(selected.jeko_request_id)} />
      <div className="mt-3 flex flex-wrap gap-2"><button className="ta-button-primary" disabled={busy} type="submit">{busy ? 'Vérification…' : 'Vérifier auprès de Jèko'}</button>
      <button type="button" className="rounded-xl border px-3 py-2" disabled={busy} onClick={() => setSelected(null)}>Annuler</button></div>
    </form>}
    <div className="overflow-hidden rounded-2xl border bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><h4 className="font-bold">Dernières commandes facturables (200 max.)</h4>
        <select className="rounded-lg border p-2 text-sm" aria-label="Filtrer les commandes" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="all">Tous les états</option>{Object.entries(orderLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></div>
      <div className="divide-y">{orders.map(o => <div className="grid gap-3 p-4 lg:grid-cols-[1.5fr_1fr_1fr_auto]" key={o.id}>
        <div><p className="font-bold">{o.plan_name}</p><p className="break-all text-xs text-slate-500">{o.id}</p>
          <p className="text-xs text-slate-500">{new Date(o.created_at).toLocaleString('fr-FR')}</p></div>
        <div><p className="font-bold">{fcfa(o.amount_fcfa)}</p><p className="text-xs text-slate-600">{orderLabels[o.status] ?? o.status}</p></div>
        <div><p className="text-sm font-semibold">{o.jeko_state ? checkoutLabels[o.jeko_state] ?? o.jeko_state : o.receipt ? 'Manuel confirmé' : 'Sans preuve Jèko'}</p>
          {o.jeko_transaction_id && <p className="break-all text-xs text-slate-600">{o.jeko_transaction_id}</p>}</div>
        <div className="flex flex-wrap items-start gap-2">
          {o.receipt && <button className="rounded-lg border px-3 py-2 text-xs font-bold" onClick={() => downloadReceipt(o.receipt!)}>Reçu interne</button>}
          {o.jeko_state && o.jeko_state !== 'confirmed' && ['pending_payment','cancelled'].includes(o.status) && <button className="rounded-lg border px-3 py-2 text-xs font-bold" onClick={() => { setSelected(o); setRequestId(o.jeko_request_id ?? ''); }}>Vérifier</button>}
        </div>
      </div>)}{orders.length === 0 && <p className="p-5 text-sm text-slate-500">Aucune commande pour ce filtre.</p>}</div>
    </div>
  </section>;
}
