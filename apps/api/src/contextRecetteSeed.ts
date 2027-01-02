import { CONTEXT_RECIPE_INSTALL_ID } from './contextRecetteGuard.js';
import { pool } from './db/pool.js';
import { signAppToken } from './middleware/appAuth.js';
const db=await pool.connect();
try{
 await db.query('BEGIN');
 await db.query("SELECT pg_advisory_xact_lock(hashtext('context-recette-seed'))");
 let r=await db.query("SELECT id,token_version FROM app_installs WHERE id=$1",[CONTEXT_RECIPE_INSTALL_ID]);
 if(!r.rowCount){
  await db.query("INSERT INTO app_installs(id,install_id,platform,client_email,client_phone,client_name) VALUES($1,'context-recette-fictive','windows','context-recette@example.invalid','+2250000000000','RECETTE FICTIVE')",[CONTEXT_RECIPE_INSTALL_ID]);
  const o=await db.query("INSERT INTO orders(client_phone,client_email,client_name,plan_id,amount_fcfa,status,platform,app_install_id,mode) VALUES('+2250000000000','context-recette@example.invalid','RECETTE FICTIVE','assistance_offerte',0,'paid','windows',$1,'ia') RETURNING id",[CONTEXT_RECIPE_INSTALL_ID]);
  await db.query("INSERT INTO sessions(order_id,session_code,status,platform,code_expires_at,duration_minutes,started_at,ends_at,mode,kind) VALUES($1,'000018797','active','windows',now()+interval '45 minutes',45,now(),now()+interval '45 minutes','ia','assistance')",[o.rows[0].id]);
  r=await db.query("SELECT token_version FROM app_installs WHERE id=$1",[CONTEXT_RECIPE_INSTALL_ID]);
 }else{
  const active=await db.query("SELECT 1 FROM sessions s JOIN orders o ON o.id=s.order_id WHERE o.app_install_id=$1 AND s.status='active' AND s.ends_at>now()",[CONTEXT_RECIPE_INSTALL_ID]);
  if(active.rowCount!==1)throw new Error('Session recette expirée ; pas de réarmement automatique du budget.');
 }
 await db.query('COMMIT');
 // Print exclusively to caller-controlled root-only redirect. Never print provider secrets.
 process.stdout.write(signAppToken(CONTEXT_RECIPE_INSTALL_ID,r.rows[0].token_version)+'\n');
}catch(e){await db.query('ROLLBACK').catch(()=>{});console.error('Seed fictif refusé.');process.exitCode=1;}finally{db.release();await pool.end();}
