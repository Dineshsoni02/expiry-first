import { type Day, type Month, monthOf } from './calendar.ts';

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * A medicine may be used until the last day of the month printed on it, so it has expired once a later
 * month has begun in the shop. (Drugs Rules 1945, explanation to rule 96.)
 */
export function isExpired(expiryMonth: Month, today: Day): boolean {
  return expiryMonth < monthOf(today);
}

/**
 * Reads an expiry as it is printed on packs or left behind by a spreadsheet: 03/2027, 3/27, 2027-03,
 * Mar-27, MAR 2027. A spreadsheet turns 03/2027 into Mar-27 when it saves a CSV file.
 */
export function parseExpiry(text: string): Month | undefined {
  const value = text.trim().toLowerCase();

  const yearFirst = /^(20\d\d)[-/.](\d{1,2})$/.exec(value);
  if (yearFirst) return toMonth(Number(yearFirst[1]), Number(yearFirst[2]));

  const monthFirst = /^(\d{1,2})\s*[-/. ]\s*(20\d\d|\d\d)$/.exec(value);
  if (monthFirst) return toMonth(fullYear(monthFirst[2]), Number(monthFirst[1]));

  const named = /^([a-z]{3})[a-z]*\.?\s*[-/. ]?\s*(20\d\d|\d\d)$/.exec(value);
  if (named) return toMonth(fullYear(named[2]), MONTH_NAMES.indexOf(named[1] ?? '') + 1);

  return undefined;
}

/** The way packs show it: 03/2027. */
export function printExpiry(month: Month): string {
  const [year, monthNumber] = month.split('-');
  return `${monthNumber}/${year}`;
}

function fullYear(digits = ''): number {
  return digits.length === 2 ? 2000 + Number(digits) : Number(digits);
}

function toMonth(year: number, month: number): Month | undefined {
  if (month < 1 || month > 12) return undefined;
  return `${year}-${String(month).padStart(2, '0')}` as Month;
}
