import { describe, expect, test } from 'vitest';
import { returnWindow } from '../src/return-window.ts';

describe('from 90 days before to 60 days after expiry', () => {
  const terms = { opensAfterDays: -90, closesAfterDays: 60 };

  test('the days are counted from the last day of the expiry month', () => {
    const { opensOn, closesOn } = returnWindow('2027-03', terms, '2027-01-15');
    expect({ opensOn, closesOn }).toEqual({ opensOn: '2026-12-31', closesOn: '2027-05-30' });
  });

  test.each([
    ['2026-12-30', 'not_open', 151],
    ['2026-12-31', 'open', 150],
    ['2027-05-30', 'open', 0],
    ['2027-05-31', 'closed', -1],
  ] as const)('on %s it is %s', (today, state, daysLeft) => {
    expect(returnWindow('2027-03', terms, today)).toMatchObject({ state, daysLeft });
  });
});

test('a supplier can stop taking stock back before it expires', () => {
  const terms = { opensAfterDays: -120, closesAfterDays: -30 };
  expect(returnWindow('2027-03', terms, '2027-03-01')).toMatchObject({
    closesOn: '2027-03-01',
    state: 'open',
  });
  expect(returnWindow('2027-03', terms, '2027-03-02')).toMatchObject({ state: 'closed' });
});

test('a supplier can take only stock that has expired', () => {
  const terms = { opensAfterDays: 1, closesAfterDays: 30 };
  expect(returnWindow('2027-03', terms, '2027-03-31')).toMatchObject({ state: 'not_open' });
  expect(returnWindow('2027-03', terms, '2027-04-01')).toMatchObject({ state: 'open' });
});
