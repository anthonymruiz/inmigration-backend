import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const configuredPaymentMode = process.env.PAYMENT_MODE || (nodeEnv === 'production' ? 'stripe' : 'mock');
const paymentExpiryDays = Number(process.env.APPLICATION_PAYMENT_EXPIRY_DAYS || 14);
const jwtSecret = process.env.JWT_SECRET || 'development-secret';
const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:4200').replace(/\/+$/, '');
const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripeEnvironment = (/^(?:sk|rk)_(test|live)_/.exec(stripeSecretKey)?.[1] || 'unknown') as
  'test' | 'live' | 'unknown';
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';
const smtpHost = process.env.SMTP_HOST || '';
const smtpPort = Number(process.env.SMTP_PORT || 587);
const smtpUser = process.env.SMTP_USER || '';
const smtpPass = process.env.SMTP_PASS || '';
const smtpFrom = process.env.SMTP_FROM || smtpUser;
const otpEnabledValue = (process.env.OTP_ENABLED || 'false').toLowerCase();

export function validateProductionSettings(settings: {
  jwtSecret: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  smtpHost: string;
  smtpFrom: string;
  frontendUrl: string;
}): void {
  if (settings.jwtSecret.length < 32 || ['development-secret', 'change-this-secret'].includes(settings.jwtSecret)) {
    throw new Error('Production requires a unique JWT_SECRET with at least 32 characters');
  }
  if (!settings.stripeSecretKey || !settings.stripeWebhookSecret) {
    throw new Error('Production requires STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET');
  }
  if (!/^(?:sk|rk)_live_/.test(settings.stripeSecretKey)) {
    throw new Error('Production requires a live Stripe secret key (sk_live_ or rk_live_)');
  }
  if (!settings.smtpHost || !settings.smtpFrom) {
    throw new Error('Production requires SMTP_HOST and SMTP_FROM (or SMTP_USER) for account recovery');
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
if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
  throw new Error('SMTP_PORT must be an integer between 1 and 65535');
}
if (otpEnabledValue !== 'true' && otpEnabledValue !== 'false') {
  throw new Error('OTP_ENABLED must be either "true" or "false"');
}
if (nodeEnv === 'production') {
  validateProductionSettings({ jwtSecret, stripeSecretKey, stripeWebhookSecret, smtpHost, smtpFrom, frontendUrl });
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
  smtpHost,
  smtpPort,
  smtpUser,
  smtpPass,
  smtpFrom
};
