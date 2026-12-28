import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPaymentReportEmail } from '../services/payment-report-email.js';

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

  assert.equal(report.subject, 'Confirmación de pago de Work Visa Connect');
  assert.match(report.text, /Pago confirmado/);
  assert.match(report.text, /10,00\s?US\$/);
  assert.match(report.html, /&lt;VA-123&gt;/);
  assert.doesNotMatch(report.html, /<VA-123>/);
});
