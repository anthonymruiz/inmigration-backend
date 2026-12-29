import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  getCatalog,
  interpolate,
  localeFromRequest,
  normalizeLocale,
  resolveLocale,
  t,
  translate
} from '../langs/i18n.js';
import {
  buildAccountAccessChangedEmail,
  buildApplicationExpiredEmail,
  buildApplicationStatusChangedEmail,
  buildApplicationSubmittedEmail,
  buildAppointmentEmail,
  buildNewCaseMessageEmail,
  buildOtpEmail,
  buildPasswordChangedEmail,
  buildPasswordResetEmail,
  buildPaymentConfirmedEmail,
  buildPaymentRefundedEmail,
  buildRequirementAddedEmail,
  buildWelcomeEmail
} from '../services/email-templates.js';

const DOUBLE_PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

function extractPlaceholders(value: string): string[] {
  return [...value.matchAll(DOUBLE_PLACEHOLDER)].map(match => match[1]).sort();
}

test('defaults missing, empty, and unknown locales to English', () => {
  assert.equal(DEFAULT_LOCALE, 'en');
  assert.equal(normalizeLocale(undefined), 'en');
  assert.equal(normalizeLocale(null), 'en');
  assert.equal(normalizeLocale(''), 'en');
  assert.equal(normalizeLocale('de-DE'), 'en');
  assert.equal(resolveLocale(), 'en');
  assert.equal(resolveLocale('', undefined, 'zz'), 'en');
});

test('normalizes supported regional locale variants', () => {
  assert.equal(normalizeLocale('es-MX'), 'es');
  assert.equal(normalizeLocale('es_ES'), 'es');
  assert.equal(normalizeLocale('EN-gb'), 'en');
  assert.equal(normalizeLocale('fr-CA'), 'fr');
  assert.equal(normalizeLocale('pt-BR'), 'pt');
});

test('prefers user preference candidate and falls back to English', () => {
  assert.equal(resolveLocale('fr', 'es'), 'fr');
  assert.equal(resolveLocale(null, 'pt-BR'), 'pt');
  assert.equal(resolveLocale(undefined, 'unknown'), 'en');
});

test('localeFromRequest reads X-Language header and defaults to English', () => {
  const reqWith = (headers: Record<string, string>) => ({
    header: (name: string) => headers[name.toLowerCase()]
  });
  assert.equal(localeFromRequest(reqWith({ 'x-language': 'es-ES' })), 'es');
  assert.equal(localeFromRequest(reqWith({ 'x-language': 'fr' })), 'fr');
  assert.equal(localeFromRequest(reqWith({ 'x-language': 'pt-BR' })), 'pt');
  assert.equal(localeFromRequest(reqWith({ 'x-language': 'de' })), 'en');
  assert.equal(localeFromRequest(reqWith({})), 'en');
});

test('interpolate handles both {{key}} and {key} placeholders', () => {
  assert.equal(interpolate('Hello {{name}} ({code})', { name: 'Ana', code: 123 }), 'Hello Ana (123)');
  assert.equal(interpolate('Missing {{nope}} keeps {other}', {}), 'Missing  keeps {other}');
});

test('all backend locale catalogs (en, es, fr, pt) have identical keys and placeholders', () => {
  const english = getCatalog('en');
  const englishKeys = Object.keys(english).sort();

  for (const locale of SUPPORTED_LOCALES) {
    const catalog = getCatalog(locale);
    assert.deepEqual(Object.keys(catalog).sort(), englishKeys, `key parity failed for ${locale}`);
    for (const key of englishKeys) {
      assert.deepEqual(
        extractPlaceholders(catalog[key]),
        extractPlaceholders(english[key]),
        `placeholder parity failed for ${locale}.${key}`
      );
    }
  }
});

test('previously missing passwordResetSuccess key is translated in all languages', () => {
  assert.notEqual(t('en', 'passwordResetSuccess'), 'passwordResetSuccess');
  assert.notEqual(t('es', 'passwordResetSuccess'), 'passwordResetSuccess');
  assert.notEqual(t('fr', 'passwordResetSuccess'), 'passwordResetSuccess');
  assert.notEqual(t('pt', 'passwordResetSuccess'), 'passwordResetSuccess');
  assert.equal(translate('otpDisabled', {}, 'es'), 'La verificación OTP está desactivada');
});

