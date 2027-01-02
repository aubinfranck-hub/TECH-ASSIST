import {readFile} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:18798';
const [mode,path]=process.argv.slice(2);
assert(['--mock','--budget','--invalid','--no-auth','--off'].includes(mode));
const state=await (await fetch(base+'/health')).json();
assert(state.recette&&state.excel); assert(mode==='--off'?state.mode==='off':state.mode==='mock');
const token=(await readFile(path,'utf8')).trim();
const columns=['A','B'].map((letter,i)=>({id:randomBytes(16).toString('hex'),letter,selected:i===0}));
const body={requestId:randomUUID(),application:'excel',question:'Filtrer la colonne A sur « Sérum »',rangeKind:'selection',columns,reviewed:true,consent:true,provider:'deepseek'};
if(mode==='--invalid')body.question='Filtrer B sur « Autre »';
const headers={'Content-Type':'application/json',...(mode==='--no-auth'?{}:{Authorization:'Bearer '+token})};
const response=await fetch(base+'/api/app/visual/excel-filter',{method:'POST',headers,body:JSON.stringify(body)});
const reply=await response.json();
if(mode==='--mock'){assert.equal(response.status,200);assert.equal(reply.kind,'filter');assert.equal(reply.columnId,columns[0].id);assert.equal(reply.criterion,'Sérum');}
else assert.equal(response.status,{'--budget':429,'--invalid':400,'--no-auth':401,'--off':503}[mode]);
console.log('EXCEL_RECIPE_'+mode.slice(2).toUpperCase()+'_OK');
