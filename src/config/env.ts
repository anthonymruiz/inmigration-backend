import 'dotenv/config';

const EMAIL_ADDRESS_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const nodeEnv = process.env.NODE_ENV || 'development';
const configuredPaymentMode = process.env.PAYMENT_MODE || (nodeEnv === 'production' ? 'stripe' : 'mock');
const paymentExpiryDays = Number(process.env.APPLICATION_PAYMENT_EXPIRY_DAYS || 14);
const jwtSecret = process.env.JWT_SECRET || 'development-secret';
const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:4200').replace(/\/+$/, '');
const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripeEnvironment = (/^(?:sk|rk)_(test|live)_/.exec(stripeSecretKey)?.[1] || 'unknown') as
  'test' | 'live' | 'unknown';
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';
const emailProviderValue = (process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase();
const smtpHost = (process.env.SMTP_HOST || '').trim();
const smtpPort = Number(process.env.SMTP_PORT || 587);
const smtpSecureValue = (process.env.SMTP_SECURE || '').trim().toLowerCase();
const smtpSecure = smtpSecureValue === 'true' ? true : smtpSecureValue === 'false' ? false : smtpPort === 465;
const smtpUser = (process.env.SMTP_USER || '').trim();
const smtpPass = process.env.SMTP_PASS || '';
const emailFromAddress = (process.env.EMAIL_FROM_ADDRESS || process.env.SMTP_FROM || smtpUser).trim();
const emailFromName = (process.env.EMAIL_FROM_NAME || 'Work Visa Connect').trim() || 'Work Visa Connect';
const paymentAdminEmail = (process.env.PAYMENT_ADMIN_EMAIL || '').trim();
const smtpFrom = emailFromAddress;
const emailDryRunValue = (process.env.EMAIL_DRY_RUN || 'false').trim().toLowerCase();
const emailSandboxAllowlist = process.env.EMAIL_SANDBOX_ALLOWLIST || '';
const mailFakeToAddress = process.env.MAIL_FAKE_TO_ADDRESS || '';
const emailDispatchMaxAttempts = Number(process.env.EMAIL_DISPATCH_MAX_ATTEMPTS || 3);
const emailDispatchBackoffMs = Number(process.env.EMAIL_DISPATCH_BACKOFF_MS || 1000);
const azureTenantId = (process.env.AZURE_TENANT_ID || '').trim();
const azureClientId = (process.env.AZURE_CLIENT_ID || '').trim();
const azureClientSecret = process.env.AZURE_CLIENT_SECRET || '';
const otpEnabledValue = (process.env.OTP_ENABLED || 'false').toLowerCase();

export type EmailProvider = 'smtp' | 'graph' | 'log';

export interface ProductionSettingsInput {
  jwtSecret: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  emailProvider?: string;
  emailDryRun?: boolean;
  smtpHost: string;
  smtpFrom: string;
  paymentAdminEmail: string;
  mailFakeToAddress?: string;
  azureTenantId?: string;
  azureClientId?: string;
  azureClientSecret?: string;
  frontendUrl: string;
}

export function validateProductionSettings(settings: ProductionSettingsInput): void {
  if (settings.jwtSecret.length < 32 || ['development-secret', 'change-this-secret'].includes(settings.jwtSecret)) {
    throw new Error('Production requires a unique JWT_SECRET with at least 32 characters');
  }
  if (!settings.stripeSecretKey || !settings.stripeWebhookSecret) {
    throw new Error('Production requires STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET');
  }
  if (!EMAIL_ADDRESS_REGEX.test(settings.paymentAdminEmail.trim())) {
    throw new Error('Production requires a valid PAYMENT_ADMIN_EMAIL for payment notifications');
  }
  if (settings.mailFakeToAddress?.trim()) {
    throw new Error('Production cannot use MAIL_FAKE_TO_ADDRESS');
  }
  if (!/^(?:sk|rk)_live_/.test(settings.stripeSecretKey)) {
    throw new Error('Production requires a live Stripe secret key (sk_live_ or rk_live_)');
  }
  const provider = (settings.emailProvider || 'smtp').trim().toLowerCase();
  if (settings.emailDryRun) {
    throw new Error('EMAIL_DRY_RUN must be false in production');
  }
  if (provider === 'graph') {
    if (!settings.azureTenantId || !settings.azureClientId || !settings.azureClientSecret || !settings.smtpFrom) {
      throw new Error(
        'Production with EMAIL_PROVIDER=graph requires AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET and EMAIL_FROM_ADDRESS'
      );
    }
  } else if (provider === 'smtp') {
    if (!settings.smtpHost || !settings.smtpFrom) {
      throw new Error('Production requires SMTP_HOST and SMTP_FROM (or EMAIL_FROM_ADDRESS / SMTP_USER) for email delivery');
    }
  } else {
    throw new Error('Production requires EMAIL_PROVIDER to be "smtp" or "graph"');
  }
  if (!settings.frontendUrl.startsWith('https://')) {
    throw new Error('Production FRONTEND_URL must use HTTPS');
  }
}

if (configuredPaymentMode !== 'mock' && configuredPaymentMode !== 'stripe') {
  throw new Error('PAYMENT_MODE must be either "mock" or "stripe"');
}
if (!Number.isInteger(paymentExpiryDays) || paymentExpiryDays < 1 || paymentExpiryDays > 365) {
  throw new Error('APPLICATION_PAYMENT_EXPIRY_DAYS must be an integer between 1 and 365');
}
if (nodeEnv === 'production' && configuredPaymentMode === 'mock') {
  throw new Error('Mock payments are not allowed in production');
}
if (emailProviderValue !== 'smtp' && emailProviderValue !== 'graph' && emailProviderValue !== 'log') {
  throw new Error('EMAIL_PROVIDER must be "smtp", "graph", or "log"');
}
if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
  throw new Error('SMTP_PORT must be an integer between 1 and 65535');
}
if (smtpSecureValue !== '' && smtpSecureValue !== 'true' && smtpSecureValue !== 'false') {
  throw new Error('SMTP_SECURE must be either "true" or "false"');
}
if (emailDryRunValue !== 'true' && emailDryRunValue !== 'false') {
  throw new Error('EMAIL_DRY_RUN must be either "true" or "false"');
}
if (!Number.isInteger(emailDispatchMaxAttempts) || emailDispatchMaxAttempts < 1 || emailDispatchMaxAttempts > 10) {
  throw new Error('EMAIL_DISPATCH_MAX_ATTEMPTS must be an integer between 1 and 10');
}
if (!Number.isInteger(emailDispatchBackoffMs) || emailDispatchBackoffMs < 0 || emailDispatchBackoffMs > 60_000) {
  throw new Error('EMAIL_DISPATCH_BACKOFF_MS must be an integer between 0 and 60000');
}
if (otpEnabledValue !== 'true' && otpEnabledValue !== 'false') {
  throw new Error('OTP_ENABLED must be either "true" or "false"');
}
const emailProvider: EmailProvider = emailProviderValue === 'graph'
  ? 'graph'
  : emailProviderValue === 'log' ? 'log' : 'smtp';
