/**
 * Shared HTTP helpers for Wikimedia APIs.
 *
 * Wikimedia's User-Agent policy requires a descriptive agent with a URL or
 * contact address; generic agents get throttled with HTTP 429.
 * See https://meta.wikimedia.org/wiki/User-Agent_policy
 */
export const WIKIPEDIA_USER_AGENT =
  process.env.WIKIPEDIA_USER_AGENT || 'Taxonomystery/1.0 (https://www.taxonomystery.com)';

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

/**
 * fetch() with the Wikimedia User-Agent, retrying network errors, 429s and 5xx
 * responses with exponential backoff (honouring Retry-After when present).
 */
export async function wikiFetch(
  url: string,
  init: RequestInit = {},
  maxAttempts = 4
): Promise<Response> {
  const headers = { 'User-Agent': WIKIPEDIA_USER_AGENT, Accept: 'application/json', ...init.headers };
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(url, { ...init, headers });
      if (!RETRYABLE_STATUSES.has(response.status) || attempt === maxAttempts) {
        return response;
      }
      await delay(retryDelayMs(attempt, response.headers.get('retry-after')));
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts) break;
      await delay(retryDelayMs(attempt, null));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Wikipedia request failed');
}

function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds, 30) * 1000;
  }
  return 1000 * 2 ** (attempt - 1);
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
