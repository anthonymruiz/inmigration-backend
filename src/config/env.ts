import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const configuredPaymentMode = process.env.PAYMENT_MODE || (nodeEnv === 'production' ? 'stripe' : 'mock');
const paymentExpiryDays = Number(process.env.APPLICATION_PAYMENT_EXPIRY_DAYS || 14);

if (configuredPaymentMode !== 'mock' && configuredPaymentMode !== 'stripe') {
  throw new Error('PAYMENT_MODE must be either "mock" or "stripe"');
}
if (!Number.isInteger(paymentExpiryDays) || paymentExpiryDays < 1 || paymentExpiryDays > 365) {
  throw new Error('APPLICATION_PAYMENT_EXPIRY_DAYS must be an integer between 1 and 365');
}
if (nodeEnv === 'production' && configuredPaymentMode === 'mock') {
  throw new Error('Mock payments are not allowed in production');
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
  jwtSecret: process.env.JWT_SECRET || 'development-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  otpEnabled: (process.env.OTP_ENABLED || 'false').toLowerCase() === 'true',
  otpExpirationMinutes: Number(process.env.OTP_EXPIRATION_MINUTES || 10),
  paymentMode,
  paymentExpiryDays,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:4200'
};
