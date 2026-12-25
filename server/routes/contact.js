import crypto from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from '../errors.js';
import { contactMessageSchema, validate } from '../validation.js';
import { routeDatabase } from '../services/apiHelpers.js';
import { sendContactEmail } from '../services/contactMailer.js';
import {
  createOtp,
  hashOtp,
  normalizeEthiopianPhone,
  sendEmailOtp,
  sendPhoneOtp,
} from '../services/contactVerification.js';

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
    message: { error: 'Too many contact submissions. Try again later.', message: 'Too many contact submissions. Try again later.' },
  });
  const otpLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });

  async function verifyCaptcha(token) {
    const secret = process.env.RECAPTCHA_SECRET_KEY?.trim();
    if (process.env.NODE_ENV === 'test' || !process.env.NODE_ENV) return;
    if (!secret) throw new HttpError(503, 'CAPTCHA is not configured.');
    if (!token) throw new HttpError(400, 'Complete CAPTCHA verification.');
    const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }),
    });
    const result = await response.json();
    if (!result.success) throw new HttpError(400, 'CAPTCHA verification failed.');
  }

  async function issueCode(channel, destination) {
    const code = createOtp();
    await getDatabase().query(
      `UPDATE contact_verification_codes SET consumed_at = COALESCE(consumed_at, now())
       WHERE channel = $1 AND destination = $2 AND consumed_at IS NULL`,
      [channel, destination],
    );
    await getDatabase().query(
      `INSERT INTO contact_verification_codes
       (channel, destination, code_hash, expires_at)
       VALUES ($1, $2, $3, now() + interval '10 minutes')`,
      [channel, destination, hashOtp(code)],
    );
    return code;
  }

  router.post('/contact/verify/phone/request', otpLimiter, async (request, response) => {
    const phone = normalizeEthiopianPhone(request.body?.mobilePhone);
    if (!phone) throw new HttpError(400, 'Enter a valid Ethiopian mobile number.', { fieldErrors: { mobilePhone: 'Use 09XXXXXXXX or +2519XXXXXXXX.' } });
    const code = await issueCode('phone', phone);
    try {
      await sendPhoneOtp(phone, code);
    } catch (error) {
      throw new HttpError(503, error.message || 'SMS OTP service is unavailable.');
    }
    response.json({ message: 'Verification code sent to your phone.' });
  });

  router.post('/contact/verify/email/request', otpLimiter, async (request, response) => {
    const email = String(request.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new HttpError(400, 'Enter a valid email address.', { fieldErrors: { email: 'Enter a valid email address.' } });
    }
    const code = await issueCode('email', email);
    try {
      await sendEmailOtp(email, code);
    } catch (error) {
      throw new HttpError(503, error.message || 'Email OTP service is unavailable.');
    }
    response.json({ message: 'Verification code sent to your email.' });
  });

  router.post('/contact/verify/:channel', otpLimiter, async (request, response) => {
    const channel = request.params.channel;
    if (!['phone', 'email'].includes(channel)) throw new HttpError(404, 'Verification channel not found.');
    const code = String(request.body?.code || '').trim();
    const destination = channel === 'phone'
      ? normalizeEthiopianPhone(request.body?.mobilePhone)
      : String(request.body?.email || '').trim().toLowerCase();
    if (!/^\d{6}$/.test(code) || !destination) throw new HttpError(400, 'Enter the 6-digit verification code.');
    const result = await getDatabase().query(
      `SELECT id, code_hash, attempts, expires_at, consumed_at
       FROM contact_verification_codes
       WHERE channel = $1 AND destination = $2
       ORDER BY created_at DESC LIMIT 1`,
      [channel, destination],
    );
    const record = result.rows[0];
    if (!record || record.consumed_at || record.expires_at <= new Date() || record.attempts >= 5) {
      throw new HttpError(400, 'Verification code is invalid or expired.');
    }
    if (record.code_hash !== hashOtp(code)) {
      await getDatabase().query('UPDATE contact_verification_codes SET attempts = attempts + 1 WHERE id = $1', [record.id]);
      throw new HttpError(400, 'Verification code is incorrect.');
    }
    const verificationToken = crypto.randomBytes(32).toString('hex');
    await getDatabase().query(
      'UPDATE contact_verification_codes SET consumed_at = now(), verified_token_hash = $1 WHERE id = $2',
      [hashOtp(verificationToken), record.id],
    );
    response.json({ verificationToken, message: 'Verification successful.' });
  });

  router.post('/contact/messages', contactLimiter, async (request, response) => {
    await verifyCaptcha(request.body?.captchaToken);
    const input = validate(contactMessageSchema, request.body);
    if (input.website) throw new HttpError(400, 'We could not process this submission.');
    if (process.env.NODE_ENV && process.env.NODE_ENV !== 'test') {
      for (const [channel, tokenField] of [['phone', 'phoneVerificationToken'], ['email', 'emailVerificationToken']]) {
        const token = request.body[tokenField];
        const destination = channel === 'phone' ? normalizeEthiopianPhone(input.mobilePhone) : input.email.toLowerCase();
        if (!token) throw new HttpError(400, `Verify your ${channel} before submitting.`);
        const verified = await getDatabase().query(
          `SELECT 1 FROM contact_verification_codes
           WHERE channel = $1 AND destination = $2 AND verified_token_hash = $3
             AND consumed_at IS NOT NULL`,
          [channel, destination, hashOtp(token)],
        );
        if (!verified.rowCount) throw new HttpError(400, `Verify your ${channel} before submitting.`);
      }
    }

    const result = await getDatabase().query(
      `INSERT INTO contact_messages
       (full_name, mobile_phone, email, message, phone_verified, email_verified,
        verification_status, message_status)
       VALUES ($1, $2, $3, $4, true, true, 'verified', 'New')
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
      message: emailSent ? 'Your message was sent successfully.' : 'Your message was saved, but email delivery could not be completed.',
    });
  });
  return router;
}

export default createContactRouter();
