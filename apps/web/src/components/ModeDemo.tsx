import { useReducer } from 'react';

export type DemoMode = 'automated' | 'personalized';
export type DemoState = { step: 0 | 1 | 2 | 3 | 4; decision: 'accepted' | 'refused' | null };
export type DemoAction = 'next' | 'accept' | 'refuse' | 'back' | 'reset';
export const INITIAL_DEMO: DemoState = { step: 0, decision: null };

/** A pure simulation: no I/O, no controls of the device, no consent for an actual intervention. */
export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  if (action === 'reset') return INITIAL_DEMO;
  if (action === 'back') {
    if (state.step === 0) return state;
    const step = (state.step - 1) as DemoState['step'];
    return { step, decision: step >= 3 ? state.decision : null };
  }
  if (state.step === 2 && (action === 'accept' || action === 'refuse')) return { step: 3, decision: action === 'accept' ? 'accepted' : 'refused' };
  if (action === 'next' && (state.step === 0 || state.step === 1 || (state.step === 3 && state.decision !== null))) {
    return { step: (state.step + 1) as DemoState['step'], decision: state.decision };
  }
  return state;
}

type Details = { title: string; text: string; tag: string; next?: string };
export function demoDetails(mode: DemoMode, state: DemoState): Details {
  const accepted = state.decision === 'accepted';
  if (mode === 'automated') {
    switch (state.step) {
      case 0: return { title: 'Je n’ai plus de son', text: 'Demande fictive : « Le haut-parleur de mon ordinateur ne produit aucun son. »', tag: 'Demande d’exemple', next: 'Simuler le diagnostic' };
      case 1: return { title: 'Diagnostic fictif', text: 'Dans cet exemple, TechAssist lit un périphérique audio et constate une sourdine activée. Aucune lecture réelle de votre ordinateur.', tag: 'Lecture seule · exemple', next: 'Voir la proposition fictive' };
      case 2: return { title: 'Une action ciblée proposée', text: 'Dans le scénario, TechAssist propose de désactiver la sourdine si les droits et la session l’autorisent. Vous choisissez une réponse de démonstration.', tag: 'Choix fictif uniquement' };
      case 3: return accepted
        ? { title: 'Relecture simulée', text: 'Avant : sourdine activée. Après (donnée fictive) : sourdine désactivée. Cela ne prouve pas que le son fonctionne. Une vérification humaine serait nécessaire.', tag: 'Résultat simulé, aucune réparation réelle', next: 'Simuler un passage au technicien' }
        : { title: 'Action refusée dans la démo', text: 'Aucun réglage simulé n’a été appliqué. Dans une vraie assistance, vous pourriez vérifier le son manuellement ou choisir une aide humaine.', tag: 'Refus respecté', next: 'Simuler un passage au technicien' };
      case 4: return { title: 'Relais humain simulé', text: 'Dans ce scénario, TechAssist propose de demander un technicien si le besoin persiste, selon votre formule et la disponibilité. Aucune demande réelle n’est créée.', tag: 'Fin de la démonstration' };
    }
  }
  switch (state.step) {
    case 0: return { title: 'Outlook ne se synchronise plus', text: 'Demande fictive : « Mes dossiers Outlook ne se mettent plus à jour. »', tag: 'Demande d’exemple', next: 'Simuler une demande de technicien' };
    case 1: return { title: 'Un technicien fictif répond', text: 'Dans cette illustration, un technicien demande la version d’Outlook, le type de compte et les symptômes — sans demander de mot de passe.', tag: 'Échange simulé', next: 'Voir la proposition d’assistance' };
    case 2: return { title: 'Proposition d’intervention distante', text: 'Un technicien fictif propose un partage d’écran, si l’appareil est compatible. Une vraie intervention nécessiterait des accords distincts pour partage et contrôle. Aucun partage n’est démarré ici.', tag: 'Choix fictif uniquement' };
    case 3: return accepted
      ? { title: 'Suivi de session fictif', text: 'Dans cet exemple, le technicien guiderait la vérification des dossiers et des paramètres autorisés. Aucun écran n’est partagé et aucun réglage n’a été modifié.', tag: 'Suivi simulé sans accès distant', next: 'Terminer la simulation' }
      : { title: 'Partage refusé dans la démo', text: 'Le partage simulé reste arrêté. Le technicien fictif peut continuer à vous guider par écrit ; aucune connexion distante n’est lancée.', tag: 'Refus respecté', next: 'Terminer la simulation' };
    case 4: return { title: 'Démonstration terminée', text: 'En pratique, le numéro d’aide permet de retrouver une session existante. Le résultat dépend du diagnostic et de la disponibilité d’un technicien. Aucune demande, facturation ni intervention n’a été créée ici.', tag: 'Fin de la démonstration' };
  }
}

