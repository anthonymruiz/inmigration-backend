import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ensureStrongProductionAdminPassword } from '../scripts/seed.js';

test('production administrator bootstrap requires a strong configured password', () => {
  assert.throws(() => ensureStrongProductionAdminPassword(undefined), /ADMIN_PASSWORD/);
  assert.throws(() => ensureStrongProductionAdminPassword('admin'), /ADMIN_PASSWORD/);
  assert.throws(() => ensureStrongProductionAdminPassword('short123'), /ADMIN_PASSWORD/);
  assert.doesNotThrow(() => ensureStrongProductionAdminPassword('WorkVisaAdmin2026!'));
});
