import { describe, expect, test } from 'vitest';
import { cancelBill } from '../src/billing.ts';
import { saveDelivery } from '../src/receiving.ts';
import { saveReturn } from '../src/returns.ts';
import { NOW } from './now.ts';
import { newKey, row, useShop } from './shop.ts';

const shop = useShop('simultaneous');
const PARACETAMOL = 'Paracetamol 500 mg';
const ZINC = 'Zinc 20 mg';

function times<T>(count: number, start: (index: number) => Promise<T>): Promise<PromiseSettledResult<T>[]> {
  return Promise.allSettled(Array.from({ length: count }, (_, index) => start(index)));
}

function split<T>(results: PromiseSettledResult<T>[]) {
  return {
    saved: results.filter((result) => result.status === 'fulfilled').map((result) => result.value),
    refused: results
      .filter((result) => result.status === 'rejected')
      .map((result) => (result.reason as { code?: unknown }).code),
  };
}

describe('counters that bill at the same moment', () => {
  test('sell the last packs once', async () => {
    await shop.receive(
      { batchNumber: 'EARLY', expiry: '01/2027', quantity: '4' },
      { batchNumber: 'LATE', expiry: '05/2027', quantity: '6' },
    );
    const lines = [await shop.line(PARACETAMOL, 1)];

    const { saved, refused } = split(await times(30, () => shop.bill(lines)));

    expect(saved).toHaveLength(10);
    expect(refused).toEqual(Array(20).fill('not_enough_stock'));
    expect(await shop.quantities('EARLY', 'LATE')).toEqual([0, 0]);
    expect(await shop.store.bills.countDocuments()).toBe(10);
    await shop.expectCleanLedger();
  });

  test('do not save half a bill when only a part of it is left', async () => {
    await shop.receive({ quantity: '5' }, { medicine: ZINC, batchNumber: 'Z1', quantity: '50' });
    const lines = [await shop.line(ZINC, 1), await shop.line(PARACETAMOL, 2)];

    const { saved } = split(await times(10, () => shop.bill(lines)));

    // Five packs are enough for two bills of two. The third may not take its zinc.
    expect(saved).toHaveLength(2);
    expect(await shop.quantities('P1', 'Z1')).toEqual([1, 48]);
    await shop.expectCleanLedger();
  });

  test('all get through when they take the same medicines in opposite order', async () => {
    await shop.receive({ quantity: '40' }, { medicine: ZINC, batchNumber: 'Z1', quantity: '40' });
    const lines = [await shop.line(PARACETAMOL, 1), await shop.line(ZINC, 1)];

    const results = await times(20, (index) => shop.bill(index % 2 === 0 ? lines : lines.toReversed()));

    expect(split(results).refused).toEqual([]);
    expect(await shop.quantities('P1', 'Z1')).toEqual([20, 20]);
    await shop.expectCleanLedger();
  });
});

test('a request that arrives ten times at once creates one bill', async () => {
  await shop.receive({ quantity: '100' });
  const lines = [await shop.line(PARACETAMOL, 3)];
  const key = newKey();

  const { saved } = split(await times(10, () => shop.bill(lines, key)));

  expect(new Set(saved.map(({ document }) => document.number)).size).toBe(1);
  expect(saved.filter(({ repeated }) => !repeated)).toHaveLength(1);
  expect(await shop.quantities('P1')).toEqual([97]);
  expect(await shop.store.bills.countDocuments()).toBe(1);
  await shop.expectCleanLedger();
});

test('a bill that is cancelled at two counters at once goes back once', async () => {
  await shop.receive({ quantity: '10' });
  const { document: bill } = await shop.bill([await shop.line(PARACETAMOL, 4)]);

  const { saved } = split(await times(5, () => cancelBill(shop.store, bill._id, NOW)));

  expect(saved).toHaveLength(5);
  expect(await shop.quantities('P1')).toEqual([10]);
  await shop.expectCleanLedger();
});

test('a batch is either sold or sent back, not both', async () => {
  for (let round = 0; round < 10; round++) {
    const batchNumber = `R${round}`;
    await shop.receive({ medicine: `Medicine ${round}`, batchNumber, expiry: '01/2027', quantity: '1' });
    const batch = await shop.batch(batchNumber);
    const line = await shop.line(`Medicine ${round}`, 1);
    const returned = { supplierId: batch.supplierId, batches: [{ batchId: batch._id, quantity: 1 }] };

    const results = await Promise.allSettled([
      shop.bill([line]),
      saveReturn(shop.store, returned, newKey(), NOW),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await shop.quantities(batchNumber)).toEqual([0]);
  }
  await shop.expectCleanLedger();
});

test('a new medicine that comes in at two counters at once is added once', async () => {
  const deliveries = ['A1', 'A2', 'A3', 'A4'].map((batchNumber) => [
    row({ medicine: 'New 5 mg', batchNumber }),
  ]);

  const { refused } = split(
    await Promise.allSettled(deliveries.map((rows) => saveDelivery(shop.store, rows, newKey(), NOW))),
  );

  expect(refused).toEqual([]);
  expect(await shop.store.medicines.countDocuments()).toBe(1);
  expect(await shop.store.batches.countDocuments()).toBe(4);
  await shop.expectCleanLedger();
});

test('the database itself refuses a quantity below zero', async () => {
  const documentValidationFailure = 121;
  await shop.receive({ quantity: '1' });
  const { _id } = await shop.batch('P1');
  await expect(shop.store.batches.updateOne({ _id }, { $inc: { quantity: -2 } })).rejects.toMatchObject({
    code: documentValidationFailure,
  });
});
