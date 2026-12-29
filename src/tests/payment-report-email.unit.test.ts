import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PaymentStatus } from '../models/payment.entity.js';
import { buildPaymentReportEmail, isPaymentReportEligible } from '../services/payment-report-email.js';

test('payment report emails are eligible only for paid live Stripe transactions', () => {
  const paidLiveStripe = { provider: 'stripe', environment: 'live', status: PaymentStatus.PAID } as const;
  assert.equal(isPaymentReportEligible(paidLiveStripe), true);
  assert.equal(isPaymentReportEligible({ ...paidLiveStripe, environment: 'test' }), false);
  assert.equal(isPaymentReportEligible({ ...paidLiveStripe, provider: 'mock' }), false);
  assert.equal(isPaymentReportEligible({ ...paidLiveStripe, status: PaymentStatus.PENDING }), false);
});

test('payment report email includes a localized receipt without trusting HTML input', () => {
  const report = buildPaymentReportEmail({
    language: 'es',
    applicationNumber: '<VA-123>',
    destination: 'Estados Unidos',
    program: 'EB-2 NIW',
    amount: 1000,
    currency: 'usd',
    paidAt: new Date('2026-12-28T12:00:00.000Z')
  });

  assert.equal(report.subject, 'Work Visa Connect — Confirmación de pago (<VA-123>)');
  assert.equal(report.locale, 'es');
  assert.equal(report.headers['X-Language'], 'es');
  assert.match(report.text, /Pago confirmado/);
  assert.match(report.text, /10,00\s?US\$/);
  assert.match(report.html, /&lt;VA-123&gt;/);
  assert.doesNotMatch(report.html, /<VA-123>/);
});

test('payment report email defaults to English when language is missing or invalid', () => {
  const report = buildPaymentReportEmail({
    language: undefined,
    applicationNumber: 'VA-999',
    destination: 'Germany',
    program: 'EU Blue Card',
    amount: 500,
    currency: 'usd',
    paidAt: new Date('2026-12-28T12:00:00.000Z')
  });
  assert.equal(report.locale, 'en');
  assert.equal(report.subject, 'Work Visa Connect — Payment confirmation (VA-999)');
  assert.equal(report.headers['X-Language'], 'en');
});
