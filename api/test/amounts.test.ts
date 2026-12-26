import { describe, expect, test } from 'vitest';
import { parseQuantity, parseRupees } from '../src/amounts.ts';

describe('rupees become whole paise', () => {
  test.each([
    ['18.40', 1840],
    ['18.4', 1840],
    ['18', 1800],
    ['0.07', 7],
    // 1.15 * 100 is 114.99999999999999 in floating point.
    ['1.15', 115],
    ['₹ 1,250.50', 125_050],
    ['1,25,000', 12_500_000],
    ['Rs. 12', 1200],
  ])('%s is %i', (text, paise) => {
    expect(parseRupees(text)).toBe(paise);
  });

  test.each(['', '1.234', '-1', '1e3', '12,50', '1.', 'free'])('"%s" is refused', (text) => {
    expect(parseRupees(text)).toBeUndefined();
  });
});

describe('quantities are whole packs', () => {
  test.each([
    ['10', 10],
    ['10.00', 10],
    ['1,000', 1000],
  ])('%s is %i', (text, quantity) => {
    expect(parseQuantity(text)).toBe(quantity);
  });

  test.each(['', '1.5', '-2', 'ten', '1,00'])('"%s" is refused', (text) => {
    expect(parseQuantity(text)).toBeUndefined();
  });
});
