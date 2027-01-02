import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

const RELEASES = 'https://github.com/aubinfranck-hub/TECH-ASSIST/releases/download';
export const WINDOWS_URL = `${RELEASES}/agent-latest/tech-assist-agent.exe`;
export const ANDROID_URL = `${RELEASES}/android-latest/tech-assist-android.apk`;

const SERVICES = [
  { icon: 'diagnostic', title: 'Dépannage informatique', text: 'Son, microphone, stockage, connexion ou ordinateur lent : décrivez le problème et avancez avec des conseils adaptés.', state: 'Assistance', color: 'red' },
  { icon: 'apps', title: 'Aide aux applications', text: 'Comprendre les logiciels du quotidien, trouver une fonction ou débloquer une utilisation : un accompagnement au bon moment.', state: 'Nouveau parcours en préparation', color: 'red' },
  { icon: 'learn', title: 'Formation pas à pas', text: 'Des consignes courtes pour apprendre à votre rythme. Revenez sur une étape et vérifiez vous-même le résultat.', state: 'Nouveau parcours en préparation', color: 'red' },
  { icon: 'screen', title: 'Guidage visuel écrit', text: 'Dans la version Windows en préparation, choisissez votre écran, vérifiez son aperçu puis autorisez, si nécessaire, une analyse contextuelle.', state: 'En recette Windows', color: 'red' },
] as const;

const EDITORIAL = [
  { src: '/img/techassist-assistance.webp', alt: 'Deux professionnels échangent devant un ordinateur portable dans un bureau lumineux.', title: 'Dépanner votre ordinateur', text: 'Un accompagnement pour comprendre le problème et reprendre votre travail.' },
  { src: '/img/techassist-formation.webp', alt: 'Deux personnes examinent un tableau sur un ordinateur portable dans un espace de formation.', title: 'Apprendre vos logiciels', text: 'Des explications concrètes pour gagner en autonomie, étape par étape.' },
  { src: '/img/techassist-mobile.webp', alt: 'Une personne utilise un téléphone dans un espace de travail moderne.', title: 'Retrouver votre assistance sur mobile', text: 'Suivez une session existante et utilisez les options disponibles sur votre navigateur.' },
] as const;

const APPS = [
  ['Ou', 'Outlook', 'Ajouter un compte · créer un dossier', '#2563eb'],
  ['W', 'Word', 'Exporter un document en PDF', '#275cb2'],
  ['X', 'Excel', 'Filtrer les données d’un tableau', '#17834c'],
  ['Ch', 'Chrome', 'Retrouver ses téléchargements', '#b45309'],
  ['Win', 'Windows', 'Retrouver une application', '#475569'],
  ['S', 'Sage', 'Identifier version et fonctionnalités', '#166534'],
  ['O', 'Odoo', 'Préparer un devis', '#714b67'],
  ['A', 'AutoCAD', 'Zoom et navigation dans un dessin', '#b91c1c'],
  ['+', 'Autre application', 'Préparer une question personnalisée', '#475569'],
] as const;

const FAQ = [
  ['Quelle différence entre les deux modes ?', 'L’assistance automatisée s’appuie sur le programme pour diagnostiquer, répondre et proposer les corrections compatibles avec votre accord. L’assistance personnalisée met un technicien humain à votre disposition selon votre formule et les disponibilités. Vous pouvez passer de l’une à l’autre si le parcours le permet.'],
  ['Comment commencer ?', 'Téléchargez la version actuellement publiée pour votre appareil. Ouvrez-la, suivez le parcours proposé et décrivez votre problème. Le site permet également de suivre votre demande par numéro d’aide.'],
  ['Les nouveaux parcours sont-ils déjà disponibles ?', 'L’aide aux applications, la formation intégrée et le nouveau guidage visuel Windows sont présentés en aperçu de recette. Ils ne sont pas encore dans le téléchargement public ; ils seront annoncés lors de la publication de la nouvelle version.'],
  ['Est-ce que c’est gratuit ?', 'Le lancement gratuit reste annoncé pour l’assistance actuelle. Les modalités et tarifs applicables seront communiqués avant toute prestation payante.'],
  ['Mon écran est-il transmis automatiquement ?', 'Non pour le nouveau guidage visuel : vous choisissez l’écran, vérifiez son aperçu et autorisez l’envoi. Un chat en ligne peut utiliser un service externe et les échanges peuvent être conservés dans le dossier de l’assistance. Ne transmettez pas de mot de passe, de code bancaire ni de données sensibles.'],
  ['Et si j’ai besoin d’un technicien ?', 'Si votre offre ou votre parcours le permet, demandez un technicien dans l’application. Le partage et le contrôle à distance nécessitent votre accord. Une intervention sur place peut être proposée selon le besoin.'],
] as const;

