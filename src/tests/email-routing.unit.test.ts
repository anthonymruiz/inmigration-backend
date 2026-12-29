import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routeEmailRecipients } from '../services/email-routing.js';

const sandboxEnv = {
  MAIL_FAKE_TO_ADDRESS: 'sandbox@example.test',
  EMAIL_SANDBOX_ALLOWLIST: 'allowed@example.test'
};

test('preserves the sandbox redirect by default when MAIL_FAKE_TO_ADDRESS is set', () => {
  assert.deepEqual(
    routeEmailRecipients('external@example.test', { MAIL_FAKE_TO_ADDRESS: sandboxEnv.MAIL_FAKE_TO_ADDRESS }),
    { to: ['sandbox@example.test'], redirected: true }
  );
});

test('supports semicolon and comma separated sandbox addresses', () => {
  assert.deepEqual(
    routeEmailRecipients('user@example.test', { MAIL_FAKE_TO_ADDRESS: 'a@example.test; b@example.test, c@example.test' }),
    { to: ['a@example.test', 'b@example.test', 'c@example.test'], redirected: true }
  );
});

test('allows only an exact case-insensitive allowlisted address', () => {
  assert.deepEqual(
    routeEmailRecipients(' Allowed@Example.Test ', sandboxEnv),
    { to: ['Allowed@Example.Test'], redirected: false }
  );
  for (const to of ['external@example.test', 'allowed+other@example.test', 'allowed@example.test.evil']) {
    assert.equal(routeEmailRecipients(to, sandboxEnv).redirected, true);
  }
});

test('never lets an allowlisted recipient bypass sandbox redirection for a mixed batch', () => {
  assert.deepEqual(
    routeEmailRecipients(['allowed@example.test', 'external@example.test'], sandboxEnv),
    { to: ['sandbox@example.test'], redirected: true }
  );
});

test('does not interpret wildcards or domains as allowed recipients', () => {
  for (const pattern of ['*', '*@example.test', 'example.test']) {
    assert.equal(
      routeEmailRecipients('allowed@example.test', { ...sandboxEnv, EMAIL_SANDBOX_ALLOWLIST: pattern }).redirected,
      true
    );
  }
});

test('preserves normal production routing when no sandbox address is configured', () => {
  assert.deepEqual(
    routeEmailRecipients(['a@example.test', 'b@example.test'], {}),
    { to: ['a@example.test', 'b@example.test'], redirected: false }
  );
});

test('rejects empty or malformed recipient batches before sending', () => {
  for (const to of [[], null, undefined, '', ['allowed@example.test', 'not-an-email']]) {
    assert.throws(() => routeEmailRecipients(to, sandboxEnv), /invalid_email_recipient/);
  }
});
