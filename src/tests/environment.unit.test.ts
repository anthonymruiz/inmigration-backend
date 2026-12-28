import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateProductionSettings } from '../config/env.js';

const validSettings = {
  jwtSecret: 'a-distinct-production-secret-with-at-least-32-characters',
  stripeSecretKey: 'sk_live_example',
  stripeWebhookSecret: 'whsec_example',
  smtpHost: 'mail.example.test',
  smtpFrom: 'Inmigration <no-reply@example.test>',
  frontendUrl: 'https://app.example.test'
};

test('production configuration accepts valid secrets, SMTP and HTTPS frontend', () => {
  assert.doesNotThrow(() => validateProductionSettings(validSettings));
  assert.doesNotThrow(() => validateProductionSettings({ ...validSettings, stripeSecretKey: 'rk_live_example' }));
});

test('production configuration rejects unsafe or missing services', () => {
  assert.throws(() => validateProductionSettings({ ...validSettings, jwtSecret: 'change-this-secret' }), /JWT_SECRET/);
  assert.throws(() => validateProductionSettings({ ...validSettings, stripeSecretKey: '' }), /STRIPE_SECRET_KEY/);
  assert.throws(() => validateProductionSettings({ ...validSettings, stripeSecretKey: 'sk_test_example' }), /live Stripe/);
  assert.throws(() => validateProductionSettings({ ...validSettings, stripeSecretKey: 'rk_test_example' }), /live Stripe/);
  assert.throws(() => validateProductionSettings({ ...validSettings, smtpHost: '' }), /SMTP_HOST/);
  assert.throws(() => validateProductionSettings({ ...validSettings, frontendUrl: 'http://app.example.test' }), /HTTPS/);
});
