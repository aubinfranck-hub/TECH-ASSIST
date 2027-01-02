import { describe,it,expect } from 'vitest';
import { pickLocalFrenchVoice, appendDictation } from '../src/components/MobileAudio.js';
describe('free local speech and draft handling',()=>{
  it('rejects remote French and local non-French voices',()=>{
    expect(pickLocalFrenchVoice([{lang:'fr-FR',localService:false,default:true},{lang:'en-US',localService:true,default:true}])).toBeUndefined();
  });
  it('chooses a French local voice rather than a remote default',()=>{
    const local={lang:'fr-CI',localService:true,default:false};
    expect(pickLocalFrenchVoice([{lang:'fr-FR',localService:false,default:true},local])).toBe(local);
  });
  it('appends transcription to existing draft without exceeding the bound',()=>{
    expect(appendDictation('Mon problème :',' Outlook ne répond pas ')).toBe('Mon problème : Outlook ne répond pas');
    expect(appendDictation('x'.repeat(1999),'abc')).toHaveLength(2000);
  });
});