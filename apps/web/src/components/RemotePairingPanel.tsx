import { useState } from 'react';
import { api, ApiError } from '../lib/api.js';

interface Props {
  sessionId: string; sessionCode: string; alreadyPaired: boolean; technicianAssigned: boolean; onPaired: () => void;
}
export function RemotePairingPanel({ sessionId, sessionCode, alreadyPaired, technicianAssigned, onPaired }: Props) {
  const [peerId, setPeerId] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string|null>(null);
  const [busy, setBusy] = useState(false);
  const [closedLocally, setClosedLocally] = useState(false);
  async function execute(revoke: boolean) {
    setBusy(true); setError(null);
    try {
      await api.post(`/api/sessions/${sessionId}/${revoke ? 'manual-revoke' : 'manual-pair'}`, revoke ? { sessionCode } : { sessionCode, remotePeerId: peerId, consent });
      setConsent(false); setPeerId(''); setClosedLocally(false); onPaired();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Impossible de joindre TechAssist.'); }
    finally { setBusy(false); }
  }
  return <div className="ta-card overflow-hidden" data-testid="personal-remote">
    <div className="border-b border-brand-100 bg-brand-50 p-5">
      <p className="ta-eyebrow">TECHASSIST • Assistance personnalisée</p>
      <h2 className="mt-2 text-lg font-black">Contrôle à distance par votre technicien</h2>
      <p className="mt-2 text-sm">Vous restez maître de votre ordinateur. Le technicien doit vous demander la connexion, et vous seul cliquez sur « Accepter » dans RustDesk.</p>
    </div>
    <div className="space-y-4 p-5">
      {alreadyPaired ? <div className="space-y-3">
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold">Partage autorisé. Cela ne confirme pas que le technicien est connecté. Gardez la fenêtre RustDesk visible.</p>
        <p className="text-sm">Pour couper immédiatement le contrôle, cliquez sur Déconnecter dans RustDesk, puis quittez RustDesk. Révoquez ensuite l’autorisation TechAssist ci-dessous. Le bouton web ne ferme pas RustDesk à votre place.</p>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={closedLocally} onChange={e=>setClosedLocally(e.target.checked)}/> J’ai déconnecté et quitté RustDesk.</label>
        <button type="button" disabled={busy||!closedLocally} onClick={()=>void execute(true)} className="ta-button-primary w-full disabled:opacity-50">Révoquer la prise en main</button>
      </div> : <>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Ouvrez le client officiel <a href="https://rustdesk.com/download" target="_blank" rel="noreferrer" className="font-bold text-brand-700 underline">RustDesk</a>. Installez-le vous-même si nécessaire ; aucune installation automatique.</li>
          <li>Dans Paramètres → Sécurité, choisissez l’approbation par clic (« Click »), sans mot de passe permanent. Désactivez l’accès sans surveillance. Si un administrateur doit modifier ces réglages, demandez-lui son aide.</li>
          <li>Vérifiez avec le technicien que vous utilisez le même réseau RustDesk. Recopiez uniquement votre ID, jamais votre mot de passe.</li>
        </ol>
        {!technicianAssigned ? <p className="rounded-xl bg-slate-50 p-3 text-sm">Attendez qu'un technicien prenne votre dossier.</p> : <form className="space-y-3" onSubmit={e=>{e.preventDefault();void execute(false);}}>
          <label htmlFor="remote-peer" className="text-sm font-bold">Votre ID RustDesk</label>
          <input id="remote-peer" value={peerId} onChange={e=>setPeerId(e.target.value.replace(/\D/g,'').slice(0,12))} inputMode="numeric" required pattern="[0-9]{6,12}" className="ta-input" placeholder="Identifiant affiché par RustDesk"/>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> J’autorise le technicien assigné à me demander de voir et contrôler mon écran. J’ai choisi l’approbation par clic et je peux refuser chaque connexion.</label>
          <button disabled={busy||!consent||!/^\d{6,12}$/.test(peerId)} className="ta-button-primary w-full disabled:opacity-50">Autoriser ce technicien</button>
        </form>}
      </>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  </div>;
}
