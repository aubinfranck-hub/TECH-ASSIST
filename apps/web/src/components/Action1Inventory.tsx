import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api.js';

type Org = { id: string; label: string };
type Pc = { id: string; name: string; status: string | null; lastSeen: string | null; critical: number | null; other: number | null };
type Inventory = { organization: Org; fetchedAt: string; pcs: Pc[] };

export function Action1Inventory() {
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [selected, setSelected] = useState('');
  const [data, setData] = useState<Inventory | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let current = true;
    api.get<{ organizations: Org[] }>('/api/admin/action1/organizations').then(({ organizations }) => {
      if (current) { setOrgs(organizations); setSelected(organizations[0]?.id ?? ''); }
    }).catch(e => { if (current) setError(e instanceof ApiError ? e.message : 'Parc indisponible.'); });
    return () => { current = false; };
  }, []);
  useEffect(() => {
    if (!selected) return;
    let current = true;
    setLoading(true); setData(null); setError('');
    api.get<Inventory>(`/api/admin/action1/organizations/${encodeURIComponent(selected)}/pcs`).then(result => {
      if (current && result.organization.id === selected) setData(result);
      else if (current) setError('Organisation inattendue. Aucune donnée affichée.');
    }).catch(e => { if (current) setError(e instanceof ApiError ? e.message : 'Parc indisponible.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [selected, refresh]);
  // Never display data from a previously selected organization, even during render before effect.
  const visible = data?.organization.id === selected ? data : null;
  const connected = visible?.pcs.filter(p => p.status === 'Connected').length ?? 0;
  const known = visible?.pcs.filter(p => p.critical !== null && p.other !== null) ?? [];
  return <section className="space-y-5">
    <div className="rounded-[24px] bg-slate-950 p-6 text-white">
      <p className="text-xs font-black uppercase tracking-[.16em] text-brand-400">MAINTENANCE PRÉVENTIVE · ACTION1</p>
      <h2 className="mt-2 font-display text-3xl font-black">Parc clients</h2>
      <p className="mt-2 text-sm text-slate-300">Inventaire Windows par entreprise et mises à jour manquantes. Consultation uniquement : aucune installation ni prise en main.</p>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}
    {!orgs && !error && <p>Chargement des entreprises…</p>}
    {orgs?.length === 0 && <p className="rounded-2xl border bg-white p-5">Action1 n’est pas configuré sur ce serveur. Un administrateur doit connecter une organisation de test.</p>}
    {!!orgs?.length && <div className="flex flex-wrap gap-3">
      <label className="text-sm font-bold">Entreprise<select className="ta-input mt-1" value={selected} onChange={e => { setData(null); setSelected(e.target.value); }}>
        {orgs.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select></label>
      <button className="self-end rounded-xl border bg-white px-4 py-2 font-bold" disabled={loading} onClick={() => setRefresh(n => n+1)}>Actualiser</button>
    </div>}
    {loading && <p role="status">Consultation du parc…</p>}
    {visible && <><p className="text-xs text-slate-500">Dernière lecture : {new Date(visible.fetchedAt).toLocaleString('fr-FR')} · Cache 1 min</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Postes Windows",visible.pcs.length],["Connectés",connected],["Postes avec correctifs critiques",known.filter(p => (p.critical ?? 0) > 0).length]].map(([label,n]) => <div key={label} className="rounded-xl border bg-white p-5"><p className="text-xs font-bold text-slate-500">{label}</p><p className="text-3xl font-black">{n}</p></div>)}
      </div>
      {known.length !== visible.pcs.length && <p className="text-xs text-amber-800">Les correctifs sont inconnus pour {visible.pcs.length-known.length} poste(s) ; ils ne sont pas comptés comme à jour.</p>}
      <div className="overflow-x-auto rounded-2xl border bg-white">
        <table className="w-full min-w-[620px] text-sm"><thead className="bg-slate-50"><tr>{['Poste','État','Dernière connexion (Action1)','Critiques','Autres'].map(x => <th key={x} className="p-4 text-left">{x}</th>)}</tr></thead>
          <tbody>{visible.pcs.map(pc => <tr key={pc.id} className="border-t"><td className="p-4 font-bold">{pc.name}</td><td className="p-4">{pc.status === 'Connected' ? 'Connecté' : pc.status === 'Disconnected' ? 'Déconnecté' : pc.status ?? 'Inconnu'}</td><td className="p-4">{pc.lastSeen ?? 'Inconnue'}</td><td className="p-4 text-red-700">{pc.critical ?? 'Inconnu'}</td><td className="p-4">{pc.other ?? 'Inconnu'}</td></tr>)}</tbody></table>
        {visible.pcs.length === 0 && <p className="p-4 text-sm">Aucun poste Windows géré pour cette entreprise.</p>}
      </div>
    </>}
  </section>;
}
