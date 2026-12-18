import 'dotenv/config';
import app from './app.js';
import { pool } from './db.js';

const port = Number(process.env.PORT || 5000);
const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');

async function startServer() {
  try {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('PORT must be a valid TCP port.');
    }
    if (!pool) throw new Error('DATABASE_URL must be configured before starting the API.');
    if (!process.env.SESSION_SECRET || Buffer.byteLength(process.env.SESSION_SECRET) < 32) {
      throw new Error('SESSION_SECRET must contain at least 32 bytes.');
    }
    if (process.env.NODE_ENV === 'production' && !process.env.CORS_ORIGINS) {
      throw new Error('CORS_ORIGINS must list the production frontend origin.');
    }

    await pool.query('SELECT 1');
    const server = await new Promise((resolve, reject) => {
      const listeningServer = app.listen(port, host);
      listeningServer.once('error', reject);
      listeningServer.once('listening', () => resolve(listeningServer));
    });
    console.log(`Student Registration API listening on ${host}:${port}.`);
    return server;
  } catch (error) {
    console.error('Student Registration API failed to start.', error);
    if (pool) await pool.end().catch((closeError) => {
      console.error('Failed to close the database pool after startup failure.', closeError);
    });
    process.exitCode = 1;
    return null;
  }
}

const server = await startServer();

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down.`);
  if (!server) return;
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
