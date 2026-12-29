const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const parseAddresses = (value: string | undefined): string[] =>
  (value || '').split(/[;,]/).map(item => item.trim()).filter(Boolean);

export interface EmailRoutingResult {
  to: string[];
  redirected: boolean;
}

export interface EmailRoutingEnv {
  MAIL_FAKE_TO_ADDRESS?: string;
  EMAIL_SANDBOX_ALLOWLIST?: string;
}

/**
 * Routes outgoing email recipients, matching Circles' sandbox allowlist rules:
 * - Validates every recipient address before sending.
 * - Redirects to MAIL_FAKE_TO_ADDRESS unless every recipient is explicitly listed
 *   in EMAIL_SANDBOX_ALLOWLIST (exact case-insensitive match; no wildcards/domains).
 */
export function routeEmailRecipients(
  realTo: string | string[] | null | undefined,
  env: EmailRoutingEnv = process.env
): EmailRoutingResult {
  const input = Array.isArray(realTo) ? realTo : [realTo];
  const recipients = input.map(item => (typeof item === 'string' ? item.trim() : ''));
  if (!recipients.length || recipients.some(address => !EMAIL_REGEX.test(address))) {
    throw new Error('invalid_email_recipient');
  }
  const sandbox = parseAddresses(env.MAIL_FAKE_TO_ADDRESS);
  const allowed = new Set(parseAddresses(env.EMAIL_SANDBOX_ALLOWLIST).map(address => address.toLowerCase()));
  const exception = recipients.every(address => allowed.has(address.toLowerCase()));
  const redirected = sandbox.length > 0 && !exception;
  return {
    to: redirected ? sandbox : recipients,
    redirected
  };
}
