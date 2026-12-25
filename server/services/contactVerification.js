import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

export function normalizeEthiopianPhone(value) {
  const digits = String(value || '').trim().replace(/[^\d+]/g, '');
  if (/^09\d{8}$/.test(digits)) return `+251${digits.slice(1)}`;
  if (/^\+2519\d{8}$/.test(digits)) return digits;
  return null;
}

export function createOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

export async function sendPhoneOtp(phone, code, env = process.env, fetchImpl = globalThis.fetch) {
  const username = env.AFRICAS_TALKING_USERNAME?.trim();
  const apiKey = env.AFRICAS_TALKING_API_KEY?.trim();
  if (!username || !apiKey) throw new Error('Africa\'s Talking SMS credentials are not configured.');
  const response = await fetchImpl('https://api.africastalking.com/version1/messaging', {
    method: 'POST',
    headers: {
      apikey: apiKey,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      username,
      to: phone,
      message: `Mekdela Amba Campus Gubae verification code: ${code}`,
      ...(env.AFRICAS_TALKING_SENDER_ID ? { from: env.AFRICAS_TALKING_SENDER_ID } : {}),
    }),
  });
  if (!response.ok) throw new Error(`SMS provider rejected the OTP request (${response.status}).`);
}

export async function sendEmailOtp(email, code, env = process.env) {
  const host = env.SMTP_HOST?.trim();
  const port = Number(env.SMTP_PORT);
  const username = env.SMTP_USER?.trim();
  const password = env.SMTP_PASSWORD;
  const from = env.SMTP_FROM?.trim();
  if (!host || !Number.isInteger(port) || !username || !password || !from) {
    throw new Error('SMTP configuration is incomplete.');
  }
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: String(env.SMTP_SECURE || 'false').toLowerCase() === 'true',
  auth: { user: username, pass: password },
  });
  await transporter.sendMail({
    from,
    to: email,
    subject: 'Mekdela Amba Campus Gubae email verification',
    text: `Your verification code is ${code}. It expires in 10 minutes.`,
  });
}
