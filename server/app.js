import express from 'express';
import cors from 'cors';
import compression from 'compression';
import helmet from 'helmet';
import { pool } from './db.js';
import { errorHandler, HttpError } from './errors.js';
import { sessionMiddleware } from './sessions.js';
import { uploadDirectory } from './services/imageStorage.js';
import systemRoutes, { healthCheck } from './routes/system.js';
import authRoutes from './routes/auth.js';
import referenceRoutes from './routes/reference.js';
import contactRoutes from './routes/contact.js';
import adminRoutes from './routes/admin.js';
import studentRoutes from './routes/student.js';
import { systemAvailabilityMiddleware } from './systemAvailability.js';

const app = express();
const defaultOrigins = process.env.NODE_ENV === 'production'
  ? ['https://mekdela-amba-gubae.vercel.app']
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .concat(defaultOrigins),
);

function isAllowedOrigin(origin) {
  if (!origin || allowedOrigins.has(origin)) return true;
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (isAllowedOrigin(origin)) return callback(null, true);
    return callback(new HttpError(403, 'This origin is not allowed.'));
  },
  credentials: true,
}));
app.use(compression());
app.use('/uploads', express.static(uploadDirectory, {
  fallthrough: true,
  immutable: true,
  maxAge: '1y',
  setHeaders(response) {
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  },
}));
app.use(express.json({ limit: '32kb', strict: true }));

app.use('/api', systemRoutes);
app.get('/health', healthCheck);

app.use('/api', function enforceBrowserOrigin(request, _response, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return next();
  const origin = request.get('origin');
  if (origin && !isAllowedOrigin(origin)) {
    return next(new HttpError(403, 'The request origin is not allowed.'));
  }
  return next();
});
app.use('/api', sessionMiddleware(pool));
app.use('/api', systemAvailabilityMiddleware(pool));

app.use('/api', authRoutes);
app.use('/api', referenceRoutes);
app.use('/api', contactRoutes);
app.use('/api', adminRoutes);
app.use('/api', studentRoutes);

app.use('/api', (_request, _response, next) => {
  next(new HttpError(404, 'The requested API endpoint was not found.'));
});

app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  if (error?.type === 'entity.parse.failed') {
    return response.status(400).json({ error: 'The request body must be valid JSON.', message: 'The request body must be valid JSON.' });
  }
  if (error?.code === '22P02') {
    return response.status(400).json({ error: 'A submitted identifier is invalid.', message: 'A submitted identifier is invalid.' });
  }
  return errorHandler(error, request, response, next);
});

export default app;
