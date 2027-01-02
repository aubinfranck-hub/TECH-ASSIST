import { spawn } from 'node:child_process';
import { runVisualMicrophone } from './visualMicrophone.js';
import { hostname } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { runSkill } from './agent.js';
import { AppApi, DEFAULT_API_BASE, FileAccountStore, answerCompanyRequest, humanAccessFor, joinCompany, readHardwareHash, signIn, startCovered, ensureContact } from './appAccount.js';
import { collectFleetHealth } from './skills/fleetStatus.js';
import { HttpAssistant, type Assistant } from './assistant.js';
import { HttpKnowledge, type Knowledge } from './knowledge.js';
import { ChatUi, DEFAULT_SITE } from './chatServer.js';
import { appWindowPlan, cleanupProfile, fallbackOnUnconnected, safeBrowserUrl } from './browser.js';
import { converse } from './conversation.js';
import { notifyFatal } from './fatal.js';
import { relayWithTechnician } from './humanRelay.js';
import { personalSupportUrl } from './personalSupport.js';
import { makeSpeaker } from './speech.js';
import { isAdmin, launchElevated } from './elevate.js';
import { PowerShellRunner } from './powershell.js';
import { repairMyPc } from './repairPc.js';
import { AGENT_VERSION, checkForUpdate, cleanupOldVersion } from './selfUpdate.js';
import { installShortcuts } from './shortcuts.js';
import { ProgressSync } from './progressSync.js';
import { CompositeReporter, ConsoleReporter, HttpReporter } from './reporters.js';
import { resolveSkill, SKILL_MENU } from './skills/index.js';
import type { Action, ConversationUi, Reporter } from './types.js';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

/** Conversation dans le terminal (option --console). */
function consoleUi(rl: ReturnType<typeof createInterface>): ConversationUi {
  const yes = async (question: string) => {
    const answer = (await rl.question(`${question} [o/n] `)).trim().toLowerCase();
    return answer === 'o' || answer === 'oui' || answer === 'y';
  };
  return {
    info: (message) => console.log(`\n${message}`),
    confirmAction: (action: Action) => yes(`\n${action.title}\n${action.explanation}\nJe peux le faire ?`),
    confirmFixed: (question) => yes(question),
    ask: async (prompt) => {
      const answer = (await rl.question(`\n${prompt}\n> `)).trim();
      return answer === '' ? null : answer;
    },
    choose: async (question, options) => {
      console.log(`\n${question}`);
      options.forEach((option, index) => console.log(`  ${index + 1}. ${option}`));
      const n = Number((await rl.question('Votre choix : ')).trim());
      return Number.isInteger(n) && n >= 1 && n <= options.length ? n - 1 : null;
    },
  };
}

let windowPlan: ReturnType<typeof appWindowPlan> = null;

function openBrowser(url: string, connected?:()=>boolean) {
  if(!safeBrowserUrl(url))return;
  const fallback=()=>{
    const browser=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{detached:true,stdio:'ignore',windowsHide:true});
    browser.once('error',()=>{if(connected&&!connected())notifyFatal(new Error('Le navigateur ne démarre pas. Ouvrez TechAssist depuis votre session Windows.'));});
    browser.unref();
  };
  const plan=flag('browser-tab')?null:appWindowPlan(url);
  if(!plan)return fallback();
  windowPlan=plan;
  const child=spawn(plan.command,plan.args,{detached:true,stdio:'ignore',windowsHide:false});
  const guard=connected?fallbackOnUnconnected(connected,fallback):undefined;
  child.once('error',guard?guard.onFailure:fallback);
  child.once('exit',code=>{if(code!==0)guard?.onFailure();});
  child.unref();
}

