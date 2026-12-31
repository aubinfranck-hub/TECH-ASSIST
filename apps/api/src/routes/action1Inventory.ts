import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { createAction1Inventory, InventoryError } from '../services/action1Inventory.js';

export function createAction1Router(service = createAction1Inventory()) {
  const router = Router();
  router.use(requireAuth('admin'));
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/organizations', (_req, res) => {
    try { res.json({ organizations: service.list() }); }
    catch (e) {
      if (e instanceof InventoryError) return res.status(e.status).json({ error: e.message });
      return res.status(500).json({ error: 'Parc indisponible.' });
    }
  });
  router.get('/organizations/:id/pcs', async (req, res) => {
    try { res.json(await service.inventory(req.params.id)); }
    catch (e) {
      if (e instanceof InventoryError) return res.status(e.status).json({ error: e.message });
      return res.status(500).json({ error: 'Parc indisponible.' });
    }
  });
  return router;
}
