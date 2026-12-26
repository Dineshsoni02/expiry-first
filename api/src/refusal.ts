import type { ErrorBody } from './types.ts';

type Details = Omit<ErrorBody['error'], 'code' | 'message'>;

/** A request that was understood but not carried out. Nothing was saved. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Details;

  constructor(status: number, code: string, message: string, details: Details = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFound(what: string): Refusal {
  return new Refusal(404, 'not_found', `This ${what} does not exist.`);
}
