import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ENV } from '../config/env.js';
import { createEmailService, isEmailConfigured, resetGraphTokenCache } from '../services/email.service.js';

const ORIGINAL_ENV_KEYS = [
  'EMAIL_PROVIDER',
  'EMAIL_DRY_RUN',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
  'EMAIL_FROM_ADDRESS',
  'EMAIL_FROM_NAME',
  'MAIL_FAKE_TO_ADDRESS',
  'EMAIL_SANDBOX_ALLOWLIST',
  'AZURE_TENANT_ID',
  'AZURE_CLIENT_ID',
  'AZURE_CLIENT_SECRET'
] as const;

const savedEnv = Object.fromEntries(ORIGINAL_ENV_KEYS.map(key => [key, process.env[key]]));

afterEach(() => {
  for (const key of ORIGINAL_ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  resetGraphTokenCache();
});

test('sendEmail dry-run logs message, respects locale default, and does not invoke transport', async () => {
  process.env.EMAIL_DRY_RUN = 'true';
  let transportCalled = false;
  const logs: string[] = [];
  const service = createEmailService({
    createTransport: (() => {
      transportCalled = true;
      throw new Error('should not be called');
    }) as any,
    log: message => logs.push(message)
  });

  const result = await service.sendEmail({
    to: 'user@example.test',
    subject: 'Welcome',
    text: 'Hello',
    locale: undefined,
    traceId: 'trace-dry-run'
  });

  assert.equal(transportCalled, false);
  assert.deepEqual(result, {
    ok: true,
    provider: 'smtp',
    dryRun: true,
    redirected: false,
    locale: 'en',
    traceId: 'trace-dry-run'
  });
  assert.equal(logs.length, 1);
  assert.match(logs[0], /\[email:dry-run\]/);
});

test('sendEmail delivers over SMTP with formatted sender, headers, and sandbox redirect', async () => {
  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.EMAIL_DRY_RUN = 'false';
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '465';
  process.env.SMTP_SECURE = 'true';
  process.env.SMTP_USER = 'mailer@example.test';
  process.env.SMTP_PASS = 'secret';
  process.env.EMAIL_FROM_ADDRESS = 'no-reply@example.test';
  process.env.EMAIL_FROM_NAME = 'Work Visa Connect';
  process.env.MAIL_FAKE_TO_ADDRESS = 'sandbox@example.test';
  delete process.env.EMAIL_SANDBOX_ALLOWLIST;

  let capturedOptions: any;
  let capturedMessage: any;
  const service = createEmailService({
    createTransport: ((options: any) => {
      capturedOptions = options;
      return {
        sendMail: async (message: any) => {
          capturedMessage = message;
          return { messageId: '1' };
        }
      };
    }) as any,
    log: () => {}
  });

  const result = await service.sendEmail({
    to: 'applicant@example.test',
    bcc: 'admin@example.test',
    subject: 'Case update',
    text: 'Updated',
    html: '<p>Updated</p>',
    locale: 'es-MX',
    traceId: 'trace-smtp'
  });

  assert.equal(result.ok, true);
  assert.equal(result.provider, 'smtp');
  assert.equal(result.redirected, true);
  assert.equal(result.locale, 'es');
  assert.equal(capturedOptions.host, 'smtp.example.test');
  assert.equal(capturedOptions.port, 465);
  assert.equal(capturedOptions.secure, true);
  assert.equal(capturedMessage.from, '"Work Visa Connect" <no-reply@example.test>');
  assert.equal(capturedMessage.to, 'sandbox@example.test');
  assert.equal(capturedMessage.bcc, undefined);
  assert.equal(capturedMessage.subject, '[SANDBOX → applicant@example.test] Case update');
  assert.equal(capturedMessage.headers['X-Language'], 'es');
  assert.equal(capturedMessage.headers['X-Trace-Id'], 'trace-smtp');
});

test('sendEmail keeps a blind-copy recipient when delivery is not sandbox-routed', async () => {
  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.EMAIL_DRY_RUN = 'false';
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'mailer@example.test';
  process.env.SMTP_PASS = 'secret';
  process.env.EMAIL_FROM_ADDRESS = 'no-reply@example.test';
  delete process.env.MAIL_FAKE_TO_ADDRESS;

  let capturedMessage: any;
  const service = createEmailService({
    createTransport: (() => ({
      sendMail: async (message: any) => {
        capturedMessage = message;
        return { messageId: '1' };
      }
    })) as any,
    log: () => {}
  });

  const result = await service.sendEmail({
    to: 'applicant@example.test',
    bcc: 'admin@example.test',
    subject: 'Payment receipt',
    text: 'Payment confirmed'
  });

  assert.equal(result.redirected, false);
  assert.equal(capturedMessage.to, 'applicant@example.test');
  assert.equal(capturedMessage.bcc, 'admin@example.test');
});

test('sendEmail delivers over Microsoft Graph API and caches OAuth token', async () => {
  process.env.EMAIL_PROVIDER = 'graph';
  process.env.EMAIL_DRY_RUN = 'false';
  process.env.AZURE_TENANT_ID = 'tenant-id';
  process.env.AZURE_CLIENT_ID = 'client-id';
  process.env.AZURE_CLIENT_SECRET = 'client-secret';
  process.env.EMAIL_FROM_ADDRESS = 'alerts@example.test';
  delete process.env.MAIL_FAKE_TO_ADDRESS;

  let authCalls = 0;
  let sendCalls = 0;
  let lastGraphBody: any;
  const service = createEmailService({
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.includes('/oauth2/v2.0/token')) {
        authCalls += 1;
        return new Response(JSON.stringify({ access_token: 'graph-token', expires_in: 3600 }), { status: 200 });
      }
      sendCalls += 1;
      lastGraphBody = JSON.parse(String(init?.body));
      return new Response(null, { status: 202 });
    }) as typeof fetch,
    log: () => {}
  });

  const first = await service.sendEmail({
    to: 'applicant@example.test',
    bcc: 'admin@example.test',
    subject: 'Welcome',
    html: '<p>Welcome</p>',
    text: 'Welcome',
    locale: 'fr'
  });
  const second = await service.sendEmail({
    to: 'applicant@example.test',
    bcc: 'admin@example.test',
    subject: 'Update',
    text: 'Update',
    locale: 'pt-BR'
  });

  assert.equal(first.provider, 'graph');
  assert.equal(second.provider, 'graph');
  assert.equal(authCalls, 1);
  assert.equal(sendCalls, 2);
  assert.equal(lastGraphBody.message.toRecipients[0].emailAddress.address, 'applicant@example.test');
  assert.equal(lastGraphBody.message.bccRecipients[0].emailAddress.address, 'admin@example.test');
  assert.equal(
    lastGraphBody.message.internetMessageHeaders.find((h: { name: string }) => h.name === 'X-Language').value,
    'pt'
  );
});

