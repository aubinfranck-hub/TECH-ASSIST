import { describe,it,expect } from 'vitest';
import { demoReducer, demoDetails, INITIAL_DEMO, type DemoMode } from '../src/components/ModeDemo.js';
describe('pure offline assistance simulations',()=>{
  for(const mode of ['automated','personalized'] as DemoMode[]){
    it(mode+' requires a simulated choice, preserves the refusal, and never skips consent stage',()=>{
      let s=INITIAL_DEMO;
      expect(demoReducer(s,'accept')).toEqual(s);
      s=demoReducer(s,'next');s=demoReducer(s,'next');
      expect(s.step).toBe(2);
      expect(demoReducer(s,'next')).toEqual(s);
      s=demoReducer(s,'refuse');expect(s.decision).toBe('refused');
      expect(demoDetails(mode,s).tag).toBe('Refus respecté');
      s=demoReducer(s,'next');expect(s.step).toBe(4);
      expect(demoReducer(s,'next')).toEqual(s);
      s=demoReducer(s,'back');expect(s.decision).toBe('refused');
      s=demoReducer(s,'back');expect(s.decision).toBeNull();expect(s.step).toBe(2);
      s=demoReducer(s,'accept');expect(s.decision).toBe('accepted');
      expect(demoDetails(mode,s).tag).toMatch(/simul|fictif/);
      expect(demoReducer(s,'reset')).toEqual(INITIAL_DEMO);
    });
  }
});