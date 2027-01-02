import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

// Tiny, deterministic, baseline 4:4:4 JPEG of a 32×32 red square. No user data, library or external source.
function redJpeg(){
 const bytes=[255,216];
 const segment=(marker,data)=>{const length=data.length+2;bytes.push(255,marker,length>>8,length&255,...data);};
 segment(224,[74,70,73,70,0,1,1,0,0,1,0,1,0,0]); // JFIF
 segment(219,[0,...Array(64).fill(8)]);
 segment(192,[8,0,32,0,32,3,1,17,0,2,17,0,3,17,0]);
 segment(196,[0,0,0,0,12,...Array(12).fill(0),...Array.from({length:12},(_,i)=>i)]); // DC 12 four-bit codes
 segment(196,[16,1,...Array(15).fill(0),0]); // AC EOB
 segment(218,[3,1,0,2,0,3,0,0,63,0]);
 let bits='';
 for(let block=0;block<16;block++){
  for(const diff of (block===0?[-52,-43,127]:[0,0,0])){
   const size=diff===0?0:Math.floor(Math.log2(Math.abs(diff)))+1;
   bits+=size.toString(2).padStart(4,'0');
   if(size)bits+=(diff<0?((1<<size)-1+diff):diff).toString(2).padStart(size,'0');
   bits+='0';
  }
 }
 bits=bits.padEnd(Math.ceil(bits.length/8)*8,'1');
 for(let i=0;i<bits.length;i+=8){const v=parseInt(bits.slice(i,i+8),2);bytes.push(v);if(v===255)bytes.push(0);}
 bytes.push(255,217);return Buffer.from(bytes);
}
const args=process.argv.slice(2);
if(args[0]==='--image-only'&&args[1]){writeFileSync(args[1],redJpeg(),{flag:'wx'});process.exit(0);}
const flag=args[0],provider=args[1],tokenPath=args[2];
if(!['--confirm-synthetic-paid','--confirm-mock'].includes(flag)||!['gemini','deepseek'].includes(provider)||!tokenPath){
 console.error('Usage: node scripts/visual-recette-smoke.mjs --confirm-synthetic-paid gemini|deepseek /root/recipe.token');process.exit(2);
}
const base='http://127.0.0.1:18796';
const health=await fetch(base+'/health',{signal:AbortSignal.timeout(5000)}).then(r=>r.json());
if(health.recette!==true||health.ready!==true||((flag==='--confirm-mock')!==(health.mock===true)))throw new Error('Mode recette non confirmé, aucun appel.');
const token=readFileSync(tokenPath,'utf8').trim();
if(!/^[A-Za-z0-9_.-]{40,1200}$/.test(token))throw new Error('Jeton recette absent.');
const r=await fetch(base+'/api/app/visual/analyze',{method:'POST',redirect:'error',signal:AbortSignal.timeout(28_000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({
 requestId:randomUUID(),question:'Image synthétique de recette. Quelle couleur est visible ? Aucune action demandée.',
 image:redJpeg().toString('base64'),mimeType:'image/jpeg',reviewed:true,consent:true,providers:[provider]
})});
const data=await r.json();
console.log(JSON.stringify({status:r.status,provider:data.provider,model:data.model,observations:data.observations,steps:data.steps,confidence:data.confidence,code:data.code}));
if(!r.ok||data.provider!==provider)process.exitCode=1;
