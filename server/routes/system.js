import { Router } from 'express';
import { requirePool } from '../db.js';
import { readSystemStatus } from '../services/systemStatus.js';

const router = Router();

export async function healthCheck(_request, response) {
  try {
    await requirePool().query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('API health check failed.', {
      code: error?.code || 'HEALTH_CHECK_FAILED',
      name: error?.name || 'Error',
      message: error?.message || 'Unknown health-check error.',
    });
    response.status(503).json({ status: 'unavailable', database: 'unavailable' });
  }
}

router.get('/system/status', async (_request, response) => {
  const systemStatus = await readSystemStatus(requirePool());
  response.json({ status: 'ok', database: 'connected', systemStatus, socialLinks: systemStatus.socialLinks });
});

router.get('/health', healthCheck);

export default router;
