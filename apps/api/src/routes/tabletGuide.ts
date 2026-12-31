import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { askQwenTabletGuide, qwenGuideConfig } from '../services/tabletQwen.js';
import { validateTabletGuide, TABLET_GUIDE_PROMPT } from '../services/tabletGuide.js';

export function createTabletGuideRouter(ask = askQwenTabletGuide) {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15*60_000, limit:5, standardHeaders:true, legacyHeaders:false,
    skip:()=>process.env.NODE_ENV==='test' });
  router.post('/', requireAuth('admin'), limiter, async (req,res)=>{
    res.set('Cache-Control','no-store');
    const body = validateTabletGuide(req.body);
    if (!body) return res.status(400).json({error:'Capture JPEG et consentement explicite requis.'});
    try {
      if (!qwenGuideConfig()) return res.status(503).json({error:'Qwen non configuré.'});
      const reply = await ask(body, TABLET_GUIDE_PROMPT);
      return res.json({reply});
    } catch {
      return res.status(503).json({error:'Analyse IA indisponible. Aucun contrôle effectué.'});
    }
  });
  return router;
}
