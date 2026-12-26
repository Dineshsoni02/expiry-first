import type { Day, Month, ReturnTerms } from './shared.ts';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const wholeRupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const longDay = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', dateStyle: 'full' });
const shortDay = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const dayWithYear = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', dateStyle: 'medium' });
const monthAndYear = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'short', year: 'numeric' });

export const money = (paise: number) => rupees.format(paise / 100);

/** For sums where nobody needs the paise. */
export const roundMoney = (paise: number) => wholeRupees.format(paise / 100);

// A calendar day has no time zone. Reading and writing it in UTC keeps the browser from shifting it.
export const formatDay = (day: Day) => dayWithYear.format(new Date(day));
export const formatShortDay = (day: Day) => shortDay.format(new Date(day));
export const formatLongDay = (day: Day) => longDay.format(new Date(day));
export const formatMonth = (month: Month) => monthAndYear.format(new Date(`${month}-01`));

/** An instant, as the clock in the shop shows it. */
export function formatTime(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(instant),
  );
}

export function count(number: number, one: string, many = `${one}s`): string {
  return `${number.toLocaleString('en-IN')} ${number === 1 ? one : many}`;
}

export const batches = (number: number) => count(number, 'batch', 'batches');
export const packs = (number: number) => count(number, 'pack');

/** For example "from 90 days before to 60 days after expiry". */
export function describeTerms({ opensAfterDays, closesAfterDays }: ReturnTerms): string {
  return `from ${distance(opensAfterDays)} to ${distance(closesAfterDays)} expiry`;
}

function distance(days: number): string {
  return `${count(Math.abs(days), 'day')} ${days < 0 ? 'before' : 'after'}`;
}
