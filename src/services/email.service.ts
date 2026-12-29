import nodemailer from 'nodemailer';
import { ENV } from '../config/env.js';
import { resolveLocale } from '../langs/i18n.js';
import type { SupportedLanguage } from '../langs/i18n.js';
import { routeEmailRecipients } from './email-routing.js';
import { HttpAdapterError, withRetry } from './retry.js';

const URL_GRAPH_AUTH_BASE = 'https://login.microsoftonline.com';
const URL_GRAPH_API_BASE = 'https://graph.microsoft.com/v1.0';

export class EmailConfigurationError extends Error {}
export class EmailDeliveryError extends Error {}

export interface EmailSendInput {
  to: string | string[];
  bcc?: string | string[];
  subject: string;
  html?: string;
  text: string;
  locale?: unknown;
  traceId?: string;
  fromAddress?: string;
  fromName?: string;
  headers?: Record<string, string>;
  /**
   * When true, missing SMTP/Graph config in development logs the message and
   * returns dry_run=true instead of throwing. Callers that require real
   * delivery tracking (like payment receipts) can pass false.
   */
  allowUnconfiguredLogInDev?: boolean;
}

export interface EmailSendResult {
  ok: true;
  provider: 'smtp' | 'graph' | 'log';
  dryRun: boolean;
  redirected: boolean;
  locale: SupportedLanguage;
  traceId: string;
}

export interface EmailServiceDeps {
  fetchImpl?: typeof fetch;
  createTransport?: typeof nodemailer.createTransport;
  getEnv?: () => typeof ENV;
  log?: (message: string) => void;
}

let cachedGraphToken: string | null = null;
let cachedGraphTokenExpiresAt = 0;
let pendingTokenPromise: Promise<string> | null = null;
let deliveryChain: Promise<void> = Promise.resolve();

export function resetGraphTokenCache(): void {
  cachedGraphToken = null;
  cachedGraphTokenExpiresAt = 0;
  pendingTokenPromise = null;
}

function isDryRun(env: typeof ENV): boolean {
  return (process.env.EMAIL_DRY_RUN ?? String(env.emailDryRun)).trim().toLowerCase() === 'true';
}

function getProvider(env: typeof ENV): 'smtp' | 'graph' | 'log' {
  const raw = (process.env.EMAIL_PROVIDER ?? env.emailProvider).trim().toLowerCase();
  if (raw === 'graph') return 'graph';
  if (raw === 'log') return 'log';
  return 'smtp';
}

function readSmtpConfig(env: typeof ENV) {
  const host = (process.env.SMTP_HOST ?? env.smtpHost).trim();
  const portRaw = process.env.SMTP_PORT !== undefined ? Number(process.env.SMTP_PORT) : env.smtpPort;
  const port = Number.isInteger(portRaw) && portRaw >= 1 && portRaw <= 65535 ? portRaw : 587;
  const secureEnv = (process.env.SMTP_SECURE ?? '').trim().toLowerCase();
  const secure = secureEnv === 'true' ? true : secureEnv === 'false' ? false : env.smtpSecure || port === 465;
  const user = (process.env.SMTP_USER ?? env.smtpUser).trim();
  const pass = process.env.SMTP_PASS ?? env.smtpPass;
  const fromAddress = (
    process.env.EMAIL_FROM_ADDRESS
    || process.env.SMTP_FROM
    || env.emailFromAddress
    || user
  ).trim();
  const fromName = (process.env.EMAIL_FROM_NAME || env.emailFromName || 'Work Visa Connect').trim();
  return { host, port, secure, user, pass, fromAddress, fromName };
}

function readGraphConfig(env: typeof ENV) {
  return {
    tenantId: (process.env.AZURE_TENANT_ID ?? env.azureTenantId).trim(),
    clientId: (process.env.AZURE_CLIENT_ID ?? env.azureClientId).trim(),
    clientSecret: process.env.AZURE_CLIENT_SECRET ?? env.azureClientSecret,
    fromAddress: (
      process.env.EMAIL_FROM_ADDRESS
      || process.env.SMTP_FROM
      || env.emailFromAddress
      || env.smtpUser
    ).trim()
  };
}

