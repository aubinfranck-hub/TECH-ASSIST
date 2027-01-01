import {useEffect,useState} from 'react';
import {TabletAssistPanel} from '../components/TabletAssistPanel.js';
import {TechnicianLoginForm} from '../components/TechnicianLoginForm.js';
import {api} from '../lib/api.js';
export function PilotRemotePage(){
 const [token,setToken]=useState(localStorage.getItem('tech_assist_token'));const [mode,setMode]=useState<string|null>(null);
 useEffect(()=>{void api.get<{mode:string}>('/api/pilot-mode').then(r=>setMode(r.mode)).catch(()=>setMode(null));},[]);
 if(!mode)return <main className="mx-auto max-w-xl p-6">Portail de recette indisponible sur cette instance.</main>;
 return <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8"><h1 className="text-3xl font-black">TechAssist · recette privée PC/Android</h1><p className="rounded-xl bg-amber-100 p-4 text-sm font-semibold">Appareils de test autorisés uniquement. Qwen : {mode==='mock'?'SIMULATION, aucun appel payant':mode==='real'?'RÉEL, appel ponctuel facturable après accord':'DÉSACTIVÉ'}. Aucun service RustDesk public hébergé ici, aucune donnée client, aucun paiement.</p>{token?<><button className="rounded-lg border px-3 py-2" onClick={()=>{localStorage.removeItem('tech_assist_token');setToken(null);}}>Déconnexion</button><TabletAssistPanel domain="it"/></>:<div className="max-w-md rounded-xl border bg-white p-5"><TechnicianLoginForm onLoggedIn={t=>{localStorage.setItem('tech_assist_token',t);setToken(t);}}/></div>}</main>;
}
