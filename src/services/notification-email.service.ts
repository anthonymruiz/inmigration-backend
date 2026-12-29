import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import { resolveLocale, translate } from '../langs/i18n.js';
import { GlobalSettings } from '../models/global-settings.entity.js';
import { User } from '../models/user.entity.js';
import {
  buildAccountAccessChangedEmail,
  buildApplicationExpiredEmail,
  buildApplicationStatusChangedEmail,
  buildApplicationSubmittedEmail,
  buildAppointmentEmail,
  buildNewCaseMessageEmail,
  buildPasswordChangedEmail,
  buildPasswordResetEmail,
  buildPaymentRefundedEmail,
  buildRequirementAddedEmail,
  buildWelcomeEmail
} from './email-templates.js';
import { emailService } from './email.service.js';

export async function resolveProjectName(): Promise<string> {
  try {
    const settings = await AppDataSource.getRepository(GlobalSettings).findOne({
      where: { id: 'global' },
      select: { projectName: true }
    });
    return settings?.projectName?.trim() || 'Work Visa Connect';
  } catch (error) {
    console.error('[EMAIL:PROJECT_NAME]', error instanceof Error ? error.message : error);
    return 'Work Visa Connect';
  }
}

async function loadUserRecipient(userId: string): Promise<{ email: string; username: string; locale: string } | null> {
  const user = await AppDataSource.getRepository(User).findOne({
    where: { id: userId },
    select: { email: true, username: true, languagePreference: true }
  });
  if (!user?.email) return null;
  return {
    email: user.email,
    username: user.username,
    locale: resolveLocale(user.languagePreference)
  };
}

function safeNotify(label: string, task: () => Promise<void>): void {
  void task().catch(error => {
    console.error(`[EMAIL:${label}]`, error instanceof Error ? error.message : error);
  });
}

export function portalApplicationsUrl(): string {
  return `${ENV.frontendUrl}/portal/applications`;
}

export function loginUrl(): string {
  return `${ENV.frontendUrl}/auth/login`;
}

export async function sendWelcomeEmail(user: {
  email: string;
  username: string;
  languagePreference?: string | null;
}): Promise<void> {
  const projectName = await resolveProjectName();
  const locale = resolveLocale(user.languagePreference);
  const rendered = buildWelcomeEmail({
    recipient: user.email,
    username: user.username,
    portalUrl: portalApplicationsUrl(),
    locale,
    projectName
  });
  await emailService.sendEmail({
    to: user.email,
    ...rendered
  });
}

export function notifyWelcomeEmail(user: {
  email: string;
  username: string;
  languagePreference?: string | null;
}): void {
  safeNotify('WELCOME', () => sendWelcomeEmail(user));
}

export async function sendPasswordResetEmail(input: {
  email: string;
  resetUrl: string;
  languagePreference?: string | null;
}): Promise<void> {
  const projectName = await resolveProjectName();
  const locale = resolveLocale(input.languagePreference);
  const rendered = buildPasswordResetEmail({
    recipient: input.email,
    resetUrl: input.resetUrl,
    expiryMinutes: 15,
    locale,
    projectName
  });
  await emailService.sendEmail({
    to: input.email,
    ...rendered
  });
}

export function notifyPasswordChanged(user: {
  email: string;
  languagePreference?: string | null;
}): void {
  safeNotify('PASSWORD_CHANGED', async () => {
    const projectName = await resolveProjectName();
    const locale = resolveLocale(user.languagePreference);
    const rendered = buildPasswordChangedEmail({
      recipient: user.email,
      loginUrl: loginUrl(),
      locale,
      projectName
    });
    await emailService.sendEmail({ to: user.email, ...rendered });
  });
}

export function notifyApplicationSubmitted(input: {
  userId: string;
  applicationNumber: string;
  destination: string;
  program: string;
  paymentExpiresAt: Date | null;
}): void {
  safeNotify('APPLICATION_SUBMITTED', async () => {
    const [recipient, projectName] = await Promise.all([
      loadUserRecipient(input.userId),
      resolveProjectName()
    ]);
    if (!recipient) return;
    const missing = translate('emailNotAvailable', {}, recipient.locale);
    const rendered = buildApplicationSubmittedEmail({
      recipient: recipient.email,
      applicationNumber: input.applicationNumber,
      destination: input.destination || missing,
      program: input.program || missing,
      paymentExpiresAt: input.paymentExpiresAt,
      portalUrl: portalApplicationsUrl(),
      locale: recipient.locale,
      projectName
    });
    await emailService.sendEmail({ to: recipient.email, ...rendered });
  });
}

