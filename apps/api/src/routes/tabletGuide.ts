import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { askOfficeAssistant } from '../assistant/officeAssistant.js';
import { validateTabletGuide, TABLET_GUIDE_PROMPT } from '../services/tabletGuide.js';

export function createTabletGuideRouter(ask = askOfficeAssistant) {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15*60_000, limit:5, standardHeaders:true, legacyHeaders:false,
    skip:()=>process.env.NODE_ENV==='test' });
  router.post('/', requireAuth('admin'), limiter, async (req,res)=>{
    res.set('Cache-Control','no-store');
    const body = validateTabletGuide(req.body);
    if (!body) return res.status(400).json({error:'Capture JPEG et consentement explicite requis.'});
    if (!process.env.GEMINI_API_KEY?.trim()) return res.status(503).json({error:'Gemini non configuré.'});
    try {
      const result=await ask(body.question || 'Quelle prochaine étape de navigation sûre ?', [], {
        platform:'android', context:TABLET_GUIDE_PROMPT, image:{mime:'image/jpeg',data:body.image},
        env:{...process.env, CHAT_PROVIDERS:'gemini'},
      });
      if(!result.text.trim()) return res.status(503).json({error:'Aucune suggestion disponible.'});
      return res.json({reply:result.text});
    } catch {
      return res.status(503).json({error:'Analyse IA indisponible. Aucun contrôle effectué.'});
    }
  });
  return router;
}
