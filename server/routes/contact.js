import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from '../errors.js';
import {
  contactMessageSchema,
  validate,
} from '../validation.js';
import { routeDatabase } from '../services/apiHelpers.js';
import { sendContactEmail } from '../services/contactMailer.js';

export function createContactRouter({
  getDatabase = routeDatabase,
  sendEmail = sendContactEmail,
  logEmailError = (error, messageId) => console.error('Contact email delivery failed after the message was saved.', {
    contactMessageId: messageId,
    error: error?.message || String(error),
  }),
} = {}) {
  const router = Router();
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

    const result = await getDatabase().query(
      `INSERT INTO contact_messages (full_name, mobile_phone, email, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, submitted_at AS "submittedAt"`,
      [input.fullName, input.mobilePhone, input.email, input.message],
    );
    const item = result.rows[0];
    if (!item) throw new Error('Contact message insert did not return a saved record.');

    let emailSent = false;
    try {
      await sendEmail(input);
      emailSent = true;
    } catch (error) {
      logEmailError(error, item.id);
    }

    response.status(201).json({
      item,
      emailSent,
      message: emailSent
        ? 'Your message was sent successfully.'
        : 'Your message was saved, but email delivery could not be completed.',
    });
  });

  return router;
}

export default createContactRouter();