export function notifyApplicationExpired(input: {
  userId: string;
  applicationNumber: string;
  destination: string;
  program: string;
}): void {
  safeNotify('APPLICATION_EXPIRED', async () => {
    const [recipient, projectName] = await Promise.all([
      loadUserRecipient(input.userId),
      resolveProjectName()
    ]);
    if (!recipient) return;
    const missing = translate('emailNotAvailable', {}, recipient.locale);
    const rendered = buildApplicationExpiredEmail({
      recipient: recipient.email,
      applicationNumber: input.applicationNumber,
      destination: input.destination || missing,
      program: input.program || missing,
      portalUrl: portalApplicationsUrl(),
      locale: recipient.locale,
      projectName
    });
    await emailService.sendEmail({ to: recipient.email, ...rendered });
  });
}

export function notifyApplicationStatusChanged(input: {
  userId: string;
  applicationNumber: string;
  status: string;
}): void {
  safeNotify('APPLICATION_STATUS_CHANGED', async () => {
    const [recipient, projectName] = await Promise.all([
      loadUserRecipient(input.userId),
      resolveProjectName()
    ]);
    if (!recipient) return;
    const rendered = buildApplicationStatusChangedEmail({
      recipient: recipient.email,
      applicationNumber: input.applicationNumber,
      status: input.status,
      portalUrl: portalApplicationsUrl(),
      locale: recipient.locale,
      projectName
    });
    await emailService.sendEmail({ to: recipient.email, ...rendered });
  });
}

export function notifyPaymentRefunded(input: {
  userId: string;
  applicationNumber: string;
  refundedAmount: number;
  currency: string;
  refundedAt?: Date;
}): void {
  safeNotify('PAYMENT_REFUNDED', async () => {
    const [recipient, projectName] = await Promise.all([
      loadUserRecipient(input.userId),
      resolveProjectName()
    ]);
    if (!recipient) return;
    const rendered = buildPaymentRefundedEmail({
      recipient: recipient.email,
      applicationNumber: input.applicationNumber,
      refundedAmount: input.refundedAmount,
      currency: input.currency,
      refundedAt: input.refundedAt || new Date(),
      portalUrl: portalApplicationsUrl(),
      locale: recipient.locale,
      projectName
    });
    await emailService.sendEmail({ to: recipient.email, ...rendered });
  });
}

export function notifyNewCaseMessage(input: {
  userId: string;
  applicationNumber: string;
  message: string;
}): void {
  safeNotify('NEW_CASE_MESSAGE', async () => {
    const [recipient, projectName] = await Promise.all([
      loadUserRecipient(input.userId),
      resolveProjectName()
    ]);
    if (!recipient) return;
    const rendered = buildNewCaseMessageEmail({
      recipient: recipient.email,
      applicationNumber: input.applicationNumber,
      messagePreview: input.message,
      portalUrl: portalApplicationsUrl(),
      locale: recipient.locale,
      projectName
    });
    await emailService.sendEmail({ to: recipient.email, ...rendered });
  });
}

export function notifyAppointmentScheduled(input: {
  userId: string;
  applicationNumber: string;
  scheduledAt: Date;
  notes?: string | null;
  rescheduled: boolean;
}): void {
  safeNotify('APPOINTMENT_SCHEDULED', async () => {
    const [recipient, projectName] = await Promise.all([
      loadUserRecipient(input.userId),
      resolveProjectName()
    ]);
    if (!recipient) return;
    const rendered = buildAppointmentEmail({
      recipient: recipient.email,
      applicationNumber: input.applicationNumber,
      scheduledAt: input.scheduledAt,
      notes: input.notes,
      rescheduled: input.rescheduled,
      portalUrl: portalApplicationsUrl(),
      locale: recipient.locale,
      projectName
    });
    await emailService.sendEmail({ to: recipient.email, ...rendered });
  });
}

export function notifyRequirementAdded(input: {
  userId: string;
  applicationNumber: string;
  title: string;
  description?: string | null;
}): void {
  safeNotify('REQUIREMENT_ADDED', async () => {
    const [recipient, projectName] = await Promise.all([
      loadUserRecipient(input.userId),
      resolveProjectName()
    ]);
    if (!recipient) return;
    const rendered = buildRequirementAddedEmail({
      recipient: recipient.email,
      applicationNumber: input.applicationNumber,
      title: input.title,
      description: input.description,
      portalUrl: portalApplicationsUrl(),
      locale: recipient.locale,
      projectName
    });
    await emailService.sendEmail({ to: recipient.email, ...rendered });
  });
}

export function notifyAccountAccessChanged(input: {
  email: string;
  languagePreference?: string | null;
  blocked: boolean;
}): void {
  safeNotify('ACCOUNT_ACCESS_CHANGED', async () => {
    const projectName = await resolveProjectName();
    const locale = resolveLocale(input.languagePreference);
    const rendered = buildAccountAccessChangedEmail({
      recipient: input.email,
      blocked: input.blocked,
      loginUrl: loginUrl(),
      locale,
      projectName
    });
    await emailService.sendEmail({ to: input.email, ...rendered });
  });
}
