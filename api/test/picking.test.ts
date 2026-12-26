import { expect, test } from 'vitest';
import type { Month } from '../src/calendar.ts';
import { pickFirstExpiry } from '../src/picking.ts';

function batch(name: string, expiryMonth: Month, quantity: number) {
  return { name, expiryMonth, quantity };
}

function pick(batches: ReturnType<typeof batch>[], wanted: number) {
  return pickFirstExpiry(batches, wanted).map((p) => [p.batch.name, p.quantity]);
}

test('takes the batch that expires first, whatever the order it is given in', () => {
  const batches = [batch('late', '2027-10', 10), batch('early', '2027-02', 10)];
  expect(pick(batches, 3)).toEqual([['early', 3]]);
});

test('splits a quantity that one batch cannot cover', () => {
  const batches = [batch('a', '2027-02', 2), batch('b', '2027-03', 1), batch('c', '2027-04', 9)];
  expect(pick(batches, 5)).toEqual([
    ['a', 2],
    ['b', 1],
    ['c', 2],
  ]);
});

test('batches of the same month are taken in the order they came in', () => {
  const batches = [batch('first', '2027-02', 1), batch('second', '2027-02', 1)];
  expect(pick(batches, 2)).toEqual([
    ['first', 1],
    ['second', 1],
  ]);
});

test('covers what there is when the stock is too small, and skips empty batches', () => {
  const batches = [batch('empty', '2027-01', 0), batch('a', '2027-02', 2)];
  expect(pick(batches, 5)).toEqual([['a', 2]]);
  expect(pick([], 5)).toEqual([]);
});