type IconName = 'diagnostic' | 'apps' | 'learn' | 'screen' | 'download' | 'phone' | 'shield' | 'support' | 'arrow' | 'check';
function Icon({ name, className = 'h-6 w-6' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, React.ReactNode> = {
    diagnostic: <><path d="M3 12h4l3-7 4 14 3-7h4"/><path d="M3 4v16h18"/></>,
    apps: <><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></>,
    learn: <><path d="M3 4h8a3 3 0 0 1 3 3v14a4 4 0 0 0-4-3H3zM14 7a3 3 0 0 1 3-3h4v14h-3a4 4 0 0 0-4 3"/><path d="M6 8h4M6 12h4"/></>,
    screen: <><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4m-5-9 3-3 3 2 3-4"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></>,
    phone: <><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></>,
    shield: <><path d="m12 3 8 3v6c0 5-6 8-8 9-2-1-8-4-8-9V6z"/><path d="m8 12 3 3 5-6"/></>,
    support: <><path d="M3 13v-2a9 9 0 0 1 18 0v2m-18 0v5h4v-6H3m18 1v5h-4v-6h4m0 6c0 3-4 3-7 3"/></>,
    arrow: <><path d="M4 12h15m-6-6 6 6-6 6"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{paths[name]}</svg>;
}

function ProductPreview() {
  const samples = [
    { app: 'Diagnostic', icon: 'diagnostic' as const, question: 'Mon microphone ne fonctionne pas', mode: 'Vérification locale', step: 'Contrôler le microphone', text: 'Ouvrez Paramètres > Son > Entrée et vérifiez le périphérique sélectionné.', next: 'Vérifiez le niveau avant de faire un test.' },
    { app: 'Applications', icon: 'apps' as const, question: 'Comment filtrer mon tableau Excel ?', mode: 'Formation • Excel', step: 'Filtrer un tableau', text: 'Cliquez dans votre tableau et vérifiez que la première ligne contient les noms de colonnes.', next: 'Dans Données, choisissez Filtrer.' },
    { app: 'Guidage écran', icon: 'screen' as const, question: 'Aidez-moi à comprendre cet écran', mode: 'Guidage visuel • aperçu local', step: 'Choisir un écran', text: 'Masquez les informations sensibles et vérifiez la capture avant tout envoi.', next: 'Aucune capture ni analyse n’est lancée ici.' },
  ];
  const [selection, setSelection] = useState(1);
  const sample = samples[selection]!;
  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#fecaca] bg-white px-3 py-1.5 font-bold text-[#9f1d20]"><span className="h-2 w-2 rounded-full bg-[#cb2027]" /> Aperçu de la version Windows en préparation</span>
        <span>Démonstration interactive</span>
      </div>
      <div className="overflow-hidden rounded-[1.55rem] border border-slate-200 bg-white shadow-[0_28px_70px_rgba(38,24,24,.14)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 text-xs font-semibold text-slate-500"><span>TechAssist • Assistance visuelle</span><span aria-hidden="true">—　□　×</span></div>
        <div className="grid bg-[#f7f8fa] sm:grid-cols-[145px_1fr]">
          <div className="flex min-w-0 flex-col border-b border-slate-200 bg-white px-3 py-4 sm:border-b-0 sm:border-r">
            <div className="mb-3 flex items-center gap-2 sm:flex-col sm:gap-1">
              <img src="/logo-mark.svg" alt="" className="h-9 w-9" />
              <div className="leading-tight sm:text-center"><strong className="block text-[13px] tracking-tight text-slate-950">TECHASSIST</strong><span className="text-[9px] text-slate-500">NTIC STRATEGY</span></div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-1" aria-label="Exemples de parcours">
              {samples.map((item, index) => <button key={item.app} type="button" aria-pressed={selection === index} onClick={() => setSelection(index)} className={'flex min-w-0 items-center justify-center gap-1.5 rounded-lg py-2.5 text-[10px] font-bold sm:justify-start sm:px-2.5 sm:text-xs ' + (selection === index ? 'bg-[#cb2027] text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-700 hover:bg-red-50')}><Icon name={item.icon} className="hidden h-4 w-4 shrink-0 sm:block"/>{item.app}</button>)}
            </div>
            <div className="mt-4 hidden border-t border-slate-200 pt-4 text-[10px] font-semibold text-slate-400 sm:block">RACCOURCIS</div>
            <div className="mt-2 hidden space-y-2 sm:block">{['Microphone', 'Son', 'Stockage'].map((label) => <div key={label} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-600">{label}</div>)}</div>
          </div>
          <div className="min-w-0 p-3.5 sm:p-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-[10px] font-bold text-slate-500">DÉCRIVEZ VOTRE BESOIN</p><p className="mt-2 break-words rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800">{sample.question}</p></div>
            <p className="mt-5 text-lg font-extrabold leading-tight text-slate-950">Comprendre et résoudre</p>
            <p className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs font-semibold text-slate-700">{sample.mode}</p>
            <div className="mt-2 rounded-lg bg-[#cb2027] p-2.5 text-center text-xs font-bold text-white" aria-hidden="true">Exemple de guide TechAssist</div>
            <div className="mt-4 flex items-center justify-between text-[10px] font-bold text-[#a31c21]"><span>ÉTAPE 1/3</span><span>Exemple illustratif</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full w-1/3 rounded-full bg-[#cb2027]"/></div>
            <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3" aria-live="polite"><p className="flex items-center gap-2 text-xs font-extrabold text-slate-900"><Icon name="check" className="h-4 w-4 text-emerald-700"/>{sample.step}</p><p className="mt-2 text-xs leading-5 text-slate-600">{sample.text}</p></div>
            <div className="mt-3 rounded-xl border border-[#fecaca] border-l-[3px] border-l-[#cb2027] bg-[#fff4f4] p-3"><p className="text-[10px] font-extrabold uppercase text-[#a31c21]">Prochaine étape</p><p className="mt-1 text-xs leading-5 text-slate-700">{sample.next}</p></div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-[10px] text-slate-500"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-600"/> Démonstration locale • Aucun accès à votre appareil</span><span>Contrôle utilisateur</span></div>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-600">Cet aperçu du produit n’est pas une session d’assistance : aucune donnée saisie, aucun diagnostic réel ni appel externe.</p>
    </div>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const digits = code.replace(/\D/g, '');

  return (
    <div className="ta-home">
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div className="pointer-events-none absolute -right-40 -top-52 h-[34rem] w-[34rem] rounded-full bg-[#fff0f0]" />
        <div className="ta-container relative grid items-center gap-9 py-14 lg:grid-cols-[.9fr_1.1fr] lg:gap-14 lg:py-20">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#fecaca] bg-[#fff5f5] px-3 py-2 text-xs font-extrabold uppercase tracking-wide text-[#a31c21]"><Icon name="shield" className="h-4 w-4"/> Un produit NTIC STRATEGY</p>
            <h1 className="mt-5 max-w-2xl font-display text-[2.65rem] font-extrabold leading-[1.03] text-slate-950 sm:text-5xl xl:text-[3.65rem]">Assistance informatique <span className="text-[#cb2027]">automatisée ou personnalisée.</span></h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 sm:text-lg">Deux modes, un seul outil : TechAssist analyse et guide automatiquement, ou un technicien vous accompagne personnellement. Dépannage, aide aux logiciels et formation s'inscrivent dans ces deux parcours.</p>
            <div className="mt-7 grid grid-cols-2 gap-2 sm:gap-3" aria-label="Choisir un mode d’assistance">
              <article className="flex min-w-0 flex-col rounded-2xl border-2 border-[#cb2027] bg-[#fff5f5] p-3 shadow-card sm:p-4">
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#cb2027] text-white"><Icon name="diagnostic"/></span>
                <h2 className="text-base font-extrabold leading-tight text-slate-950 sm:text-lg">Assistance automatisée</h2>
                <p className="mt-2 flex-1 text-xs leading-5 text-slate-700 sm:text-sm">Diagnostic, conseils et corrections compatibles avec votre accord.</p>
                <a href="#automatisee" aria-label="Découvrir l’assistance automatisée" className="mt-3 inline-flex items-center gap-2 text-sm font-extrabold text-[#a31c21] underline underline-offset-4">Découvrir <Icon name="arrow" className="h-4 w-4 shrink-0"/></a>
              </article>
              <article className="flex min-w-0 flex-col rounded-2xl border border-slate-300 bg-white p-3 shadow-card sm:p-4">
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white"><Icon name="support"/></span>
                <h2 className="text-base font-extrabold leading-tight text-slate-950 sm:text-lg">Assistance personnalisée</h2>
                <p className="mt-2 flex-1 text-xs leading-5 text-slate-700 sm:text-sm">Un technicien humain vous accompagne selon votre formule.</p>
                <a href="#personnalisee" aria-label="Découvrir l’assistance personnalisée" className="mt-3 inline-flex items-center gap-2 text-sm font-extrabold text-slate-800 underline underline-offset-4">Découvrir <Icon name="arrow" className="h-4 w-4 shrink-0"/></a>
              </article>
            </div>
            <div className="mt-5 rounded-2xl border border-red-100 bg-[#fff5f5] p-4">
              <Link to="/session" className="inline-flex items-center gap-2 text-sm font-extrabold text-[#a31c21] underline underline-offset-4"><Icon name="phone" className="h-5 w-5"/> Accéder à mon assistance sur mobile <Icon name="arrow" className="h-4 w-4"/></Link>
              <p className="mt-2 text-xs leading-5 text-slate-700">Avec votre numéro d’aide existant. Option audio facultative en préparation sur le web mobile, selon le navigateur et les voix locales disponibles. Pas d’accès sans session.</p>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-3 text-xs font-semibold text-slate-600">{['Accompagnement en français', 'Accord avant intervention', 'Particuliers et PME'].map((item) => <span key={item} className="flex items-center gap-1.5"><Icon name="check" className="h-4 w-4 text-[#cb2027]"/>{item}</span>)}</div>
          </div>
          <ProductPreview/>
        </div>
      </section>
      <section id="modes" className="ta-container scroll-mt-24 py-14 sm:py-20">
        <p className="ta-eyebrow">DEUX MODES D’ASSISTANCE</p>
        <h2 className="mt-3 max-w-3xl text-3xl font-extrabold text-slate-950 sm:text-4xl">Comment souhaitez-vous être accompagné ?</h2>
        <p className="mt-3 max-w-3xl text-base leading-7 text-slate-600">Le point de départ est le même : ouvrez TechAssist et décrivez votre besoin. Vous pouvez commencer par l'assistance automatisée et demander un technicien lorsque votre parcours le permet.</p>
        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          <article id="automatisee" className="scroll-mt-24 overflow-hidden rounded-[1.5rem] border border-red-200 bg-white shadow-card">
            <div className="bg-[#fff3f3] p-6 sm:p-8"><span className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-bold text-[#a31c21]"><Icon name="diagnostic" className="h-4 w-4"/> MODE 01 • LE LOGICIEL VOUS ACCOMPAGNE</span><h3 className="mt-4 text-2xl font-extrabold text-slate-950 sm:text-3xl">Assistance automatisée</h3><p className="mt-3 text-sm leading-6 text-slate-700">Le programme identifie les problèmes pris en charge, explique le diagnostic et propose une réponse ou un réglage adapté.</p></div>
            <div className="p-6 sm:p-8"><ul className="space-y-3 text-sm leading-6 text-slate-700">
              {['Diagnostic local Windows : lecture des informations utiles, selon la compétence disponible.', 'Réponses écrites et formation guidée : avancez à votre rythme.', 'Corrections ciblées compatibles : avec l’accord prévu dans la session et les droits nécessaires. Le diagnostic seul ne modifie rien.', 'Relecture du résultat et passage possible à un technicien selon le parcours.'].map(item=><li key={item} className="flex gap-2"><Icon name="check" className="mt-0.5 h-5 w-5 shrink-0 text-[#cb2027]"/>{item}</li>)}
              </ul>
              <div className="mt-6 rounded-2xl border border-red-100 bg-[#fff5f5] p-4"><p className="text-xs font-extrabold uppercase tracking-wide text-[#a31c21]">Exemple concret • le son ne fonctionne plus</p><ol className="mt-3 space-y-2 text-sm leading-6 text-slate-700"><li>1. TechAssist vérifie les réglages audio lisibles.</li><li>2. Il peut proposer de désactiver la sourdine si elle est confirmée, avec accord.</li><li>3. Il relit le réglage ; vous confirmez si le son fonctionne. Sinon, vous demandez une aide humaine.</li></ol></div>
              <a href={WINDOWS_URL} className="ta-button-primary mt-6 w-full gap-2"><Icon name="download" className="h-5 w-5"/> Télécharger Windows</a><a href="#telecharger" className="mt-3 block text-center text-xs font-bold text-[#a31c21] underline underline-offset-4">Android et autres options de téléchargement</a>
              <p className="mt-4 text-xs leading-5 text-slate-500">Version publiée : capacités selon appareil et offre. Le nouvel espace de guidage visuel et de formation Windows présenté sur ce site reste en préparation.</p>
            </div>
          </article>
          <article id="personnalisee" className="scroll-mt-24 overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-card">
            <div className="bg-[#171b26] p-6 text-white sm:p-8"><span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold text-slate-100"><Icon name="support" className="h-4 w-4"/> MODE 02 • UN TECHNICIEN VOUS ACCOMPAGNE</span><h3 className="mt-4 text-2xl font-extrabold sm:text-3xl">Assistance personnalisée</h3><p className="mt-3 text-sm leading-6 text-slate-200">Un technicien humain prend en compte votre situation, échange avec vous et vous accompagne dans la résolution du problème.</p></div>
            <div className="p-6 sm:p-8"><ul className="space-y-3 text-sm leading-6 text-slate-700">
              {['Décrivez votre besoin dans l’application et demandez un technicien selon votre formule.', 'Suivez la demande grâce à votre numéro d’aide existant.', 'Échangez avec le technicien, qui peut proposer une intervention à distance lorsque votre appareil et le parcours le permettent.', 'Si le partage d’écran ou le contrôle à distance est disponible sur votre appareil, il nécessite votre accord. Vous pouvez arrêter la session.'].map(item=><li key={item} className="flex gap-2"><Icon name="check" className="mt-0.5 h-5 w-5 shrink-0 text-slate-800"/>{item}</li>)}
              </ul>
              <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4"><p className="text-xs font-extrabold uppercase tracking-wide text-slate-700">Exemple concret • Outlook ne se synchronise plus</p><ol className="mt-3 space-y-2 text-sm leading-6 text-slate-700"><li>1. Vous décrivez le souci et demandez un technicien dans l'application.</li><li>2. Le technicien examine les informations que vous choisissez de communiquer et vous explique la suite.</li><li>3. Si une intervention à distance est nécessaire et compatible avec votre appareil, vous choisissez de l'autoriser ou non, puis vérifiez le résultat.</li></ol></div>
              <a href="#telecharger" className="ta-button mt-6 w-full gap-2 bg-slate-900 text-white hover:bg-slate-800"><Icon name="support" className="h-5 w-5"/> Démarrer une demande dans l’application</a><Link to="/session" className="mt-3 block text-center text-xs font-bold text-slate-800 underline underline-offset-4">J’ai déjà un numéro d’aide</Link>
              <p className="mt-4 text-xs leading-5 text-slate-500">La prise en charge humaine dépend de votre formule, de la disponibilité du technicien et des capacités de l’appareil. Ce bouton mène au téléchargement existant, pas à une réservation automatique.</p>
            </div>
          </article>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700"><Icon name="shield" className="h-6 w-6 shrink-0 text-[#cb2027]"/><p className="min-w-0 flex-1"><strong>Vous gardez le contrôle.</strong> Ni réparation garantie ni intervention à distance sans le parcours de consentement prévu.</p></div>
      </section>
      <section id="services" className="ta-container py-14 sm:py-20 scroll-mt-24">
        <p className="ta-eyebrow">USAGES TRANSVERSAUX • LES DEUX MODES</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-extrabold text-slate-950 sm:text-4xl">Dépannage, logiciels et formation</h2>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{SERVICES.map((item) => <article key={item.title} className="ta-card flex min-w-0 flex-col p-5 sm:p-6"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff0f0] text-[#cb2027]"><Icon name={item.icon}/></span><h3 className="mt-4 text-xl font-extrabold text-slate-950">{item.title}</h3><p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{item.text}</p><p className="mt-5 border-t border-slate-100 pt-3 text-xs font-bold text-[#a31c21]">{item.state}</p></article>)}</div>
        <div className="mt-10 flex items-end justify-between gap-4">
          <div><p className="ta-eyebrow">UNE AIDE À VISAGE HUMAIN</p><h3 className="mt-2 text-2xl font-extrabold text-slate-950 sm:text-3xl">Votre quotidien, mieux accompagné</h3></div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EDITORIAL.map(item => <figure key={item.src} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
            <img src={item.src} alt={item.alt} width={960} height={540} loading="lazy" decoding="async" className="aspect-video w-full object-cover" />
            <figcaption className="p-5"><h4 className="text-lg font-extrabold text-slate-950">{item.title}</h4><p className="mt-2 text-sm leading-6 text-slate-600">{item.text}</p></figcaption>
          </figure>)}
        </div>
        <p className="mt-4 text-xs text-slate-500">Visuels illustratifs générés pour TechAssist, non photographies de clients.</p>
      </section>
      <section id="applications" className="scroll-mt-24 border-y border-slate-200 bg-white">
        <div className="ta-container py-14 sm:py-20">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end"><div><p className="ta-eyebrow">AIDE AUX APPLICATIONS • EN RECETTE WINDOWS</p><h2 className="mt-3 text-3xl font-extrabold text-slate-950 sm:text-4xl">Une question sur votre logiciel ?</h2><p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600 sm:text-base">Le nouveau parcours propose des guides locaux et des exemples adaptés au logiciel choisi. Pour une question différente, préparez un message texte ou choisissez un guidage écran avec accord.</p></div><a href="#comment" className="ta-button-secondary shrink-0 gap-2">Voir le parcours <Icon name="arrow" className="h-4 w-4"/></a></div>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{APPS.map(([mark, name, desc, color]) => <article key={name} className="flex min-w-0 items-center gap-4 rounded-2xl border border-slate-200 bg-[#fafbfc] p-4 transition hover:border-red-200 hover:bg-white"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-lg font-extrabold text-white" style={{backgroundColor: color}} aria-hidden="true">{mark}</span><div className="min-w-0"><h3 className="font-extrabold text-slate-950">{name}</h3><p className="mt-1 break-words text-xs leading-5 text-slate-600">{desc}</p></div></article>)}</div>
          <p className="mt-4 text-xs leading-5 text-slate-500">Exemples de formation, pas de promesse de prise en charge exhaustive. Les menus et possibilités varient selon version, installation et droits.</p>
        </div>
      </section>
      <section id="comment" className="ta-container scroll-mt-24 py-14 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
          <div><p className="ta-eyebrow">UNE ASSISTANCE À VOTRE RYTHME</p><h2 className="mt-3 text-3xl font-extrabold text-slate-950 sm:text-4xl">Comment commencer ?</h2>
            <ol className="mt-6 space-y-4">{[
              ['Téléchargez et ouvrez', 'Choisissez Windows ou Android. Le parcours de l’application vous permet de démarrer et de retrouver votre numéro d’aide.'],
              ['Décrivez votre problème', 'Choisissez l’assistance automatisée ou demandez un technicien selon votre parcours. Pour les nouveaux guides Windows, le parcours local explique les étapes sans appel IA.'],
              ['Vérifiez et gardez la main', 'Suivez les consignes. Demandez une assistance humaine si le parcours le permet, et validez les interventions nécessaires.'],
            ].map(([title, text], i) => <li key={title} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#cb2027] font-extrabold text-white">{i+1}</span><div><h3 className="font-extrabold text-slate-950">{title}</h3><p className="mt-1 text-sm leading-6 text-slate-600">{text}</p></div></li>)}</ol>
          </div>
          <div className="rounded-[1.5rem] border border-red-100 bg-[#fff5f5] p-6 sm:p-8"><Icon name="shield" className="h-10 w-10 text-[#cb2027]"/><h2 className="mt-4 text-2xl font-extrabold text-slate-950">C’est vous qui décidez.</h2><p className="mt-3 text-sm leading-6 text-slate-700">Le nouveau guidage visuel ne capture pas votre écran en arrière-plan. Prévisualisez, masquez ce qui est sensible et autorisez l’envoi uniquement si vous le souhaitez.</p><ul className="mt-5 space-y-3 text-sm font-semibold text-slate-800">{['Guides locaux sans transmission externe', 'Aide texte : envoi volontaire depuis le chat', 'Partage et intervention à distance sur accord', 'Ne communiquez jamais de mot de passe ou code bancaire'].map((item) => <li className="flex gap-2" key={item}><Icon name="check" className="mt-0.5 h-5 w-5 shrink-0 text-[#cb2027]"/>{item}</li>)}</ul><Link to="/confidentialite" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#a31c21] underline underline-offset-4">Politique de confidentialité <Icon name="arrow" className="h-4 w-4"/></Link></div>
        </div>
      </section>
      <section id="telecharger" className="scroll-mt-24 bg-[#171b26] text-white">
        <div className="ta-container py-14 sm:py-16"><p className="text-xs font-extrabold uppercase tracking-widest text-red-300">VERSION PUBLIÉE</p><h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Téléchargez TechAssist</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">Les deux parcours d’assistance dépendent de votre appareil et de votre formule. Les nouveaux guides Windows présentés ci-dessus seront annoncés à leur publication ; ils ne figurent pas encore dans ces téléchargements.</p>
          <div className="mt-7 grid gap-4 md:grid-cols-3">{[
            { title: 'Windows', text: 'Le programme d’assistance pour ordinateur. Ouvrez le fichier .exe téléchargé et suivez les instructions.', href: WINDOWS_URL, action: 'Télécharger pour Windows', icon: 'screen' as const },
            { title: 'Android', text: 'L’application d’assistance pour téléphone Android. Le fichier APK provient du canal de téléchargement existant.', href: ANDROID_URL, action: 'Télécharger pour Android', icon: 'phone' as const },
          ].map((item) => <article key={item.title} className="flex flex-col rounded-2xl bg-white p-5 text-slate-950"><Icon name={item.icon} className="h-9 w-9 text-[#cb2027]"/><h3 className="mt-3 text-xl font-extrabold">{item.title}</h3><p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{item.text}</p><a href={item.href} className="ta-button-primary mt-5 gap-2"><Icon name="download" className="h-4 w-4"/>{item.action}</a></article>)}<article className="flex flex-col rounded-2xl border border-white/15 bg-white/5 p-5"><Icon name="support" className="h-9 w-9 text-red-300"/><h3 className="mt-3 text-xl font-extrabold">Technicien partenaire</h3><p className="mt-2 flex-1 text-sm leading-6 text-slate-300">Connectez-vous à votre espace existant pour suivre les demandes et intervenir avec l’accord du client.</p><Link to="/technicien" className="ta-button mt-5 border border-white/30 bg-white text-slate-950">Espace technicien</Link></article></div>
        </div>
      </section>
      <section id="suivre" className="ta-container scroll-mt-24 py-12 sm:py-16">
        <form onSubmit={(e) => { e.preventDefault(); if (digits.length === 9) navigate('/session?code=' + digits); }} className="rounded-[1.5rem] border border-slate-200 bg-white p-6 shadow-card sm:flex sm:items-end sm:gap-6">
          <div className="min-w-0 sm:flex-1"><p className="ta-eyebrow">ESPACE CLIENT</p><h2 className="mt-2 text-2xl font-extrabold text-slate-950">Suivre ma demande</h2><p className="mt-2 text-sm leading-6 text-slate-600">Vous avez déjà un numéro d’aide ? Saisissez ses neuf chiffres pour accéder à la session existante.</p></div>
          <div className="mt-4 flex min-w-0 gap-2 sm:mt-0"><input inputMode="numeric" autoComplete="off" placeholder="123 456 789" value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, '').slice(0, 11))} className="ta-input min-w-0 flex-1 text-center font-mono sm:w-44" aria-label="Votre numéro d’aide"/><button disabled={digits.length !== 9} className="ta-button-primary !w-auto shrink-0 disabled:opacity-50">Voir</button></div>
        </form>
      </section>
      <section className="ta-container pb-10"><h2 className="text-2xl font-extrabold text-slate-950">Questions fréquentes</h2><div className="mt-5 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">{FAQ.map(([q,a]) => <details key={q} className="group p-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold text-slate-900 marker:hidden">{q}<span className="text-[#cb2027] group-open:rotate-45" aria-hidden="true">+</span></summary><p className="mt-3 text-sm leading-6 text-slate-600">{a}</p></details>)}</div></section>
    </div>
  );
}