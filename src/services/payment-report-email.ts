import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { resolveLocale, translate } from '../langs/i18n.js';
import type { SupportedLanguage } from '../langs/i18n.js';
import { WorkVisaApplication } from '../models/application.entity.js';
import { Payment, PaymentStatus } from '../models/payment.entity.js';
import { User } from '../models/user.entity.js';
import { buildPaymentConfirmedEmail } from './email-templates.js';
import { emailService, isEmailConfigured } from './email.service.js';
import { portalApplicationsUrl, resolveProjectName } from './notification-email.service.js';

interface PaymentReportEmailInput {
  language?: SupportedLanguage | string | null;
  applicationNumber: string;
  destination: string;
  program: string;
  amount: number;
  currency: string;
  paidAt: Date;
  recipient?: string;
  projectName?: string;
}

export function isPaymentReportEligible(payment: Pick<Payment, 'provider' | 'environment' | 'status'>): boolean {
  return payment.provider === 'stripe'
    && payment.environment === 'live'
    && payment.status === PaymentStatus.PAID;
}

export function buildPaymentReportEmail(input: PaymentReportEmailInput): {
  subject: string;
  text: string;
  html: string;
  locale: SupportedLanguage;
  headers: Record<string, string>;
} {
  const locale = resolveLocale(input.language);
  const projectName = input.projectName?.trim() || 'Work Visa Connect';
  const rendered = buildPaymentConfirmedEmail({
    recipient: input.recipient || '',
    applicationNumber: input.applicationNumber,
    destination: input.destination,
    program: input.program,
    amount: input.amount,
    currency: input.currency,
    paidAt: input.paidAt,
    portalUrl: portalApplicationsUrl(),
    locale,
    projectName
  });
  return {
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    locale: rendered.locale,
    headers: rendered.headers
  };
}

export async function sendPaymentReportEmail(paymentId: string): Promise<'sent' | 'failed' | 'not_required'> {
  return AppDataSource.transaction(async manager => {
    const payments = manager.getRepository(Payment);
    const payment = await payments.findOne({
      where: { id: paymentId },
      lock: { mode: 'pessimistic_write' }
    });
    if (!payment || payment.status !== PaymentStatus.PAID) {
      return 'not_required';
    }
    if (!isPaymentReportEligible(payment)) {
      if (payment.reportEmailStatus !== 'not_required') {
        payment.reportEmailStatus = 'not_required';
        await payments.save(payment);
      }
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
    const adminEmail = (process.env.PAYMENT_ADMIN_EMAIL ?? ENV.paymentAdminEmail).trim();
    if (!user?.email || !application || !payment.paidAt || !adminEmail || !isEmailConfigured(ENV)) {
      payment.reportEmailStatus = 'failed';
      await payments.save(payment);
      return 'failed';
    }

    const locale = resolveLocale(user.languagePreference);
    const projectName = await resolveProjectName();
    const missing = translate('emailNotAvailable', {}, locale);
    const report = buildPaymentConfirmedEmail({
      recipient: user.email,
      applicationNumber: application.applicationNumber,
      destination: application.destination || missing,
      program: application.program || missing,
      amount: payment.amount,
      currency: payment.currency,
      paidAt: payment.paidAt,
      portalUrl: portalApplicationsUrl(),
      locale,
      projectName,
      traceId: `payment-${payment.id}`
    });

    try {
      const result = await emailService.sendEmail({
        to: user.email,
        bcc: adminEmail.toLowerCase() === user.email.toLowerCase() ? undefined : adminEmail,
        ...report,
        allowUnconfiguredLogInDev: false
      });
      if (result.dryRun || result.redirected) {
        console.error('[PAYMENT REPORT EMAIL] Delivery was not sent to all intended recipients');
        payment.reportEmailStatus = 'failed';
        await payments.save(payment);
        return 'failed';
      }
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
