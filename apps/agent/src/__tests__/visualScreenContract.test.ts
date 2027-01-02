import { describe, expect, it } from 'vitest';
import { prepareVisualScreenRequest } from '../visualScreenContract.js';
const input = { sessionId:'d03a8f2c-4871-41d8-a94a-39f61356315d', requestId:'8eb0f89d-cbd5-41b3-a551-c4413218f398',
  question:'Où se trouve le réglage du micro ?', image:Buffer.from([255,216,255,224,255,217]).toString('base64'),
  mimeType:'image/jpeg', consent:true, reviewed:true };
describe('future screen adapter contract, no network', () => {
  it('requires explicit review and consent separately', () => {
    expect(prepareVisualScreenRequest({...input,consent:false})).toBeNull();
    expect(prepareVisualScreenRequest({...input,reviewed:false})).toBeNull();
  });
  it('rejects invalid sessions, IDs, oversized and non-JPEG data', () => {
    expect(prepareVisualScreenRequest({...input,sessionId:'abc'})).toBeNull();
    expect(prepareVisualScreenRequest({...input,requestId:'abc'})).toBeNull();
    expect(prepareVisualScreenRequest({...input,image:'AAAAAAAA'})).toBeNull();
    expect(prepareVisualScreenRequest({...input,image:'A'.repeat(400004)})).toBeNull();
    expect(prepareVisualScreenRequest({...input,question:'x'.repeat(201)})).toBeNull();
  });
  it('prepares only the allowed pilot envelope, never action or credentials', () => {
    const r=prepareVisualScreenRequest({...input,command:'powershell',key:'secret'});
    expect(r?.sessionId).toBe(input.sessionId);
    expect(Object.keys(r!.body).sort()).toEqual(['consent','image','mimeType','question','requestId']);
    expect(r?.body.consent).toBe(true);
  });
});