async function main() {
  if (process.platform !== 'win32') {
    console.error("Cet agent fonctionne uniquement sous Windows pour l'instant.");
    process.exit(2);
  }

  if(flag('visual-excel-product')||flag('visual-excel-connected')){
    const q=arg('excel-filter-request');if(!q||q.length>200||q.startsWith('-')){process.exitCode=2;return;}
    process.exitCode=await runVisualMicrophone(false,false,false,false,q,true,flag('visual-excel-connected'));return;
  }
  // Explicit local Excel action: never opens a file or processes a model command; native confirmation required.
  if(flag('visual-excel-filter-local')){
    const q=arg('excel-filter-request');
    if(!q||q.length>200||q.startsWith('-')){console.error('Précisez une demande Excel explicite.');process.exitCode=2;return;}
    process.exitCode=await runVisualMicrophone(false,false,false,false,q);return;
  }
  // Recette visuelle isolée : avant mise à jour, raccourcis, droits admin, réseau et compte.
  if (flag('visual-microphone') || flag('visual-assistance') || flag('visual-demo-fixture')) {
    process.exitCode = await runVisualMicrophone(flag('visual-smoke'), flag('visual-microphone'), flag('visual-mock-screen'), flag('visual-demo-fixture'),undefined,false,false,arg('visual-demand'));
    return;
  }

  // Mise à jour automatique : avant tout le reste, jamais bloquante (sans Internet ou sans droits, on continue avec cette version).
  await cleanupOldVersion();
  const update = await checkForUpdate().catch(() => ({ status: 'skipped' as const, reason: 'erreur' }));
  if (update.status === 'restarting') process.exit(0);

  // Raccourci « Tech Assist » (Bureau + menu Démarrer) au premier lancement, avant l'élévation : le Bureau est celui de l'utilisateur.
  await installShortcuts({ version: AGENT_VERSION }).catch(() => undefined);

  // Le chat, la formation et le diagnostic restent non élevés. Les actions privilégiées sont traitées après diagnostic.

  // Compte rendu au serveur : seulement si l'application a une session ouverte.
  const reporters: Reporter[] = [new ConsoleReporter()];
  const apiBase = arg('api') ?? process.env.TECH_ASSIST_API;
  const token = arg('token') ?? process.env.TECH_ASSIST_TOKEN;
  const sessionId = arg('session') ?? process.env.TECH_ASSIST_SESSION;
  const online = !!(apiBase && token && sessionId);
  if (online) reporters.push(new HttpReporter(apiBase!, token!, sessionId!));
  const reporter = new CompositeReporter(reporters);
  const assistant: Assistant | undefined = online ? new HttpAssistant(apiBase!, token!, sessionId!) : undefined;
  const knowledge: Knowledge | undefined = online ? new HttpKnowledge(apiBase!, token!, sessionId!) : undefined;
  const runner = new PowerShellRunner();
  // Nom de l'ordinateur pour l'en-tête des rapports (affichage seulement ; jamais utilisé dans un script).
  const machine = hostname().replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 40) || undefined;

  // Mode direct : une compétence précise, dans le terminal.
  const direct = arg('skill') ?? (arg('service') ? `service:${arg('service')}` : undefined);
  if (direct === 'repair') {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const outcome = await repairMyPc({ runner, ui: consoleUi(rl), reporter, machine, isAdmin:isAdmin() });
    console.log(`\nRésultat : ${outcome.status}`);
    rl.close();
    process.exit(0);
  }
  if (direct) {
    const skill = resolveSkill(direct);
    if (!skill) {
      console.error(`Compétence inconnue : ${direct}. Disponibles : repair, ${SKILL_MENU.map((c) => c.id).join(', ')}, server:<hôte>, install:<logiciel>, service:<nom>`);
      process.exit(2);
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const outcome = await runSkill(skill, { runner, ui: consoleUi(rl), reporter, machine, isAdmin:isAdmin() });
    console.log(`\nRésultat : ${outcome.status}`);
    rl.close();
    process.exit(0);
  }

  // Mode conversation (par défaut) : page de chat dans le navigateur, ou terminal avec --console.
  if (flag('console')) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const result = await converse({ runner, ui: consoleUi(rl), reporter, assistant, machine, knowledge, isAdmin:isAdmin() });
    console.log(`\nConversation terminée (${result.turns} demande(s)${result.handedOver ? ', technicien demandé' : ''}).`);
    rl.close();
    process.exit(0);
  }

  const chat = await ChatUi.start();
  // Explicit local button, fixed executable and arguments. No arbitrary browser command.
  let visualChild: ReturnType<typeof spawn> | undefined;
  chat.onVisual = (question,mode) => {
    if (visualChild && visualChild.exitCode === null && !visualChild.killed) return false;
    try {
      const isNode = /(^|[\\/])node(\.exe)?$/i.test(process.execPath);
      const entry=question?(mode==='assistant'?['--visual-assistance','--visual-demand',question]:[mode==='excel-connected'?'--visual-excel-connected':'--visual-excel-product','--excel-filter-request',question]):['--visual-assistance'];
      const args = isNode ? [process.argv[1]!, ...entry] : entry;
      visualChild = spawn(process.execPath, args, { detached: true, windowsHide: false, stdio: 'ignore' });
      visualChild.once('error', () => { visualChild = undefined; chat.info('Impossible de lancer le guidage visuel.'); });
      visualChild.once('close', (code) => { visualChild = undefined; if(question&&mode!=='assistant')chat.info(code===0?'Filtrage réel vérifié dans Excel. Consultez le résultat affiché dans la fenêtre Excel.':'Filtrage non confirmé, annulé ou indisponible. Aucun enregistrement automatique.'); });
      visualChild.unref();
      return true;
    } catch { return false; }
  };
  chat.showVersion(
    AGENT_VERSION,
    update.status === 'current' ? 'à jour' : update.status === 'failed' ? `mise à jour échouée : ${update.reason}` : update.status === 'skipped' ? `mise à jour non vérifiée : ${update.reason}` : undefined,
  );
  if (update.status === 'failed') chat.info(`Une nouvelle version de Tech Assist existe mais elle n'a pas pu s'installer (${update.reason}). Téléchargez-la de nouveau sur le site : le fichier se met ensuite à jour tout seul.`);
  if (online) chat.speaker = makeSpeaker(apiBase!, token!);
  console.log(`Ouverture de l'assistant dans votre navigateur : ${chat.url}`);
  if (!flag('no-browser')) openBrowser(chat.url,()=>chat.hasConnectedWindow());

  // Sans session fournie en ligne de commande (cas du double-clic) : connexion par email, puis assistance couverte.
  let conversationReporter: Reporter = reporter;
  let conversationAssistant: Assistant | undefined = assistant;
  let conversationKnowledge: Knowledge | undefined = knowledge;
  let companyDeps: Parameters<typeof converse>[0]['company'];
  let conversationScope: Parameters<typeof converse>[0]['scope'];
  let startedSession: { token: string; sessionId: string; code?: string } | null = null;
  let account: { api: AppApi; store: FileAccountStore } | null = null;
  if (!online && !flag('offline')) {
    chat.info("L'assistant écran et les actions locales sont prêts, sans compte. Décrivez votre besoin dans le panneau Assistant écran et actions. Pour le service informatique en ligne, connectez-vous.");
    const service=await chat.chooseOnlineService();
    if(service!==0){await chat.close();cleanupProfile(windowPlan);return;}
    const api = new AppApi(apiBase ?? DEFAULT_API_BASE);
    const deps = { ui: chat, api, store: new FileAccountStore(), hardwareHash: await readHardwareHash(runner) };
    account = { api, store: deps.store };
    const login = await signIn(deps);
    if (login) {
      const token = login.token;
      companyDeps = { join: (code, deviceName) => joinCompany(api, token, code, deviceName) };
      // État de santé du poste pour l'espace entreprise (sans effet si le PC n'est rattaché à aucune entreprise).
      collectFleetHealth(runner).then((health) => api.heartbeat(token, health as Record<string, number | boolean>)).catch(() => undefined);
      // Demande de diagnostic de l'entreprise (lecture seule, avec l'accord de l'utilisateur).
      await answerCompanyRequest({ ui: chat, api, runner, reporter, machine }, token).catch(() => undefined);
    }
    const startDeps = { ...deps, openUrl: (u: string) => { if (!flag('no-browser')) openBrowser(u); } };
    const started = login ? await startCovered(startDeps, login) : null;
    conversationScope = started?.scope;
    if (started) {
      startedSession = { token: started.token, sessionId: started.sessionId, code: started.code };
      const base = apiBase ?? DEFAULT_API_BASE;
      // Offre « Assistance IA » (500 FCFA) : pas de technicien, sauf complément. Le bouton de la fenêtre et l'agent suivent la même règle.
      const human = humanAccessFor(startDeps, started);
      chat.technicianIncluded = () => human.included;
      conversationReporter = new CompositeReporter([new ConsoleReporter(), new HttpReporter(base, started.token, started.sessionId, fetch, human)]);
      conversationAssistant = new HttpAssistant(base, started.token, started.sessionId);
      conversationKnowledge = new HttpKnowledge(base, started.token, started.sessionId);
      chat.speaker = makeSpeaker(base, started.token);
      if (started.code) {
        chat.showHelpCode(started.code);
        chat.info(`Votre numéro d'aide est le ${started.code.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')} (affiché en haut de la fenêtre). Si un technicien doit se connecter, donnez-lui ce numéro.`);
      }
      // L'agent installé sur le PC fait lui-même le travail : « agent IA indisponible » ne concerne que l'assistant en ligne (questions).
      chat.info(
        started.coverage === 'free_offer'
          ? 'Votre assistance offerte est démarrée.'
          : started.coverage === 'company'
            ? "L'abonnement de votre entreprise couvre ce poste."
            : started.coverage === 'paid_forfait'
              ? started.scope === 'diagnostic'
                ? "Votre assistance est en lecture seule : j'analyse et j'explique, sans rien modifier."
                : started.humanIncluded
                  ? 'Votre forfait est actif : je commence, et un technicien prend le relais si le problème le demande.'
                  : 'Votre forfait « Assistance IA » est actif : je répare avec vous, étape par étape.'
              : 'Votre abonnement est actif.',
      );
    } else {
      chat.info("Je continue sans compte : je peux réparer votre PC, mais l'assistant en ligne (questions, formation) n'est pas disponible.");
    }
  }

  chat.setServiceConnection(online||startedSession?'ready':'local');
  chat.progress(2);
  // Le bouton « Parler à un technicien » : on retient si le serveur a bien enregistré la demande (c'est lui qui alerte les techniciens).
  let buttonHandoff: Promise<boolean> | null = null;
  chat.onHandoff = () => {
    buttonHandoff = conversationReporter
      .event({ type: 'escalated', skill: 'conversation', message: 'Le client demande un technicien' })
      .then(() => true, () => false);
  };
  const relayTarget = () => {
    if (online) return { api: new AppApi(apiBase!), token: token!, sessionId: sessionId! };
    const base = apiBase ?? DEFAULT_API_BASE;
    return startedSession ? { api: new AppApi(base), token: startedSession.token, sessionId: startedSession.sessionId } : null;
  };
  // Le technicien suit l'intervention en direct : l'état des tâches part vers le serveur (sans effet sans session ouverte).
  // Comme AnyDesk : si le technicien tape le numéro d'aide et prend la demande, la fenêtre le détecte et passe au partage d'écran.
  const watchTarget = relayTarget();
  const watcher = watchTarget
    ? setInterval(() => {
        watchTarget.api
          .relayPoll(watchTarget.token, watchTarget.sessionId, 0)
          .then((poll) => {
            if (poll.state.claimed && !chat.wasHandedOff()) {
              clearInterval(watcher);
              chat.technicianArrived(poll.state.technician);
            }
          })
          .catch(() => undefined);
      }, 4000)
    : undefined;
  const progressTarget = relayTarget();
  const progress = progressTarget ? new ProgressSync(apiBase ?? DEFAULT_API_BASE, progressTarget.token, progressTarget.sessionId) : null;
  if (progress) chat.onTasks = (snapshot) => progress.update(snapshot);
  const result = await converse({ runner, ui: chat, reporter: conversationReporter, assistant: conversationAssistant, knowledge: conversationKnowledge, machine, company: companyDeps, scope: conversationScope, autonomous: true, isAdmin: isAdmin(), ...(!flag('no-elevate') && flag('offline') && !online && !startedSession ? {requestAdmin:()=>launchElevated(process.argv)} : {}) });
  if (watcher) clearInterval(watcher);
  if (result.handedOver && !result.relaunched) {
    const recorded = !result.escalationFailed && (buttonHandoff ? await buttonHandoff : true);
    const target = relayTarget();
    if (recorded && target) {
      chat.resumeAfterHandoff();
      // Avec l'accord du client, l'écran du PC est partagé avec le technicien (RustDesk) avant la discussion.
      // Les coordonnées ne sont demandées qu'ici, quand un technicien intervient (rien à saisir pour démarrer).
      if (account) await ensureContact({ ui: chat, api: account.api, store: account.store }, target.token).catch(() => false);
      // Le technicien est distinct de l'IA. Le client ouvre volontairement le dossier
      // de prise en main, sans installation silencieuse ni mot de passe permanent.
      chat.info("Votre demande personnalisée est enregistrée. Vous pouvez discuter pendant l'attente du technicien.");
      let code = startedSession?.code;
      if (!code) {
        try {
          const root = apiBase ?? DEFAULT_API_BASE;
          const prefix = root.endsWith('/') ? root.slice(0,-1) : root;
          const response = await fetch(`${prefix}/api/app/sessions/${target.sessionId}/personal-support`, { headers: { Authorization: `Bearer ${target.token}` }, signal: AbortSignal.timeout(10000) });
          if (response.ok) code = (await response.json() as { code?: string }).code;
        } catch { /* La discussion reste accessible si le dossier ne peut pas être ouvert. */ }
      }
      const dossier = personalSupportUrl(DEFAULT_SITE, code);
      if (dossier && !flag('no-browser')) {
        const choice = await chat.choose("Voulez-vous ouvrir la fenêtre de prise en main personnalisée ? Le technicien devra demander votre accord dans RustDesk.", ["Ouvrir mon contrôle à distance", "Discussion seulement"]);
        if (choice === 0) {
          const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', dossier], { detached: true, stdio: 'ignore', windowsHide: true });
          browser.once('error', () => chat.info("Impossible d'ouvrir le dossier. La discussion reste disponible."));
          browser.unref();
          chat.info("Le dossier de contrôle à distance est demandé dans votre navigateur. Attendez votre technicien et autorisez seulement la connexion que vous reconnaissez. Aucun mot de passe n'est nécessaire. Pour arrêter, déconnectez et quittez RustDesk, puis révoquez.");
        }
      } else chat.info("La prise en main n'est pas disponible dans ce dossier ; vous pouvez discuter avec le technicien.");
      await relayWithTechnician({ ui: chat, api: target.api, token: target.token, sessionId: target.sessionId });
      chat.info("Si vous avez ouvert RustDesk, déconnectez et quittez cette application. Le dossier TechAssist ne peut pas fermer une connexion RustDesk à votre place.");
    } else {
      chat.info(
        `Je n'ai pas réussi à prévenir un technicien (connexion Internet, ou assistance non démarrée). Réessayez dans un moment, ou écrivez-nous depuis ${DEFAULT_SITE.replace('https://', '')} : votre demande sera traitée.`,
      );
    }
  }
  if (!result.relaunched) chat.info("TechAssist se ferme. Si vous avez ouvert RustDesk, quittez-le après avoir déconnecté la session.");
  progress?.stop();
  await Promise.race([progress?.flush(), new Promise((r) => setTimeout(r, 3000))]); // dernier état envoyé au technicien
  await new Promise((r) => setTimeout(r, 1500)); // laisse la page afficher le dernier message
  await chat.close();
  cleanupProfile(windowPlan);
  console.log(`Conversation terminée (${result.turns} demande(s)${result.handedOver ? ', technicien demandé' : ''}).`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  notifyFatal(err);
  process.exit(1);
});
