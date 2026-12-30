import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateProductionSettings } from '../config/env.js';

const validSettings = {
  jwtSecret: 'a-distinct-production-secret-with-at-least-32-characters',
  paymentMode: 'azul',
  azulEnvironment: 'live',
  azulMerchantId: '12345678901',
  azulMerchantName: 'Work Visa Connect',
  azulMerchantType: 'ECommerce',
  azulAuthKey: 'test-auth-key',
  azulCurrencyCode: '$',
  azulApplicationCurrency: 'usd',
  publicApiUrl: 'https://api.example.test',
  smtpHost: 'mail.example.test',
  smtpFrom: 'Inmigration <no-reply@example.test>',
  paymentAdminEmail: 'admin@example.test',
  frontendUrl: 'https://app.example.test'
};

test('production configuration accepts valid secrets, SMTP and HTTPS frontend', () => {
  assert.doesNotThrow(() => validateProductionSettings(validSettings));
  assert.doesNotThrow(() => validateProductionSettings({
    ...validSettings,
    emailProvider: 'graph',
    smtpHost: '',
    azureTenantId: 'tenant',
    azureClientId: 'client',
    azureClientSecret: 'secret'
  }));
});

test('production configuration rejects unsafe or missing services', () => {
  assert.throws(() => validateProductionSettings({ ...validSettings, jwtSecret: 'change-this-secret' }), /JWT_SECRET/);
  assert.throws(() => validateProductionSettings({ ...validSettings, paymentMode: 'mock' }), /PAYMENT_MODE=azul/);
  assert.throws(() => validateProductionSettings({ ...validSettings, azulEnvironment: 'test' }), /AZUL_ENVIRONMENT=live/);
  assert.throws(() => validateProductionSettings({ ...validSettings, azulAuthKey: '' }), /AZUL_MERCHANT_ID/);
  assert.throws(() => validateProductionSettings({ ...validSettings, azulCurrencyCode: '' }), /AZUL_CURRENCY_CODE/);
  assert.throws(() => validateProductionSettings({ ...validSettings, azulApplicationCurrency: '' }), /AZUL_APPLICATION_CURRENCY/);
  assert.throws(() => validateProductionSettings({ ...validSettings, publicApiUrl: 'http://api.example.test' }), /PUBLIC_API_URL/);
  assert.throws(() => validateProductionSettings({ ...validSettings, paymentAdminEmail: '' }), /PAYMENT_ADMIN_EMAIL/);
  assert.throws(() => validateProductionSettings({ ...validSettings, paymentAdminEmail: 'not-an-email' }), /PAYMENT_ADMIN_EMAIL/);
  assert.throws(() => validateProductionSettings({ ...validSettings, mailFakeToAddress: 'sandbox@example.test' }), /MAIL_FAKE_TO_ADDRESS/);
  assert.throws(() => validateProductionSettings({ ...validSettings, smtpHost: '' }), /SMTP_HOST/);
  assert.throws(() => validateProductionSettings({ ...validSettings, emailDryRun: true }), /EMAIL_DRY_RUN/);
  assert.throws(() => validateProductionSettings({ ...validSettings, emailProvider: 'log' }), /EMAIL_PROVIDER/);
  assert.throws(() => validateProductionSettings({
    ...validSettings,
    emailProvider: 'graph',
    azureTenantId: ''
  }), /AZURE_TENANT_ID/);
  assert.throws(() => validateProductionSettings({ ...validSettings, smtpHost: 'mail.example.test', smtpFrom: '' }), /SMTP_HOST/);
  assert.throws(() => validateProductionSettings({ ...validSettings, frontendUrl: 'http://app.example.test' }), /HTTPS/);
});
