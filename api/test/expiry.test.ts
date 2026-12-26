import { describe, expect, test } from 'vitest';
import { shopDay } from '../src/calendar.ts';
import { isExpired, parseExpiry } from '../src/expiry.ts';

test('a batch with expiry 03/2027 can be used until the end of March in the shop', () => {
  const lastSecond = shopDay(new Date('2027-03-31T23:59:59+05:30'), 'Asia/Kolkata');
  const nextSecond = shopDay(new Date('2027-04-01T00:00:00+05:30'), 'Asia/Kolkata');

  expect(isExpired('2027-03', lastSecond)).toBe(false);
  expect(isExpired('2027-03', nextSecond)).toBe(true);
});

describe('reading an expiry', () => {
  test.each([
    ['03/2027', '2027-03'],
    ['3/27', '2027-03'],
    ['03-2027', '2027-03'],
    ['2027-03', '2027-03'],
    ['Mar-27', '2027-03'],
    ['MAR 2027', '2027-03'],
    ['Sept. 2027', '2027-09'],
    [' 12 / 2026 ', '2026-12'],
  ])('%s is %s', (text, month) => {
    expect(parseExpiry(text)).toBe(month);
  });

  test.each(['', '13/2027', '00/2027', '2027', '27-Mar', '31/03/2027', 'soon', '03/1999'])(
    '"%s" is refused',
    (text) => {
      expect(parseExpiry(text)).toBeUndefined();
    },
  );
});
