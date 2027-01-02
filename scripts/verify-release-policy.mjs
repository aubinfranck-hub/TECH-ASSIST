import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {fileURLToPath} from 'node:url';

const valid=v=>typeof v==='string'&&/^\d+(\.\d+){1,3}$/.test(v);
export function assertMonotone(a,b){
 if(!valid(a)||!valid(b))throw Error('Version illisible : refus');
 const x=a.split('.').map(Number),y=b.split('.').map(Number);
 if([...x,...y].some(n=>!Number.isSafeInteger(n)))throw Error('Version hors limites');
 for(let i=0;i<Math.max(x.length,y.length);i++){
  const d=(x[i]||0)-(y[i]||0);
  if(d>0)return;
  if(d<0)break;
 }
 throw Error('Version non monotone : refus');
}
const guard="github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.publish == true";
export const mayPublish=(event,ref,publish)=>event==='workflow_dispatch'&&ref==='refs/heads/main'&&publish===true;
export function checkWorkflow(){
 const workflow=readFileSync(new URL('../.github/workflows/build-agent-windows.yml',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assert.equal(workflow.split('if: '+guard).length-1,2,'guard on publish job and release step');
 assert.match(workflow,/type: boolean\s+required: true\s+default: false/);
 const boundary=workflow.indexOf('\n  publish:\n');assert.ok(boundary>workflow.indexOf('  build:'),'publish job boundary');
 const build=workflow.slice(workflow.indexOf('  build:'),boundary);
 assert.ok(build.includes('actions/upload-artifact@v4'));
 assert.ok(!build.includes('action-gh-release'));
 assert.ok(!build.includes('contents: write'));
 const release=workflow.slice(workflow.indexOf('\n  publish:\n'));
 assert.ok(release.includes('needs: build')&&release.includes('cancel-in-progress: false'));
 assert.ok(release.includes('gh release download agent-latest'));
 assert.ok(release.includes('node scripts/verify-release-policy.mjs --compare'));
 assert.equal(workflow.match(/uses: softprops\/action-gh-release@v2/g)?.length,1);
 for(const event of ['pull_request','push','workflow_dispatch','schedule'])for(const ref of ['refs/heads/main','refs/heads/test','refs/pull/19/merge'])for(const input of [undefined,false,true,'true']){
  assert.equal(mayPublish(event,ref,input),event==='workflow_dispatch'&&ref==='refs/heads/main'&&input===true);
 }
 for(const [a,b] of [['0.1.78','0.1.77'],['0.1.100','0.1.99'],['1.0.0','0.99.99']])assertMonotone(a,b);
 for(const [a,b] of [['0.1.77','0.1.77'],['0.1.76','0.1.77'],['0.1','0.1.0'],['dev','0.1.77'],['0.1.78','bad']])assert.throws(()=>assertMonotone(a,b));
 console.log('RELEASE_POLICY_OK: only explicit main dispatch, private build, monotone versions');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.argv[2]==='--compare'){
  const current=JSON.parse(readFileSync(process.argv[3],'utf8')).version;
  const previous=JSON.parse(readFileSync(process.argv[4],'utf8')).version;
  assertMonotone(current,previous);console.log('VERSION_MONOTONE_OK');
 }else checkWorkflow();
}
