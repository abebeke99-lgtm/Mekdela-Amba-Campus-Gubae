import { Router } from 'express';
import { requirePool } from '../db.js';
import { readSystemStatus } from '../services/systemStatus.js';

const router = Router();

export async function healthCheck(_request, response) {
  try {
    await requirePool().query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch {
    response.status(503).json({ status: 'unavailable', database: 'unavailable' });
  }
}

router.get('/system/status', async (_request, response) => {
  const status = await readSystemStatus(requirePool());
  response.json({ status, backend: 'ok', database: 'connected' });
});

router.get('/health', healthCheck);

export default router;
