/** Fail closed before migrations/seed/listen. This environment is never the production API. */
export const RECIPE_INSTALL_ID='00000000-0000-4000-8000-000000018796';
export function assertVisualRecette(env:NodeJS.ProcessEnv=process.env){
  if(env.VISUAL_RECETTE_MODE!=='1'||env.NODE_ENV!=='production')throw new Error('Mode recette visuelle obligatoire.');
  let u:URL;try{u=new URL(env.DATABASE_URL||'');}catch{throw new Error('Base recette non configurée.');}
  if(u.protocol!=='postgres:'||u.hostname!=='visual-db'||u.pathname!=='/techassist_visual_recette'||u.username!=='visual_recette'||u.password.length<24||u.search||u.hash)throw new Error('Base non isolée : refus de démarrer.');
  if(!env.JWT_SECRET||env.JWT_SECRET.length<32||/change-me|password|secret/i.test(env.JWT_SECRET))throw new Error('JWT recette aléatoire obligatoire.');
  if(env.VISUAL_RECETTE_MOCK==='1'&&[env.GEMINI_API_KEY,env.DEEPSEEK_API_KEY].some(k=>k&&!k.startsWith('mock-')))throw new Error('Clé réelle interdite en recette mock.');
  for(const k of ['SMTP_HOST','SMTP_USER','SMTP_PASS','JEKO_API_KEY','JEKO_API_SECRET','JEKO_STORE_ID','MOBILE_MONEY_AGGREGATOR','MOBILE_MONEY_WEBHOOK_SECRET','ALERT_WEBHOOK_URL','TECH_ALERT_EMAILS','RUSTDESK_ID_SERVER','VAPID_PRIVATE_KEY','ANTHROPIC_API_KEY']){
    if(env[k])throw new Error('Service externe interdit en recette : '+k);
  }
}
assertVisualRecette();
