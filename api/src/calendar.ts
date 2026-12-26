/** A calendar day in the shop, for example "2026-12-26". Days sort and compare as text. */
export type Day = `${number}-${number}-${number}`;

/** A calendar month, for example "2027-03". Months sort and compare as text. */
export type Month = `${number}-${number}`;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The day it is in the shop at this instant, whatever the time zone of the computer. */
export function shopDay(instant: Date, timeZone: string): Day {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}` as Day;
}

export function monthOf(day: Day): Month {
  return day.slice(0, 7) as Month;
}

export function addDays(day: Day, days: number): Day {
  return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10) as Day;
}

export function daysBetween(from: Day, to: Day): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

export function addMonths(month: Month, months: number): Month {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1 + months)).toISOString().slice(0, 7) as Month;
}

export function lastDayOf(month: Month): Day {
  return addDays(`${addMonths(month, 1)}-01` as Day, -1);
}

export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** An instant, together with the day it falls on in the shop. */
export interface Moment {
  at: Date;
  today: Day;
}

export function momentAt(at: Date, timeZone: string): Moment {
  return { at, today: shopDay(at, timeZone) };
}