export function isEmailConfigured(env: typeof ENV = ENV): boolean {
  const provider = getProvider(env);
  if (provider === 'log') return true;
  if (provider === 'graph') {
    const graph = readGraphConfig(env);
    return Boolean(graph.tenantId && graph.clientId && graph.clientSecret && graph.fromAddress);
  }
  const smtp = readSmtpConfig(env);
  return Boolean(smtp.host && smtp.fromAddress);
}

async function getGraphAccessToken(
  graph: { tenantId: string; clientId: string; clientSecret: string },
  fetchImpl: typeof fetch
): Promise<string> {
  if (cachedGraphToken && Date.now() < cachedGraphTokenExpiresAt) {
    return cachedGraphToken;
  }
  if (pendingTokenPromise) return pendingTokenPromise;

  pendingTokenPromise = (async () => {
    try {
      if (!graph.tenantId || !graph.clientId || !graph.clientSecret) {
        throw new EmailConfigurationError(
          'graph_api_misconfigured: set AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET'
        );
      }
      const tokenUrl = `${URL_GRAPH_AUTH_BASE}/${encodeURIComponent(graph.tenantId)}/oauth2/v2.0/token`;
      const body = new URLSearchParams({
        client_id: graph.clientId,
        client_secret: graph.clientSecret,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials'
      });
      const response = await fetchImpl(tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      if (!response.ok) {
        const errText = await response.text();
        throw new HttpAdapterError({ status: response.status, body: errText, channel: 'email_graph_auth' });
      }
      const data = await response.json() as { access_token?: string; expires_in?: number };
      if (!data.access_token || !Number.isFinite(data.expires_in)) {
        throw new EmailDeliveryError('Invalid Microsoft Graph OAuth response');
      }
      cachedGraphToken = data.access_token;
      cachedGraphTokenExpiresAt = Date.now() + Math.max(0, (data.expires_in as number) - 300) * 1000;
      return cachedGraphToken;
    } finally {
      pendingTokenPromise = null;
    }
  })();

  return pendingTokenPromise;
}

function formatFromHeader(fromName: string, fromAddress: string): string {
  const safeName = fromName.replace(/[\r\n"]/g, '').trim();
  return safeName ? `"${safeName}" <${fromAddress}>` : fromAddress;
}

export function createEmailService(deps: EmailServiceDeps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const createTransport = deps.createTransport ?? nodemailer.createTransport;
  const getEnv = deps.getEnv ?? (() => ENV);
  const log = deps.log ?? ((message: string) => console.log(message));

  async function deliverSmtp(
    input: EmailSendInput,
    toAddresses: string[],
    bccAddresses: string[],
    subject: string,
    headers: Record<string, string>,
    env: typeof ENV
  ): Promise<void> {
    const smtp = readSmtpConfig(env);
    const fromAddress = (input.fromAddress || smtp.fromAddress).trim();
    const fromName = (input.fromName || smtp.fromName).trim();
    if (!smtp.host || !fromAddress) {
      throw new EmailConfigurationError(
        'SMTP is not configured: set SMTP_HOST and EMAIL_FROM_ADDRESS (or SMTP_FROM / SMTP_USER)'
      );
    }
    const transporter = createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined
    });
    await transporter.sendMail({
      from: formatFromHeader(fromName, fromAddress),
      to: toAddresses.join(', '),
      bcc: bccAddresses.length ? bccAddresses.join(', ') : undefined,
      subject,
      text: input.text,
      html: input.html,
      headers
    });
  }

  async function deliverGraph(
    input: EmailSendInput,
    toAddresses: string[],
    bccAddresses: string[],
    subject: string,
    headers: Record<string, string>,
    env: typeof ENV
  ): Promise<void> {
    const graph = readGraphConfig(env);
    const fromAddress = (input.fromAddress || graph.fromAddress).trim();
    if (!fromAddress) {
      throw new EmailConfigurationError('graph_api_misconfigured: set EMAIL_FROM_ADDRESS');
    }
    const token = await getGraphAccessToken(graph, fetchImpl);
    const sendMailUrl = `${URL_GRAPH_API_BASE}/users/${encodeURIComponent(fromAddress)}/sendMail`;
    const internetMessageHeaders = Object.entries(headers).map(([name, value]) => ({
      name: name.startsWith('X-') ? name : `X-${name}`,
      value
    }));
    const response = await fetchImpl(sendMailUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: {
          subject,
          body: {
            contentType: input.html ? 'HTML' : 'Text',
            content: input.html || input.text
          },
          toRecipients: toAddresses.map(address => ({ emailAddress: { address } })),
          ...(bccAddresses.length
            ? { bccRecipients: bccAddresses.map(address => ({ emailAddress: { address } })) }
            : {}),
          internetMessageHeaders
        },
        saveToSentItems: false
      })
    });
    if (response.status === 401) {
      resetGraphTokenCache();
    }
    if (!response.ok) {
      const errText = await response.text();
      throw new HttpAdapterError({ status: response.status, body: errText, channel: 'email_graph' });
    }
  }

  async function sendEmail(input: EmailSendInput): Promise<EmailSendResult> {
    const env = getEnv();
    const locale = resolveLocale(input.locale);
    const traceId = input.traceId || `mail-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const provider = getProvider(env);
    const realToAddresses = Array.isArray(input.to) ? input.to : [input.to];
    const realBccAddresses = input.bcc === undefined
      ? []
      : Array.isArray(input.bcc) ? input.bcc : [input.bcc];
    if (!realToAddresses.length) throw new Error('invalid_email_recipient');
    const allRouting = routeEmailRecipients([...realToAddresses, ...realBccAddresses], {
      MAIL_FAKE_TO_ADDRESS: process.env.MAIL_FAKE_TO_ADDRESS ?? env.mailFakeToAddress,
      EMAIL_SANDBOX_ALLOWLIST: process.env.EMAIL_SANDBOX_ALLOWLIST ?? env.emailSandboxAllowlist
    });
    const toAddresses = allRouting.redirected
      ? allRouting.to
      : allRouting.to.slice(0, realToAddresses.length);
    const bccAddresses = allRouting.redirected
      ? []
      : allRouting.to.slice(realToAddresses.length);
    const realToLabel = Array.isArray(input.to) ? input.to.join(',') : input.to;
    const subject = allRouting.redirected ? `[SANDBOX → ${realToLabel}] ${input.subject}` : input.subject;
    const headers: Record<string, string> = {
      'X-Trace-Id': traceId,
      'X-Language': locale,
      ...(input.headers || {})
    };

    if (isDryRun(env) || provider === 'log') {
      log(
        `[email:dry-run] ${toAddresses.join(',')} | lang=${locale} | subj="${subject}" | trace=${traceId}`
      );
      return {
        ok: true,
        provider: isDryRun(env) ? provider : 'log',
        dryRun: true,
        redirected: allRouting.redirected,
        locale,
        traceId
      };
    }

    const configured = isEmailConfigured(env);
    if (!configured) {
      if (env.nodeEnv === 'development' && input.allowUnconfiguredLogInDev !== false) {
        log(
          `[email:log] ${toAddresses.join(',')} | lang=${locale} | subj="${subject}" | trace=${traceId}`
        );
        return {
          ok: true,
          provider: 'log',
          dryRun: true,
          redirected: allRouting.redirected,
          locale,
          traceId
        };
      }
      throw new EmailConfigurationError(
        provider === 'graph'
          ? 'Email delivery via Graph requires AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET and EMAIL_FROM_ADDRESS'
          : 'Email delivery requires SMTP_HOST and EMAIL_FROM_ADDRESS (or SMTP_FROM / SMTP_USER)'
      );
    }

    const maxAttempts = env.emailDispatchMaxAttempts;
    const initialDelayMs = env.emailDispatchBackoffMs;
    const execute = async () => {
      await withRetry(
        () => provider === 'graph'
          ? deliverGraph(input, toAddresses, bccAddresses, subject, headers, env)
          : deliverSmtp(input, toAddresses, bccAddresses, subject, headers, env),
        { maxAttempts, initialDelayMs }
      );
    };

    await new Promise<void>((resolve, reject) => {
      deliveryChain = deliveryChain.then(async () => {
        try {
          await execute();
          resolve();
        } catch (error) {
          reject(error);
        } finally {
          if (provider === 'graph') {
            await new Promise(timer => setTimeout(timer, 250));
          }
        }
      });
    });

    log(`[email:${provider}] sent trace=${traceId} lang=${locale} to=${toAddresses.join(',')}`);
    return {
      ok: true,
      provider,
      dryRun: false,
      redirected: allRouting.redirected,
      locale,
      traceId
    };
  }

  return { sendEmail };
}

export const emailService = createEmailService();
