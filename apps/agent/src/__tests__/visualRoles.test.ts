import {describe,it,expect} from 'vitest';
import {visualBridgeRequired} from '../visualMicrophone.js';
describe('rôles de l’assistant écran',()=>{
 it('Excel local ne crée jamais le pont IA, même en présence d’un compte ancien',()=>{
  expect(visualBridgeRequired(false,false,false,'Affiche uniquement les sérums',false)).toBe(false);
  expect(visualBridgeRequired(false,false,false,'Affiche uniquement les sérums',true)).toBe(true);
  expect(visualBridgeRequired(false,false,true,undefined,false)).toBe(false);
 });
});
