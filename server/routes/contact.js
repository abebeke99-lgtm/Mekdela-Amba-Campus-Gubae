import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from '../errors.js';
import { requireRole } from '../sessions.js';
import {
  contactMessageSchema,
  contactMessagesQuerySchema,
  validate,
} from '../validation.js';
import { routeDatabase } from '../services/apiHelpers.js';

const router = Router();
const requireAdmin = requireRole('admin');
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many contact submissions. Try again later.',
    message: 'Too many contact submissions. Try again later.',
  },
});

router.post('/contact/messages', contactLimiter, async (request, response) => {
  const input = validate(contactMessageSchema, request.body);
  if (input.website) throw new HttpError(400, 'We could not process this submission.');

  const result = await routeDatabase().query(
    `INSERT INTO contact_messages (full_name, email, subject, message)
     VALUES ($1, $2, $3, $4)
     RETURNING id, submitted_at AS "submittedAt"`,
    [input.fullName, input.email, input.subject, input.message],
  );
  response.status(201).json({
    item: result.rows[0],
    message: 'Your message was recorded for administrator review. It has not been emailed.',
  });
});

router.get('/admin/contact-messages', requireAdmin, async (request, response) => {
  const { page, pageSize } = validate(contactMessagesQuerySchema, request.query);
  const offset = (page - 1) * pageSize;
  const database = routeDatabase();
  const [count, messages] = await Promise.all([
    database.query('SELECT count(*)::int AS total FROM contact_messages'),
    database.query(
      `SELECT id, full_name AS "fullName", email, subject, message,
              submitted_at AS "submittedAt"
       FROM contact_messages
       ORDER BY submitted_at DESC, id DESC
       LIMIT $1 OFFSET $2`,
      [pageSize, offset],
    ),
  ]);
  response.json({ items: messages.rows, total: count.rows[0].total, page, pageSize });
});

export default router;
