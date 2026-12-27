import assert from 'node:assert/strict';
import express from 'express';
import test from 'node:test';
import request from 'supertest';
import { createContactMailer } from '../server/services/contactMailer.js';
import { errorHandler } from '../server/errors.js';
import { createContactRouter } from '../server/routes/contact.js';

const validMessage = {
  fullName: 'Test Sender',
  mobilePhone: '0912345678',
  email: 'sender@example.test',
  message: 'Please contact me about the registration system.',
  website: '',
};

function createTestApp(options) {
  const app = express();
  app.use(express.json());
  app.use('/api', createContactRouter(options));
  app.use(errorHandler);
  return app;
}

function createDatabase() {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      return {
        rows: [{ id: 'contact-1', submittedAt: '2026-12-16T18:00:00.000Z' }],
      };
    },
  };
}

test('valid contact submissions are saved and emailed with the sender as Reply-To', async () => {
  const database = createDatabase();
  const delivered = [];
  const app = createTestApp({
    getDatabase: () => database,
    sendEmail: async (message) => delivered.push(message),
  });

  const response = await request(app)
    .post('/api/contact/messages')
    .send(validMessage)
    .expect(201);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(database.calls.length, 1);
  assert.match(database.calls[0].sql, /INSERT INTO contact_messages/);
  assert.deepEqual(database.calls[0].values, [
    validMessage.fullName,
    validMessage.mobilePhone,
    validMessage.email,
    validMessage.message,
  ]);
  assert.deepEqual(delivered, [{
    fullName: validMessage.fullName,
    mobilePhone: validMessage.mobilePhone,
    email: validMessage.email,
    message: validMessage.message,
    website: '',
  }]);
  assert.equal(response.body.item.id, 'contact-1');
  assert.equal(response.body.emailSent, false);
  assert.equal(response.body.emailDelivery, 'queued');
  assert.equal(response.body.message, 'Your message was saved. Email delivery is being attempted in the background.');
});

test('invalid email returns a field error without saving or emailing', async () => {
  const database = createDatabase();
  let emailAttempts = 0;
  const app = createTestApp({
    getDatabase: () => database,
    sendEmail: async () => { emailAttempts += 1; },
  });

  const response = await request(app)
    .post('/api/contact/messages')
    .send({ ...validMessage, email: 'not-an-email' })
    .expect(400);

  assert.equal(response.body.details.fieldErrors.email[0], 'Enter a valid email address.');
  assert.equal(database.calls.length, 0);
  assert.equal(emailAttempts, 0);
});

test('empty fields return field errors without saving or emailing', async () => {
  const database = createDatabase();
  let emailAttempts = 0;
  const app = createTestApp({
    getDatabase: () => database,
    sendEmail: async () => { emailAttempts += 1; },
  });

  const response = await request(app)
    .post('/api/contact/messages')
    .send({ fullName: ' ', email: '', message: '  ' })
    .expect(400);

  assert.equal(response.body.details.fieldErrors.fullName[0], 'Enter your name using letters only.');
  assert.equal(response.body.details.fieldErrors.mobilePhone[0], 'Enter 10 digits starting with 09 or 07.');
  assert.equal(response.body.details.fieldErrors.email[0], 'Enter your email address.');
  assert.equal(response.body.details.fieldErrors.message[0], 'Enter a message.');
  assert.equal(database.calls.length, 0);
  assert.equal(emailAttempts, 0);
});

test('invalid names and mobile phones are rejected before saving or emailing', async () => {
  const database = createDatabase();
  let emailAttempts = 0;
  const app = createTestApp({
    getDatabase: () => database,
    sendEmail: async () => { emailAttempts += 1; },
  });

  const response = await request(app)
    .post('/api/contact/messages')
    .send({ ...validMessage, fullName: 'Sender2', mobilePhone: '0812345678' })
    .expect(400);

  assert.equal(response.body.details.fieldErrors.fullName[0], 'Enter your name using letters only.');
  assert.equal(response.body.details.fieldErrors.mobilePhone[0], 'Enter 10 digits starting with 09 or 07.');
  assert.equal(database.calls.length, 0);
  assert.equal(emailAttempts, 0);
});

test('a filled honeypot remains blocked', async () => {
  const database = createDatabase();
  let emailAttempts = 0;
  const app = createTestApp({
    getDatabase: () => database,
    sendEmail: async () => { emailAttempts += 1; },
  });

  const response = await request(app)
    .post('/api/contact/messages')
    .send({ ...validMessage, website: 'autofilled.example' })
    .expect(400);

  assert.equal(response.body.message, 'We could not process this submission.');
  assert.equal(database.calls.length, 0);
  assert.equal(emailAttempts, 0);
});

test('SMTP failure leaves the saved message intact and reports the delivery failure', async () => {
  const database = createDatabase();
  const loggedErrors = [];
  const app = createTestApp({
    getDatabase: () => database,
    sendEmail: async () => { throw new Error('SMTP connection refused'); },
    logEmailError: (...args) => loggedErrors.push(args),
  });

  const response = await request(app)
    .post('/api/contact/messages')
    .send(validMessage)
    .expect(201);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(database.calls.length, 1);
  assert.equal(response.body.item.id, 'contact-1');
  assert.equal(response.body.emailSent, false);
  assert.equal(response.body.message, 'Your message was saved. Email delivery is being attempted in the background.');
  assert.equal(loggedErrors[0][0].message, 'SMTP connection refused');
  assert.equal(loggedErrors[0][1], 'contact-1');
});

test('SMTP delivery uses configured credentials, fixed recipient, and sender Reply-To', async () => {
  let transportOptions;
  let sentMessage;
  const sendContactEmail = createContactMailer({
    env: {
      SMTP_HOST: 'smtp.example.test',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer-user',
      SMTP_PASSWORD: 'mailer-password',
      SMTP_FROM: 'Campus Contact <noreply@example.test>',
    },
    createTransport(options) {
      transportOptions = options;
      return {
        async sendMail(message) {
          sentMessage = message;
        },
      };
    },
  });

  await sendContactEmail({
    fullName: validMessage.fullName,
    mobilePhone: validMessage.mobilePhone,
    email: validMessage.email,
    message: validMessage.message,
  });

  assert.equal(transportOptions.host, 'smtp.example.test');
  assert.equal(transportOptions.port, 587);
  assert.equal(transportOptions.secure, false);
  assert.equal(transportOptions.auth.user, 'mailer-user');
  assert.equal(transportOptions.auth.pass, 'mailer-password');
  assert.equal(sentMessage.to, 'bekelea906@gmail.com');
  assert.equal(sentMessage.replyTo, validMessage.email);
  assert.match(sentMessage.text, /Test Sender/);
  assert.match(sentMessage.text, /Mobile phone: 0912345678/);
});
