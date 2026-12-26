import { expect, test } from 'vitest';
import {
  afterRefusal,
  chooseByHand,
  newLine,
  planLine,
  takeFirstExpiry,
  toBillRequest,
} from '../src/cart.ts';
import type { MedicineOnShelf, ShelfBatch } from '../src/shared.ts';

const early: ShelfBatch = {
  id: 'early',
  batchNumber: 'E1',
  expiryMonth: '2027-01',
  quantity: 2,
  mrpPaise: 3_000,
};
const late: ShelfBatch = {
  id: 'late',
  batchNumber: 'L1',
  expiryMonth: '2027-05',
  quantity: 9,
  mrpPaise: 3_350,
};
const medicine: MedicineOnShelf = { id: 'paracetamol', name: 'Paracetamol 500 mg', batches: [early, late] };

const wanting = (quantity: number) => ({ ...newLine(medicine), quantity });

test('adds up a line whose batches have different prices', () => {
  expect(planLine(wanting(5))).toMatchObject({
    quantity: 5,
    amountPaise: 2 * 3_000 + 3 * 3_350,
    problem: null,
  });
});

test.each([
  [0, 'Enter how many packs.'],
  [11, null],
  [12, 'Only 11 packs can be sold.'],
])('a line for %i packs', (quantity, problem) => {
  expect(planLine(wanting(quantity)).problem).toBe(problem);
});

test('batches chosen by hand start from the proposal and are named on the bill', () => {
  const line = chooseByHand(wanting(3));
  expect(line.byHand).toEqual({ early: 2, late: 1 });

  const onlyLate = { ...line, byHand: { early: 0, late: 3 } };
  expect(toBillRequest([onlyLate]).lines).toEqual([
    {
      medicineId: 'paracetamol',
      quantity: 3,
      picks: [{ batchId: 'late', quantity: 3 }],
      chosenByHand: true,
    },
  ]);
  expect(planLine({ ...line, byHand: { early: 3 } }).problem).toBe('Batch E1 has only 2 packs.');
  expect(planLine({ ...line, byHand: { early: 0 } }).problem).toMatch('Take at least one pack');
  expect(takeFirstExpiry(onlyLate)).toMatchObject({ byHand: null, quantity: 3 });
});

test('a refused line shows the batches that the server sent, and the other lines stay as they are', () => {
  const problems = [
    { medicineId: 'paracetamol', problem: 'batches_changed' as const, batches: [{ ...late, quantity: 6 }] },
  ];
  const line = afterRefusal(wanting(3), problems);

  expect(planLine(line)).toMatchObject({ problem: null, picks: [{ batch: { id: 'late' }, quantity: 3 }] });
  expect(planLine(line).warning).toMatch('Another counter');

  const other = newLine({ ...medicine, id: 'zinc' });
  expect(afterRefusal(other, problems)).toBe(other);
});
