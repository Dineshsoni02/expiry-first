import { type Day, type Month, addDays, daysBetween, lastDayOf } from './calendar.ts';

/** When a supplier takes stock back, in days from the last usable day. Negative means before expiry. */
export interface ReturnTerms {
  opensAfterDays: number;
  closesAfterDays: number;
}

export interface ReturnWindow {
  opensOn: Day;
  /** The last day on which the supplier still takes the stock back. */
  closesOn: Day;
  state: 'not_open' | 'open' | 'closed';
  /** Days from today until the window closes: 0 on the last day, negative once it has closed. */
  daysLeft: number;
}

export function returnWindow(expiryMonth: Month, terms: ReturnTerms, today: Day): ReturnWindow {
  const lastUsableDay = lastDayOf(expiryMonth);
  const opensOn = addDays(lastUsableDay, terms.opensAfterDays);
  const closesOn = addDays(lastUsableDay, terms.closesAfterDays);
  const state = today < opensOn ? 'not_open' : today > closesOn ? 'closed' : 'open';
  return { opensOn, closesOn, state, daysLeft: daysBetween(today, closesOn) };
}
