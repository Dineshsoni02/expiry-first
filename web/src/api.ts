import type { ErrorBody } from './shared.ts';

/** Saving takes milliseconds. After this long something is wrong, and the staff should know. */
const ANSWER_WITHIN_MS = 10_000;

/** The server said no and gave a reason. Nothing was saved. */
export class Refused extends Error {
  readonly details: ErrorBody['error'];

  constructor(details: ErrorBody['error']) {
    super(details.message);
    this.details = details;
  }

  /** The message for one field of a form. */
  forField(name: string): string | undefined {
    return this.details.fields?.find(({ field }) => field === name)?.message;
  }
}

/**
 * No answer, or one from which nothing can be concluded. A request that was meant to save something may or
 * may not have done so.
 */
export class NoAnswer extends Error {
  constructor(
    reason = 'The server does not answer. Check that it is running and that this computer can reach it.',
  ) {
    super(reason);
  }
}

interface Options {
  body?: unknown;
  /** Makes it safe to send the request again. See transaction.ts in the API. */
  requestKey?: string;
}

async function send<T>(method: string, path: string, { body, requestKey }: Options = {}): Promise<T> {
  let status: number;
  let json: unknown;
  try {
    const response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(requestKey === undefined ? {} : { 'Idempotency-Key': requestKey }),
      },
      body: body === undefined ? null : JSON.stringify(body),
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    });
    status = response.status;
    json = await response.json();
  } catch {
    throw new NoAnswer();
  }
  if (status >= 500) throw new NoAnswer((json as Partial<ErrorBody>).error?.message);
  if (status >= 400) throw new Refused((json as ErrorBody).error);
  return json as T;
}

export const api = {
  get: <T>(path: string) => send<T>('GET', path),
  post: <T>(path: string, options?: Options) => send<T>('POST', path, options),
  put: <T>(path: string, options?: Options) => send<T>('PUT', path, options),
};

/**
 * A new key for one bill, delivery or return. crypto.randomUUID() would be shorter, but browsers only offer
 * it on https and localhost, and the second counter opens the app over plain http in the shop's network.
 */
export function newRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
