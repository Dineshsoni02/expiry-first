import { expect, test } from 'vitest';
import { addDays, addMonths, daysBetween, isTimeZone, lastDayOf, shopDay } from '../src/calendar.ts';

test('the day in the shop does not depend on the time zone of the computer', () => {
  // vitest.config.ts runs the tests in Los Angeles, where it is still 30 March at both instants.
  expect(new Date('2027-03-31T00:30:00Z').getDate()).toBe(30);

  expect(shopDay(new Date('2027-03-31T18:29:59Z'), 'Asia/Kolkata')).toBe('2027-03-31');
  expect(shopDay(new Date('2027-03-31T18:30:00Z'), 'Asia/Kolkata')).toBe('2027-04-01');
});

test('months have the right last day, also in leap years', () => {
  expect(lastDayOf('2027-02')).toBe('2027-02-28');
  expect(lastDayOf('2028-02')).toBe('2028-02-29');
  expect(lastDayOf('2026-12')).toBe('2026-12-31');
});

test('days and months are counted across the end of a year', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  expect(addMonths('2026-12', 1)).toBe('2027-01');
  expect(addMonths('2027-01', -13)).toBe('2025-12');
  expect(daysBetween('2026-12-26', '2027-01-02')).toBe(7);
});

test('a time zone that does not exist is recognized', () => {
  expect(isTimeZone('Asia/Kolkata')).toBe(true);
  expect(isTimeZone('Asia/Nowhere')).toBe(false);
});