test('all email templates render cleanly with zero unresolved placeholders and escape HTML in all 4 languages', () => {
  const xss = '<script>alert(1)</script>';
  const now = new Date('2026-12-28T15:00:00.000Z');
  for (const locale of SUPPORTED_LOCALES) {
    const emails = [
      buildOtpEmail({ recipient: 'u@example.test', code: '482910', expiryMinutes: 10, locale }),
      buildPasswordResetEmail({ recipient: 'u@example.test', resetUrl: 'https://app.example.test/reset#abc', locale }),
      buildPasswordChangedEmail({ recipient: 'u@example.test', loginUrl: 'https://app.example.test/login', locale }),
      buildWelcomeEmail({ recipient: 'u@example.test', username: xss, portalUrl: 'https://app.example.test/portal', locale }),
      buildPaymentConfirmedEmail({
        recipient: 'u@example.test', applicationNumber: xss, destination: 'Germany', program: 'EU Blue Card',
        amount: 500, currency: 'usd', paidAt: now, portalUrl: 'https://app.example.test/portal', locale
      }),
      buildPaymentRefundedEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', refundedAmount: 500,
        currency: 'usd', refundedAt: now, portalUrl: 'https://app.example.test/portal', locale
      }),
      buildApplicationSubmittedEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', destination: 'USA', program: 'EB-2 NIW',
        paymentExpiresAt: now, portalUrl: 'https://app.example.test/portal', locale
      }),
      buildApplicationExpiredEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', destination: 'USA', program: 'EB-2 NIW',
        portalUrl: 'https://app.example.test/portal', locale
      }),
      buildApplicationStatusChangedEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', status: 'needs_attention',
        portalUrl: 'https://app.example.test/portal', locale
      }),
      buildApplicationStatusChangedEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', status: 'approved',
        portalUrl: 'https://app.example.test/portal', locale
      }),
      buildApplicationStatusChangedEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', status: 'rejected',
        portalUrl: 'https://app.example.test/portal', locale
      }),
      buildNewCaseMessageEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', messagePreview: xss,
        portalUrl: 'https://app.example.test/portal', locale
      }),
      buildAppointmentEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', scheduledAt: now, notes: xss,
        rescheduled: false, portalUrl: 'https://app.example.test/portal', locale
      }),
      buildAppointmentEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', scheduledAt: now, notes: 'Bring passport',
        rescheduled: true, portalUrl: 'https://app.example.test/portal', locale
      }),
      buildRequirementAddedEmail({
        recipient: 'u@example.test', applicationNumber: 'VA-123', title: xss, description: 'Copy',
        portalUrl: 'https://app.example.test/portal', locale
      }),
      buildAccountAccessChangedEmail({
        recipient: 'u@example.test', blocked: true, loginUrl: 'https://app.example.test/login', locale
      }),
      buildAccountAccessChangedEmail({
        recipient: 'u@example.test', blocked: false, loginUrl: 'https://app.example.test/login', locale
      })
    ];

    for (const mail of emails) {
      assert.equal(mail.locale, locale);
      assert.equal(mail.headers['X-Language'], locale);
      assert.ok(mail.headers['X-Trace-Id']);
      assert.doesNotMatch(mail.subject, DOUBLE_PLACEHOLDER);
      assert.doesNotMatch(mail.html, DOUBLE_PLACEHOLDER);
      assert.doesNotMatch(mail.text, DOUBLE_PLACEHOLDER);
      assert.doesNotMatch(mail.html, /<script>alert\(1\)<\/script>/);
      assert.match(mail.html, new RegExp(`<html lang="${locale}"`));
    }
  }
});

test('templates default to English when user language preference is missing or invalid', () => {
  const missing = buildWelcomeEmail({
    recipient: 'u@example.test',
    username: 'Ana',
    portalUrl: 'https://app.example.test/portal',
    locale: undefined
  });
  const invalid = buildWelcomeEmail({
    recipient: 'u@example.test',
    username: 'Ana',
    portalUrl: 'https://app.example.test/portal',
    locale: 'de-AT'
  });
  assert.equal(missing.locale, 'en');
  assert.equal(invalid.locale, 'en');
  assert.equal(missing.subject, 'Welcome to Work Visa Connect');
  assert.equal(invalid.subject, 'Welcome to Work Visa Connect');
});