test('sendEmail throws configuration error when unconfigured and allowUnconfiguredLogInDev is false', async () => {
  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.EMAIL_DRY_RUN = 'false';
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_FROM;
  delete process.env.EMAIL_FROM_ADDRESS;
  delete process.env.SMTP_USER;

  const service = createEmailService({
    getEnv: () => ({
      ...ENV,
      nodeEnv: 'development',
      emailProvider: 'smtp',
      emailDryRun: false,
      smtpHost: '',
      smtpFrom: '',
      emailFromAddress: '',
      smtpUser: ''
    }),
    log: () => {}
  });

  assert.equal(isEmailConfigured({
    ...ENV,
    emailProvider: 'smtp',
    smtpHost: '',
    emailFromAddress: '',
    smtpUser: ''
  }), false);

  await assert.rejects(
    service.sendEmail({
      to: 'applicant@example.test',
      subject: 'Receipt',
      text: 'Receipt',
      allowUnconfiguredLogInDev: false
    }),
    /SMTP_HOST/
  );
});

test('sendEmail logs instead of throwing when unconfigured in development by default', async () => {
  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.EMAIL_DRY_RUN = 'false';
  delete process.env.SMTP_HOST;
  delete process.env.EMAIL_FROM_ADDRESS;
  delete process.env.SMTP_FROM;
  delete process.env.SMTP_USER;

  const logs: string[] = [];
  const service = createEmailService({
    getEnv: () => ({
      ...ENV,
      nodeEnv: 'development',
      emailProvider: 'smtp',
      emailDryRun: false,
      smtpHost: '',
      smtpFrom: '',
      emailFromAddress: '',
      smtpUser: ''
    }),
    log: message => logs.push(message)
  });

  const result = await service.sendEmail({
    to: 'applicant@example.test',
    subject: 'Welcome',
    text: 'Welcome',
    locale: 'es'
  });

  assert.equal(result.ok, true);
  assert.equal(result.dryRun, true);
  assert.equal(result.provider, 'log');
  assert.match(logs[0], /\[email:log\]/);
});
