import 'dotenv/config';

const EMAIL_ADDRESS_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const nodeEnv = process.env.NODE_ENV || 'development';
const configuredPaymentMode = process.env.PAYMENT_MODE || (nodeEnv === 'production' ? 'azul' : 'mock');
const paymentExpiryDays = Number(process.env.APPLICATION_PAYMENT_EXPIRY_DAYS || 14);
const jwtSecret = process.env.JWT_SECRET || 'development-secret';
const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:4200').replace(/\/+$/, '');
const azulEnvironmentValue = (process.env.AZUL_ENVIRONMENT || (nodeEnv === 'production' ? 'live' : 'test')).trim().toLowerCase();
const azulMerchantId = (process.env.AZUL_MERCHANT_ID || '').trim();
const azulMerchantName = (process.env.AZUL_MERCHANT_NAME || '').trim();
const azulMerchantType = (process.env.AZUL_MERCHANT_TYPE || '').trim();
const azulAuthKey = process.env.AZUL_AUTH_KEY || '';
const azulCurrencyCode = (process.env.AZUL_CURRENCY_CODE || '').trim();
const azulApplicationCurrency = (process.env.AZUL_APPLICATION_CURRENCY || '').trim().toLowerCase();
const publicApiUrl = (process.env.PUBLIC_API_URL || '').replace(/\/+$/, '');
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
  paymentMode: string;
  azulEnvironment: string;
  azulMerchantId: string;
  azulMerchantName: string;
  azulMerchantType: string;
  azulAuthKey: string;
  azulCurrencyCode: string;
  azulApplicationCurrency: string;
  publicApiUrl: string;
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
  if (settings.paymentMode !== 'azul') {
    throw new Error('Production requires PAYMENT_MODE=azul');
  }
  if (settings.azulEnvironment !== 'live') {
    throw new Error('Production requires AZUL_ENVIRONMENT=live');
  }
  if (!settings.azulMerchantId || !settings.azulMerchantName || !settings.azulMerchantType || !settings.azulAuthKey) {
    throw new Error('Production requires AZUL_MERCHANT_ID, AZUL_MERCHANT_NAME, AZUL_MERCHANT_TYPE and AZUL_AUTH_KEY');
  }
  if (!settings.azulCurrencyCode || !/^[a-zA-Z$]{1,8}$/.test(settings.azulCurrencyCode)) {
    throw new Error('Production requires AZUL_CURRENCY_CODE assigned by AZUL');
  }
  if (!/^[a-z]{3}$/.test(settings.azulApplicationCurrency)) {
    throw new Error('Production requires AZUL_APPLICATION_CURRENCY to match the merchant settlement currency');
  }
  if (!settings.publicApiUrl.startsWith('https://')) {
    throw new Error('Production PUBLIC_API_URL must use HTTPS');
  }
  if (!EMAIL_ADDRESS_REGEX.test(settings.paymentAdminEmail.trim())) {
    throw new Error('Production requires a valid PAYMENT_ADMIN_EMAIL for payment notifications');
  }
  if (settings.mailFakeToAddress?.trim()) {
    throw new Error('Production cannot use MAIL_FAKE_TO_ADDRESS');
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

if (azulEnvironmentValue !== 'test' && azulEnvironmentValue !== 'live') {
  throw new Error('AZUL_ENVIRONMENT must be either "test" or "live"');
}
if (configuredPaymentMode !== 'mock' && configuredPaymentMode !== 'azul') {
  throw new Error('PAYMENT_MODE must be either "mock" or "azul"');
}
if (!Number.isInteger(paymentExpiryDays) || paymentExpiryDays < 1 || paymentExpiryDays > 365) {
  throw new Error('APPLICATION_PAYMENT_EXPIRY_DAYS must be an integer between 1 and 365');
}
if (nodeEnv === 'production' && configuredPaymentMode !== 'azul') {
  throw new Error('Production payments must use AZUL');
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
const paymentMode: 'mock' | 'azul' = configuredPaymentMode === 'mock' ? 'mock' : 'azul';

if (nodeEnv === 'production') {
  validateProductionSettings({
    jwtSecret,
    paymentMode,
    azulEnvironment: azulEnvironmentValue,
    azulMerchantId,
    azulMerchantName,
    azulMerchantType,
    azulAuthKey,
    azulCurrencyCode,
    azulApplicationCurrency,
    publicApiUrl,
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
  azulEnvironment: azulEnvironmentValue as 'test' | 'live',
  azulMerchantId,
  azulMerchantName,
  azulMerchantType,
  azulAuthKey,
  azulCurrencyCode,
  azulApplicationCurrency,
  publicApiUrl,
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
