import { EXCEL_RECIPE_INSTALL_ID } from './excelRecetteGuard.js';
import { pool } from './db/pool.js';
import jwt from 'jsonwebtoken';
const db=await pool.connect();
try{
 await db.query('BEGIN');
 await db.query("SELECT pg_advisory_xact_lock(hashtext('excel-recette-seed'))");
 let r=await db.query("SELECT id,token_version FROM app_installs WHERE id=$1",[EXCEL_RECIPE_INSTALL_ID]);
 if(!r.rowCount){
  await db.query("INSERT INTO app_installs(id,install_id,platform,client_email,client_phone,client_name) VALUES($1,'excel-recette-fictive','windows','excel-recette@example.invalid','+2250000000000','RECETTE FICTIVE')",[EXCEL_RECIPE_INSTALL_ID]);
  const o=await db.query("INSERT INTO orders(client_phone,client_email,client_name,plan_id,amount_fcfa,status,platform,app_install_id,mode) VALUES('+2250000000000','excel-recette@example.invalid','RECETTE FICTIVE','assistance_offerte',0,'paid','windows',$1,'ia') RETURNING id",[EXCEL_RECIPE_INSTALL_ID]);
  await db.query("INSERT INTO sessions(order_id,session_code,status,platform,code_expires_at,duration_minutes,started_at,ends_at,mode,kind) VALUES($1,'000018798','active','windows',now()+interval '45 minutes',45,now(),now()+interval '45 minutes','ia','assistance')",[o.rows[0].id]);
  r=await db.query("SELECT token_version FROM app_installs WHERE id=$1",[EXCEL_RECIPE_INSTALL_ID]);
 }else{
  const active=await db.query("SELECT 1 FROM sessions s JOIN orders o ON o.id=s.order_id WHERE o.app_install_id=$1 AND s.status='active' AND s.ends_at>now()",[EXCEL_RECIPE_INSTALL_ID]);
  if(active.rowCount!==1)throw new Error('Session recette expirée ; pas de réarmement automatique du budget.');
 }
 await db.query('COMMIT');
 // Print exclusively to caller-controlled root-only redirect. Never print provider secrets.
 process.stdout.write(jwt.sign({kind:'app',sub:EXCEL_RECIPE_INSTALL_ID,ver:r.rows[0].token_version},process.env.JWT_SECRET!,{expiresIn:'45m',audience:'tech-assist-app'})+'\n');
}catch(e){await db.query('ROLLBACK').catch(()=>{});console.error('Seed fictif refusé.');process.exitCode=1;}finally{db.release();await pool.end();}
