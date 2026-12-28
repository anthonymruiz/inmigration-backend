import nodemailer from 'nodemailer';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { WorkVisaApplication } from '../models/application.entity.js';
import { Payment, PaymentStatus } from '../models/payment.entity.js';
import { User } from '../models/user.entity.js';
import { isSupportedLanguage, t } from '../langs/i18n.js';
import type { SupportedLanguage } from '../langs/i18n.js';

interface PaymentReportEmailInput {
  language: SupportedLanguage;
  applicationNumber: string;
  destination: string;
  program: string;
  amount: number;
  currency: string;
  paidAt: Date;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]!);
}

export function buildPaymentReportEmail(input: PaymentReportEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const locale = input.language === 'es' ? 'es-ES'
    : input.language === 'fr' ? 'fr-FR'
      : input.language === 'pt' ? 'pt-PT' : 'en-US';
  const amount = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: input.currency.toUpperCase()
  }).format(input.amount / 100);
  const paidAt = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(input.paidAt);
  const fields = [
    [t(input.language, 'paymentReportApplication'), input.applicationNumber],
    [t(input.language, 'paymentReportDestination'), input.destination],
    [t(input.language, 'paymentReportProgram'), input.program],
    [t(input.language, 'paymentReportAmount'), amount],
    [t(input.language, 'paymentReportDate'), paidAt]
  ] as const;
  const title = t(input.language, 'paymentReportTitle');
  const intro = t(input.language, 'paymentReportIntro');
  const nextSteps = t(input.language, 'paymentReportNextSteps');
  const disclaimer = t(input.language, 'paymentReportDisclaimer');
  const rows = fields.map(([label, value]) =>
    `<tr><th style="padding:8px;text-align:left">${escapeHtml(label)}</th><td style="padding:8px">${escapeHtml(value)}</td></tr>`
  ).join('');

  return {
    subject: t(input.language, 'paymentReportSubject'),
    text: `${title}\n\n${intro}\n\n${fields.map(([label, value]) => `${label}: ${value}`).join('\n')}\n\n${nextSteps}\n\n${disclaimer}`,
    html: `<!doctype html><html lang="${input.language}"><body style="margin:0;background:#f3eee4;font-family:Arial,sans-serif;color:#26332d"><main style="max-width:600px;margin:24px auto;padding:28px;background:#fff;border:1px solid #e4e8e3;border-radius:10px"><p style="color:#a55234;font-weight:bold;letter-spacing:.1em">WORK VISA CONNECT</p><h1 style="color:#173f36">${escapeHtml(title)}</h1><p>${escapeHtml(intro)}</p><table style="width:100%;border-collapse:collapse">${rows}</table><p>${escapeHtml(nextSteps)}</p><p style="color:#68746c;font-size:12px">${escapeHtml(disclaimer)}</p></main></body></html>`
  };
}

export async function sendPaymentReportEmail(paymentId: string): Promise<'sent' | 'failed' | 'not_required'> {
  return AppDataSource.transaction(async manager => {
    const payments = manager.getRepository(Payment);
    const payment = await payments.findOne({
      where: { id: paymentId },
      lock: { mode: 'pessimistic_write' }
    });
    if (
      !payment
      || payment.provider !== 'stripe'
      || payment.environment !== 'live'
      || payment.status !== PaymentStatus.PAID
    ) {
      return 'not_required';
    }
    if (payment.reportEmailStatus === 'sent') return 'sent';
    if (payment.reportEmailStatus === 'not_required') return 'not_required';

    const users = manager.getRepository(User);
    const user = await users.findOneBy({ id: payment.userId });
    const application = await manager.getRepository(WorkVisaApplication).findOneBy({
      id: payment.applicationId,
      userId: payment.userId
    });
    if (!ENV.smtpHost || !ENV.smtpFrom || !user?.email || !application || !payment.paidAt) {
      payment.reportEmailStatus = 'failed';
      await payments.save(payment);
      return 'failed';
    }

    const language = isSupportedLanguage(user.languagePreference) ? user.languagePreference : 'en';
    const report = buildPaymentReportEmail({
      language,
      applicationNumber: application.applicationNumber,
      destination: application.destination || t(language, 'paymentReportMissingData'),
      program: application.program || t(language, 'paymentReportMissingData'),
      amount: payment.amount,
      currency: payment.currency,
      paidAt: payment.paidAt
    });
    const transporter = nodemailer.createTransport({
      host: ENV.smtpHost,
      port: ENV.smtpPort,
      secure: ENV.smtpPort === 465,
      auth: ENV.smtpUser ? { user: ENV.smtpUser, pass: ENV.smtpPass } : undefined
    });

    try {
      await transporter.sendMail({
        from: ENV.smtpFrom,
        to: user.email,
        subject: report.subject,
        text: report.text,
        html: report.html
      });
    } catch (error) {
      console.error('[PAYMENT REPORT EMAIL]', error instanceof Error ? error.message : error);
      payment.reportEmailStatus = 'failed';
      await payments.save(payment);
      return 'failed';
    }

    payment.reportEmailStatus = 'sent';
    payment.reportEmailSentAt = new Date();
    await payments.save(payment);
    return 'sent';
  });
}
