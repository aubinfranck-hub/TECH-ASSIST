// Windows CI-only synthetic stand-in for the isolated API. No provider network. Docker CI tests the real API separately.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
if(process.env.CI!=='true'||process.env.GITHUB_ACTIONS!=='true'||!process.argv[2])throw new Error('CI fixture only.');
const token=readFileSync(process.argv[2],'utf8').trim();
let remaining=2;
const first='Étape 1 : Vérifier les commandes',second='Étape 2 : Examiner le document fictif';
const server=createServer(async(req,res)=>{
 const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=UTF-8'});res.end(JSON.stringify(body));};
 if(req.url==='/health'&&req.method==='GET')return send(200,{ready:true,recette:true,context:true,mode:'mock',mock:true,remaining});
 if(req.url!=='/api/app/visual/context'||req.method!=='POST')return send(404,{code:'not_found'});
 if(req.headers.authorization!=='Bearer '+token)return send(401,{code:'unauthorized'});
 if(remaining<1)return send(429,{code:'visual_budget'});
 try{
  let n=0;const parts=[];for await(const c of req){n+=c.length;if(n>16000)return send(413,{code:'too_large'});parts.push(c);}
  const b=JSON.parse(Buffer.concat(parts).toString('utf8')),expected=remaining===2?first:second;
  if(b.application!=='techassist-fixture'||b.question!==(remaining===2?'Comment vérifier les commandes de cette formation fictive ?':'Comment examiner le document fictif après vérification ?')||b.provider!=='deepseek'||b.reviewed!==true||b.consent!==true||b.image||b.title||!Array.isArray(b.controls)||b.controls.some(c=>c.role!=='button'||![first,'Étape 1 : Vérifiée',second].includes(c.label)||!/^[0-9a-f]{32}$/.test(c.id)))return send(400,{code:'fixture_only'});
  const target=b.controls.find(c=>c.label===expected);
  if(!target)return send(422,{code:'missing_target'});
  remaining--;return send(200,{kind:'target',targetId:target.id,text:'Commande fictive visible.',confidence:'high'});
 }catch{return send(400,{code:'invalid'});}
});
server.listen(18797,'127.0.0.1');
