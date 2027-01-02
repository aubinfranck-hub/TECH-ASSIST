/** Fail closed before migration or listen. This server serves only an isolated synthetic context recipe. */
export const CONTEXT_RECIPE_INSTALL_ID='00000000-0000-4000-8000-000000018797';
export function assertContextRecette(env:NodeJS.ProcessEnv=process.env){
 if(env.CONTEXT_RECETTE_MODE!=='1'||env.NODE_ENV!=='production')throw new Error('Mode recette contextuelle obligatoire.');
 let u:URL;try{u=new URL(env.DATABASE_URL||'');}catch{throw new Error('Base recette non configurée.');}
 if(u.protocol!=='postgres:'||u.hostname!=='context-db'||u.pathname!=='/techassist_context_recette'||u.username!=='context_recette'||u.password.length<24||u.search||u.hash)throw new Error('Base non isolée : refus de démarrer.');
 if(!env.JWT_SECRET||env.JWT_SECRET.length<32||/change-me|password|secret/i.test(env.JWT_SECRET))throw new Error('JWT recette aléatoire obligatoire.');
 const mode=env.CONTEXT_RECETTE_PROVIDER||'mock';
 if(!['off','mock','deepseek'].includes(mode))throw new Error('Mode fournisseur invalide.');
 if(mode==='off'){
  if(env.VISUAL_CONTEXT_AI_ENABLED!=='false'||env.DEEPSEEK_API_KEY)throw new Error('Recette arrêtée : clé et activation interdites.');
 }else{
  if(env.VISUAL_CONTEXT_AI_ENABLED!=='true'||env.VISUAL_AI_ENABLED!=='true')throw new Error('Activation recette explicite requise.');
  if(mode==='mock'&&(env.DEEPSEEK_API_KEY!=='mock-deepseek'||env.CONTEXT_RECETTE_PAID_APPROVED))throw new Error('Recette mock : clé fictive obligatoire.');
  if(mode==='deepseek'&&(env.CONTEXT_RECETTE_PAID_APPROVED!=='YES_TWO_SYNTHETIC_REQUESTS'||!env.DEEPSEEK_API_KEY||env.DEEPSEEK_API_KEY.startsWith('mock-')||env.VISUAL_DEEPSEEK_MODEL!=='deepseek-flash'))throw new Error('Recette réelle : autorisation Deux requêtes et clé DeepSeek obligatoires.');
 }
 for(const k of ['GEMINI_API_KEY','SMTP_HOST','SMTP_USER','SMTP_PASS','JEKO_API_KEY','JEKO_API_SECRET','JEKO_STORE_ID','MOBILE_MONEY_AGGREGATOR','MOBILE_MONEY_WEBHOOK_SECRET','ALERT_WEBHOOK_URL','TECH_ALERT_EMAILS','RUSTDESK_ID_SERVER','VAPID_PRIVATE_KEY','ANTHROPIC_API_KEY','QWEN_API_KEY']){
  if(env[k])throw new Error('Service externe interdit en recette : '+k);
 }
 return mode;
}
assertContextRecette();
