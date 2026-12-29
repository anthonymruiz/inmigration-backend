/**
 * Exponential-backoff retry helper for outbound adapter calls (mirrored from Circles).
 * Permanent HTTP 4xx errors (except 408 and 429) fail immediately without retrying.
 */
export class HttpAdapterError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly channel: string;
  readonly permanent: boolean;

  constructor({ status, body, channel }: { status: number; body?: unknown; channel: string }) {
    super(`http_${channel}_${status}`);
    this.name = 'HttpAdapterError';
    this.status = status;
    this.body = body;
    this.channel = channel;
    this.permanent = isPermanentStatus(status);
  }
}

export function isPermanentStatus(status: unknown): boolean {
  if (typeof status !== 'number') return false;
  if (status >= 500) return false;
  if (status === 408 || status === 429) return false;
  return status >= 400 && status < 500;
}

export interface RetryOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  onAttemptFailure?: ((error: unknown, attempt: number) => void) | null;
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const initialDelayMs = options.initialDelayMs ?? 1000;
  const onAttemptFailure = options.onAttemptFailure ?? null;
  let attempt = 0;

  while (true) {
    attempt += 1;
    try {
      return await fn();
    } catch (error) {
      if (onAttemptFailure) {
        try {
          onAttemptFailure(error, attempt);
        } catch {
          // Swallow callback errors so retry behavior stays deterministic.
        }
      }
      if (error instanceof HttpAdapterError && error.permanent) throw error;
      if (attempt >= maxAttempts) throw error;
      const delay = initialDelayMs * Math.pow(2, attempt - 1);
      if (delay > 0) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
}
