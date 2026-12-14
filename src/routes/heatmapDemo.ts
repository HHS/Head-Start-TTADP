import express from 'express';
import userAdminAccessMiddleware from '../middleware/userAdminAccessMiddleware';
import { createHeatmap } from '../services/heatmapDemo';

const router = express.Router();
const heatmap = createHeatmap();
const origin = 'http://localhost:3000';

type SessionRequest = express.Request & { session?: { userId?: number } };

router.use((req: SessionRequest, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.HEATMAP_DEMO !== 'true' ||
    process.env.TTA_SMART_HUB_URI !== origin ||
    process.env.BYPASS_AUTH === 'true' ||
    process.env.VCAP_APPLICATION
  ) {
    return res.sendStatus(404);
  }
  if (!req.session?.userId) return res.sendStatus(401);
  if (
    req.get('Sec-Fetch-Site') !== 'same-origin' ||
    (req.method === 'POST' && req.get('Origin') !== origin)
  ) {
    return res.sendStatus(403);
  }
  if (req.originalUrl.includes('?')) return res.sendStatus(400);
  return next();
});

router.post('/', (req, res) => {
  if (!req.is('application/json') || !heatmap.add(req.body)) return res.sendStatus(400);
  return res.sendStatus(204);
});

router.get('/', userAdminAccessMiddleware, (_req, res) => res.json(heatmap.results()));

export default router;