const emailDryRun = emailDryRunValue === 'true';

if (nodeEnv === 'production') {
  validateProductionSettings({
    jwtSecret,
    stripeSecretKey,
    stripeWebhookSecret,
    emailProvider,
    emailDryRun,
    smtpHost,
    smtpFrom,
    paymentAdminEmail,
    mailFakeToAddress,
    azureTenantId,
    azureClientId,
    azureClientSecret,
    frontendUrl
  });
}
const paymentMode: 'mock' | 'stripe' = configuredPaymentMode === 'mock' ? 'mock' : 'stripe';

export const ENV = {
  nodeEnv,
  port: Number(process.env.PORT || 3000),
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    pass: process.env.DB_PASS || '',
    name: process.env.DB_NAME || 'inmigration'
  },
  jwtSecret,
  otpEnabled: otpEnabledValue === 'true',
  otpExpirationMinutes: Number(process.env.OTP_EXPIRATION_MINUTES || 10),
  paymentMode,
  paymentExpiryDays,
  stripeSecretKey,
  stripeEnvironment,
  stripeWebhookSecret,
  frontendUrl,
  emailProvider,
  emailDryRun,
  emailDispatchMaxAttempts,
  emailDispatchBackoffMs,
  smtpHost,
  smtpPort,
  smtpSecure,
  smtpUser,
  smtpPass,
  smtpFrom,
  emailFromAddress,
  emailFromName,
  paymentAdminEmail,
  emailSandboxAllowlist,
  mailFakeToAddress,
  azureTenantId,
  azureClientId,
  azureClientSecret
};
