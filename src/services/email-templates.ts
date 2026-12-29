import { intlLocaleFor, resolveLocale, translate } from '../langs/i18n.js';
import type { SupportedLanguage } from '../langs/i18n.js';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  locale: SupportedLanguage;
  headers: Record<string, string>;
}

interface DetailRow {
  label: string;
  value: string;
}

interface LayoutOptions {
  locale: SupportedLanguage;
  projectName: string;
  badge: string;
  subject: string;
  title: string;
  body: string;
  recipient: string;
  highlightCode?: string;
  rows?: DetailRow[];
  note?: string;
  extraParagraph?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  disclaimer?: string;
  traceId: string;
  accentColor?: string;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatEmailMoney(amountCents: number, currency: string, locale: unknown): string {
  return new Intl.NumberFormat(intlLocaleFor(locale), {
    style: 'currency',
    currency: currency.toUpperCase()
  }).format(amountCents / 100);
}

export function formatEmailDate(date: Date, locale: unknown, includeTime = true): string {
  return new Intl.DateTimeFormat(
    intlLocaleFor(locale),
    includeTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }
  ).format(date);
}

function renderLayout(options: LayoutOptions): RenderedEmail {
  const {
    locale,
    projectName,
    badge,
    subject,
    title,
    body,
    recipient,
    highlightCode,
    rows = [],
    note,
    extraParagraph,
    ctaLabel,
    ctaUrl,
    disclaimer,
    traceId,
    accentColor = '#173f36'
  } = options;

  const codeBlock = highlightCode
    ? `<div style="margin:0 0 22px;padding:18px 20px;background:#f6f9f5;border:1px solid #dbe7dc;border-radius:10px;text-align:center"><span style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:800;letter-spacing:0.28em;color:${accentColor}">${escapeHtml(highlightCode)}</span></div>`
    : '';

  const detailsBlock = rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;background:#f6f9f5;border:1px solid #dbe7dc;border-radius:10px"><tr><td style="padding:14px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows
        .map(
          (row, index) =>
            `<tr><th align="left" valign="top" style="padding:7px 12px 7px 0;font-size:12px;font-weight:700;color:#55635b;${index > 0 ? 'border-top:1px solid #e4ece5;' : ''}width:40%">${escapeHtml(row.label)}</th><td valign="top" style="padding:7px 0;font-size:13px;color:#202923;${index > 0 ? 'border-top:1px solid #e4ece5;' : ''}white-space:pre-line">${escapeHtml(row.value)}</td></tr>`
        )
        .join('')}</table></td></tr></table>`
    : '';

  const noteBlock = note
    ? `<div style="margin:0 0 18px;padding:12px 15px;background:#fffaf0;border:1px solid #ead7a6;border-radius:8px;font-size:13px;line-height:1.55;color:#604715">${escapeHtml(note)}</div>`
    : '';

  const extraBlock = extraParagraph
    ? `<p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#415048">${escapeHtml(extraParagraph)}</p>`
    : '';

  const ctaBlock = ctaLabel && ctaUrl
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 18px"><tr><td align="center"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:13px 28px;border-radius:6px;background:${accentColor};color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;letter-spacing:0.03em">${escapeHtml(ctaLabel)}</a></td></tr></table><p style="margin:0 0 6px;font-size:11px;color:#6b776f;text-align:center">${escapeHtml(translate('emailTroubleWithButton', {}, locale))}</p><p style="margin:0 0 20px;padding:9px 12px;background:#f4f6f4;border:1px solid #e0e6e1;border-radius:6px;font-size:11px;color:#334138;word-break:break-all;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"><a href="${escapeHtml(ctaUrl)}" style="color:${accentColor};text-decoration:none">${escapeHtml(ctaUrl)}</a></p>`
    : '';

  const disclaimerBlock = disclaimer
    ? `<p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#68746c">${escapeHtml(disclaimer)}</p>`
    : '';

  const html = `<!doctype html>
<html lang="${locale}" dir="ltr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3eee4;font-family:Arial,Helvetica,sans-serif;color:#202923">
<div style="display:none!important;visibility:hidden;max-height:0;max-width:0;overflow:hidden;opacity:0">${escapeHtml(body)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3eee4;padding:28px 14px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px">
<tr><td style="padding:0 4px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="left" style="font-size:12px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#a55234">${escapeHtml(projectName)}</td>
<td align="right"><span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#e4ece5;color:${accentColor};font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase">${escapeHtml(badge)}</span></td>
</tr></table>
</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e4e8e3;border-radius:12px;overflow:hidden">
<div style="height:5px;background:${accentColor}"></div>
<div style="padding:28px 30px">
<h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:24px;line-height:1.25;color:${accentColor}">${escapeHtml(title)}</h1>
<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334138">${escapeHtml(body)}</p>
${codeBlock}${detailsBlock}${extraBlock}${noteBlock}${ctaBlock}${disclaimerBlock}
</div>
</td></tr>
<tr><td style="padding:14px 8px 0;text-align:center;font-size:11px;line-height:1.55;color:#6f7b73">
<p style="margin:0 0 4px">${escapeHtml(translate('emailSentTo', { recipient }, locale))}</p>
<p style="margin:0">${escapeHtml(translate('emailFooterDisclaimer', { projectName }, locale))}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const textLines = [
    projectName.toUpperCase(),
    '',
    title,
    '',
    body,
    ...(highlightCode ? ['', highlightCode] : []),
    ...(rows.length ? ['', ...rows.map(row => `${row.label}: ${row.value}`)] : []),
    ...(extraParagraph ? ['', extraParagraph] : []),
    ...(note ? ['', note] : []),
    ...(ctaUrl ? ['', `${ctaLabel ? `${ctaLabel}: ` : ''}${ctaUrl}`] : []),
    ...(disclaimer ? ['', disclaimer] : []),
    '',
    translate('emailSentTo', { recipient }, locale),
    translate('emailFooterDisclaimer', { projectName }, locale)
  ];

  return {
    subject,
    html,
    text: textLines.join('\n'),
    locale,
    headers: {
      'X-Trace-Id': traceId,
      'X-Language': locale
    }
  };
}

function defaultProjectName(projectName?: string): string {
  return projectName?.trim() || 'Work Visa Connect';
}

export function buildOtpEmail(input: {
  recipient: string;
  code: string;
  expiryMinutes: number;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailOtpBadge', {}, locale),
    subject: translate('emailOtpSubject', { projectName }, locale),
    title: translate('emailOtpTitle', {}, locale),
    body: translate('emailOtpBody', {}, locale),
    highlightCode: input.code,
    extraParagraph: translate('emailOtpExpiry', { minutes: input.expiryMinutes }, locale),
    disclaimer: translate('emailOtpIgnore', {}, locale),
    recipient: input.recipient,
    traceId: input.traceId || `otp-${Date.now()}`
  });
}

export function buildPasswordResetEmail(input: {
  recipient: string;
  resetUrl: string;
  expiryMinutes?: number;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  const expiryMinutes = input.expiryMinutes ?? 15;
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailPasswordResetBadge', {}, locale),
    subject: translate('emailPasswordResetSubject', { projectName }, locale),
    title: translate('emailPasswordResetTitle', {}, locale),
    body: translate('emailPasswordResetBody', {}, locale),
    extraParagraph: translate('emailPasswordResetExpiry', { minutes: expiryMinutes }, locale),
    ctaLabel: translate('emailPasswordResetCta', {}, locale),
    ctaUrl: input.resetUrl,
    disclaimer: translate('emailPasswordResetIgnore', {}, locale),
    recipient: input.recipient,
    traceId: input.traceId || `password-reset-${Date.now()}`
  });
}

export function buildPasswordChangedEmail(input: {
  recipient: string;
  loginUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailPasswordChangedBadge', {}, locale),
    subject: translate('emailPasswordChangedSubject', { projectName }, locale),
    title: translate('emailPasswordChangedTitle', {}, locale),
    body: translate('emailPasswordChangedBody', {}, locale),
    note: translate('emailPasswordChangedWarning', {}, locale),
    ctaLabel: translate('emailSignIn', {}, locale),
    ctaUrl: input.loginUrl,
    recipient: input.recipient,
    traceId: input.traceId || `password-changed-${Date.now()}`
  });
}

export function buildWelcomeEmail(input: {
  recipient: string;
  username: string;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailWelcomeBadge', {}, locale),
    subject: translate('emailWelcomeSubject', { projectName }, locale),
    title: translate('emailWelcomeTitle', { username: input.username }, locale),
    body: translate('emailWelcomeBody', { projectName }, locale),
    ctaLabel: translate('emailWelcomeCta', {}, locale),
    ctaUrl: input.portalUrl,
    recipient: input.recipient,
    traceId: input.traceId || `welcome-${Date.now()}`
  });
}

export function buildPaymentConfirmedEmail(input: {
  recipient: string;
  applicationNumber: string;
  destination: string;
  program: string;
  amount: number;
  currency: string;
  paidAt: Date;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailPaymentConfirmedBadge', {}, locale),
    subject: translate('emailPaymentConfirmedSubject', { projectName, applicationNumber: input.applicationNumber }, locale),
    title: translate('emailPaymentConfirmedTitle', {}, locale),
    body: translate('emailPaymentConfirmedBody', {}, locale),
    rows: [
      { label: translate('emailLabelApplication', {}, locale), value: input.applicationNumber },
      { label: translate('emailLabelDestination', {}, locale), value: input.destination },
      { label: translate('emailLabelProgram', {}, locale), value: input.program },
      { label: translate('emailLabelAmount', {}, locale), value: formatEmailMoney(input.amount, input.currency, locale) },
      { label: translate('emailLabelDate', {}, locale), value: formatEmailDate(input.paidAt, locale) }
    ],
    extraParagraph: translate('emailPaymentConfirmedNextSteps', {}, locale),
    ctaLabel: translate('emailOpenPortal', {}, locale),
    ctaUrl: input.portalUrl,
    disclaimer: translate('emailPaymentConfirmedDisclaimer', {}, locale),
    recipient: input.recipient,
    traceId: input.traceId || `payment-confirmed-${Date.now()}`
  });
}

export function buildPaymentRefundedEmail(input: {
  recipient: string;
  applicationNumber: string;
  refundedAmount: number;
  currency: string;
  refundedAt: Date;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailPaymentRefundedBadge', {}, locale),
    subject: translate('emailPaymentRefundedSubject', { projectName, applicationNumber: input.applicationNumber }, locale),
    title: translate('emailPaymentRefundedTitle', {}, locale),
    body: translate('emailPaymentRefundedBody', {}, locale),
    rows: [
      { label: translate('emailLabelApplication', {}, locale), value: input.applicationNumber },
      {
        label: translate('emailLabelRefundedAmount', {}, locale),
        value: formatEmailMoney(input.refundedAmount, input.currency, locale)
      },
      { label: translate('emailLabelDate', {}, locale), value: formatEmailDate(input.refundedAt, locale) }
    ],
    ctaLabel: translate('emailOpenPortal', {}, locale),
    ctaUrl: input.portalUrl,
    recipient: input.recipient,
    traceId: input.traceId || `payment-refunded-${Date.now()}`
  });
}

export function buildApplicationSubmittedEmail(input: {
  recipient: string;
  applicationNumber: string;
  destination: string;
  program: string;
  paymentExpiresAt: Date | null;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  const rows: DetailRow[] = [
    { label: translate('emailLabelApplication', {}, locale), value: input.applicationNumber },
    { label: translate('emailLabelDestination', {}, locale), value: input.destination },
    { label: translate('emailLabelProgram', {}, locale), value: input.program }
  ];
  if (input.paymentExpiresAt) {
    rows.push({
      label: translate('emailLabelDeadline', {}, locale),
      value: formatEmailDate(input.paymentExpiresAt, locale, false)
    });
  }
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailAppSubmittedBadge', {}, locale),
    subject: translate('emailAppSubmittedSubject', { projectName, applicationNumber: input.applicationNumber }, locale),
    title: translate('emailAppSubmittedTitle', {}, locale),
    body: translate('emailAppSubmittedBody', {}, locale),
    rows,
    extraParagraph: translate('emailAppSubmittedNextSteps', {}, locale),
    ctaLabel: translate('emailAppSubmittedCta', {}, locale),
    ctaUrl: input.portalUrl,
    recipient: input.recipient,
    traceId: input.traceId || `application-submitted-${Date.now()}`
  });
}

export function buildApplicationExpiredEmail(input: {
  recipient: string;
  applicationNumber: string;
  destination: string;
  program: string;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailAppExpiredBadge', {}, locale),
    subject: translate('emailAppExpiredSubject', { projectName, applicationNumber: input.applicationNumber }, locale),
    title: translate('emailAppExpiredTitle', {}, locale),
    body: translate('emailAppExpiredBody', {}, locale),
    rows: [
      { label: translate('emailLabelApplication', {}, locale), value: input.applicationNumber },
      { label: translate('emailLabelDestination', {}, locale), value: input.destination },
      { label: translate('emailLabelProgram', {}, locale), value: input.program }
    ],
    extraParagraph: translate('emailAppExpiredNextSteps', {}, locale),
    ctaLabel: translate('emailOpenPortal', {}, locale),
    ctaUrl: input.portalUrl,
    recipient: input.recipient,
    traceId: input.traceId || `application-expired-${Date.now()}`
  });
}

const STATUS_LABEL_KEYS: Record<string, string> = {
  in_review: 'statusInReview',
  needs_attention: 'statusNeedsAttention',
  approved: 'statusApproved',
  rejected: 'statusRejected',
  pending_payment: 'statusPendingPayment',
  pending: 'statusPending',
  cancelled: 'statusCancelled'
};

export function buildApplicationStatusChangedEmail(input: {
  recipient: string;
  applicationNumber: string;
  status: string;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  const statusLabel = translate(STATUS_LABEL_KEYS[input.status] || 'statusInReview', {}, locale);
  const extraParagraph = input.status === 'needs_attention'
    ? translate('emailStatusChangedNeedsAttention', {}, locale)
    : input.status === 'approved'
      ? translate('emailStatusChangedApproved', {}, locale)
      : input.status === 'rejected'
        ? translate('emailStatusChangedRejected', {}, locale)
        : undefined;
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailStatusChangedBadge', {}, locale),
    subject: translate('emailStatusChangedSubject', { projectName, applicationNumber: input.applicationNumber }, locale),
    title: translate('emailStatusChangedTitle', {}, locale),
    body: translate('emailStatusChangedBody', { applicationNumber: input.applicationNumber }, locale),
    rows: [
      { label: translate('emailLabelApplication', {}, locale), value: input.applicationNumber },
      { label: translate('emailLabelStatus', {}, locale), value: statusLabel }
    ],
    extraParagraph,
    ctaLabel: translate('emailOpenPortal', {}, locale),
    ctaUrl: input.portalUrl,
    accentColor: input.status === 'needs_attention' ? '#a55234' : '#173f36',
    recipient: input.recipient,
    traceId: input.traceId || `status-changed-${Date.now()}`
  });
}

export function buildNewCaseMessageEmail(input: {
  recipient: string;
  applicationNumber: string;
  messagePreview: string;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  const preview = input.messagePreview.trim().length > 500
    ? `${input.messagePreview.trim().slice(0, 497)}…`
    : input.messagePreview.trim();
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailNewMessageBadge', {}, locale),
    subject: translate('emailNewMessageSubject', { projectName, applicationNumber: input.applicationNumber }, locale),
    title: translate('emailNewMessageTitle', {}, locale),
    body: translate('emailNewMessageBody', { applicationNumber: input.applicationNumber }, locale),
    rows: [
      { label: translate('emailLabelApplication', {}, locale), value: input.applicationNumber },
      { label: translate('emailLabelMessage', {}, locale), value: preview }
    ],
    ctaLabel: translate('emailNewMessageCta', {}, locale),
    ctaUrl: input.portalUrl,
    recipient: input.recipient,
    traceId: input.traceId || `case-message-${Date.now()}`
  });
}

export function buildAppointmentEmail(input: {
  recipient: string;
  applicationNumber: string;
  scheduledAt: Date;
  notes?: string | null;
  rescheduled: boolean;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  const rows: DetailRow[] = [
    { label: translate('emailLabelApplication', {}, locale), value: input.applicationNumber },
    { label: translate('emailLabelDate', {}, locale), value: formatEmailDate(input.scheduledAt, locale) }
  ];
  if (input.notes?.trim()) {
    rows.push({ label: translate('emailLabelNotes', {}, locale), value: input.notes.trim() });
  }
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailAppointmentBadge', {}, locale),
    subject: translate(
      input.rescheduled ? 'emailAppointmentSubjectRescheduled' : 'emailAppointmentSubjectScheduled',
      { projectName, applicationNumber: input.applicationNumber },
      locale
    ),
    title: translate(
      input.rescheduled ? 'emailAppointmentTitleRescheduled' : 'emailAppointmentTitleScheduled',
      {},
      locale
    ),
    body: translate(
      input.rescheduled ? 'emailAppointmentBodyRescheduled' : 'emailAppointmentBodyScheduled',
      { applicationNumber: input.applicationNumber },
      locale
    ),
    rows,
    ctaLabel: translate('emailOpenPortal', {}, locale),
    ctaUrl: input.portalUrl,
    recipient: input.recipient,
    traceId: input.traceId || `appointment-${Date.now()}`
  });
}

export function buildRequirementAddedEmail(input: {
  recipient: string;
  applicationNumber: string;
  title: string;
  description?: string | null;
  portalUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  const rows: DetailRow[] = [
    { label: translate('emailLabelApplication', {}, locale), value: input.applicationNumber },
    { label: translate('emailLabelRequirement', {}, locale), value: input.title }
  ];
  if (input.description?.trim()) {
    rows.push({ label: translate('emailLabelDetails', {}, locale), value: input.description.trim() });
  }
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailRequirementBadge', {}, locale),
    subject: translate('emailRequirementSubject', { projectName, applicationNumber: input.applicationNumber }, locale),
    title: translate('emailRequirementTitle', {}, locale),
    body: translate('emailRequirementBody', { applicationNumber: input.applicationNumber }, locale),
    rows,
    ctaLabel: translate('emailOpenPortal', {}, locale),
    ctaUrl: input.portalUrl,
    accentColor: '#a55234',
    recipient: input.recipient,
    traceId: input.traceId || `requirement-${Date.now()}`
  });
}

export function buildAccountAccessChangedEmail(input: {
  recipient: string;
  blocked: boolean;
  loginUrl: string;
  locale?: unknown;
  projectName?: string;
  traceId?: string;
}): RenderedEmail {
  const locale = resolveLocale(input.locale);
  const projectName = defaultProjectName(input.projectName);
  return renderLayout({
    locale,
    projectName,
    badge: translate('emailAccessBadge', {}, locale),
    subject: translate(
      input.blocked ? 'emailAccessBlockedSubject' : 'emailAccessUnblockedSubject',
      { projectName },
      locale
    ),
    title: translate(
      input.blocked ? 'emailAccessBlockedTitle' : 'emailAccessUnblockedTitle',
      {},
      locale
    ),
    body: translate(
      input.blocked ? 'emailAccessBlockedBody' : 'emailAccessUnblockedBody',
      { projectName },
      locale
    ),
    ctaLabel: input.blocked ? undefined : translate('emailSignIn', {}, locale),
    ctaUrl: input.blocked ? undefined : input.loginUrl,
    accentColor: input.blocked ? '#a55234' : '#173f36',
    recipient: input.recipient,
    traceId: input.traceId || `access-changed-${Date.now()}`
  });
}
