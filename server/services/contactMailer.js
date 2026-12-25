import nodemailer from 'nodemailer';

export function createContactMailer({ env = process.env, createTransport = nodemailer.createTransport } = {}) {
  return async function sendContactEmail({ fullName, mobilePhone, email, message }) {
    const host = env.SMTP_HOST?.trim();
    const port = Number(env.SMTP_PORT);
    const username = env.SMTP_USER?.trim();
    const password = env.SMTP_PASSWORD;
    const from = env.SMTP_FROM?.trim();
    const recipient = env.CONTACT_RECIPIENT?.trim() || 'bekelea906@gmail.com';
    const secureValue = (env.SMTP_SECURE || 'false').trim().toLowerCase();

    if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !username || !password || !from || !recipient) {
      throw new Error('SMTP configuration is incomplete.');
    }
    if (!['true', 'false'].includes(secureValue)) {
      throw new Error('SMTP_SECURE must be either true or false.');
    }

    const transporter = createTransport({
      host,
      port,
      secure: secureValue === 'true',
      auth: { user: username, pass: password },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });

    await transporter.sendMail({
      from,
      to: recipient,
      replyTo: email,
      subject: 'New message from the Mekdela Amba Campus Gubae website',
      text: `Name: ${fullName}\nMobile phone: ${mobilePhone}\nEmail: ${email}\n\n${message}`,
    });
  };
}

export const sendContactEmail = createContactMailer();
