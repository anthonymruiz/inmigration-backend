import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuthService } from '../services/auth.service.js';
import { t } from '../langs/i18n.js';

test('registration rejects invalid email, username, and password before database access', async () => {
  const auth = new AuthService();
  await assert.rejects(auth.register('invalid', 'valid_name', 'LongEnough123'));
  await assert.rejects(auth.register('not valid@example.test', 'valid_name', 'LongEnough123'));
  await assert.rejects(auth.register('valid..name@example.test', 'valid_name', 'LongEnough123'));
  await assert.rejects(auth.register('valid@example.test', 'x', 'LongEnough123'));
  await assert.rejects(auth.register('valid@example.test', 'user name', 'LongEnough123'));
  await assert.rejects(auth.register('valid@example.test', 'user-name', 'LongEnough123'));
  await assert.rejects(auth.register('valid@example.test', 'valid_name', 'short'));
  await assert.rejects(auth.register('valid@example.test', 'valid_name', 'lettersOnly'));
  await assert.rejects(auth.register('valid@example.test', 'valid_name', '12345678'));
});

test('backend translations support Spanish and English with safe fallback', () => {
  assert.equal(t('es', 'login'), 'Inicio de sesión exitoso');
  assert.equal(t('en', 'login'), 'Login successful');
  assert.equal(t('es', 'emailAlreadyExists'), 'Este correo electrónico ya está registrado.');
  assert.equal(t('en', 'usernameAlreadyExists'), 'This username is already in use.');
  assert.equal(t('es', 'otpEmailBody').replace('{code}', '123456'), 'Tu código de verificación es 123456');
  assert.equal(t('en', 'otpEmailBody').replace('{code}', '123456'), 'Your verification code is 123456');
  assert.equal(t('unknown', 'login'), 'Login successful');
});