export function ModeDemo({ mode }: { mode: DemoMode }) {
  const [state, dispatch] = useReducer(demoReducer, INITIAL_DEMO);
  const auto = mode === 'automated';
  const data = demoDetails(mode,state);
  const name = auto ? 'automatisée' : 'personnalisée';
  const panelId = auto?'demo-auto':'demo-personal';
  return <section id={panelId} aria-label={'Démonstration '+name} className="mt-6 min-w-0 rounded-2xl border border-slate-200 bg-[#f7f8fa] p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className={auto?'text-xs font-extrabold uppercase tracking-wide text-[#a31c21]':'text-xs font-extrabold uppercase tracking-wide text-slate-700'}>Démonstration interactive</p>
      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600">Exemple fictif</span>
    </div>
    <p className="mt-2 text-xs leading-5 text-slate-600">Données fictives, aucune action sur votre appareil. Ce sont des consignes et des choix simulés ; aucun consentement réel, envoi, réservation ou paiement.</p>
    <div className="mt-4 flex items-center justify-between gap-2 text-xs font-bold text-slate-700"><span>ÉTAPE {state.step+1}/5</span><span>{state.step===4?'Terminée':'Simulation'}</span></div>
    <div role="progressbar" aria-label={'Progression de la démonstration '+name} aria-valuemin={1} aria-valuemax={5} aria-valuenow={state.step+1} className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className={auto?'h-full rounded-full bg-[#cb2027] transition-all':'h-full rounded-full bg-slate-800 transition-all'} style={{width:((state.step+1)*20)+'%'}}/></div>
    <div aria-live="polite" className="mt-4 min-h-[140px] rounded-xl border border-slate-200 bg-white p-4">
      <span className="inline-block text-[11px] font-extrabold uppercase tracking-wide text-slate-500">{data.tag}</span>
      <h4 className="mt-2 text-base font-extrabold leading-tight text-slate-950">{data.title}</h4>
      <p className="mt-2 text-sm leading-6 text-slate-700">{data.text}</p>
    </div>
    {state.step===2 ? <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <button type="button" onClick={()=>dispatch('accept')} className="ta-button-primary min-w-0 !px-3">Simuler mon accord</button>
      <button type="button" onClick={()=>dispatch('refuse')} className="ta-button-secondary min-w-0 !px-3">Simuler mon refus</button>
    </div> : data.next ? <button type="button" onClick={()=>dispatch('next')} className={auto?'ta-button-primary mt-3 w-full':'ta-button mt-3 w-full bg-slate-900 text-white hover:bg-slate-800'}>{data.next}</button> : <a href={auto?'#demo-personal':'#demo-auto'} className="ta-button-secondary mt-3 w-full">Découvrir l’autre démonstration</a>}
    <div className="mt-3 flex flex-wrap justify-between gap-2">
      <button type="button" disabled={state.step===0} onClick={()=>dispatch('back')} className="rounded-lg px-2 py-2 text-xs font-bold text-slate-700 underline-offset-4 hover:underline disabled:opacity-40">Étape précédente</button>
      <button type="button" onClick={()=>dispatch('reset')} className="rounded-lg px-2 py-2 text-xs font-bold text-slate-700 underline underline-offset-4">Recommencer</button>
    </div>
  </section>;
}
