import { ObjectId } from 'mongodb';
import { describe, expect, test } from 'vitest';
import { cancelBill } from '../src/billing.ts';
import { momentAt } from '../src/calendar.ts';
import { NOW, TIME_ZONE } from './now.ts';
import { newKey, useShop } from './shop.ts';

const shop = useShop('billing');
const PARACETAMOL = 'Paracetamol 500 mg';
const ZINC = 'Zinc 20 mg';

describe('which batches are taken', () => {
  test('the batch that expires first, and the next one for the rest', async () => {
    await shop.receive(
      { batchNumber: 'LATE', expiry: '05/2027', quantity: '10', mrp: '26.00' },
      { batchNumber: 'EARLY', expiry: '01/2027', quantity: '2', mrp: '25.00' },
    );

    const { document: bill } = await shop.bill([await shop.line(PARACETAMOL, 5)]);

    expect(bill.lines.map((line) => [line.batchNumber, line.quantity, line.amountPaise])).toEqual([
      ['EARLY', 2, 5000],
      ['LATE', 3, 7800],
    ]);
    expect(bill).toMatchObject({ packs: 5, totalPaise: 12_800, cancelledAt: null });
    expect(await shop.quantities('EARLY', 'LATE')).toEqual([0, 7]);
    await shop.expectCleanLedger();
  });

  test('never an expired batch, even when nothing else is left', async () => {
    await shop.receive(
      { batchNumber: 'OLD', expiry: '11/2026', quantity: '10' },
      { batchNumber: 'GOOD', expiry: '05/2027', quantity: '1' },
    );

    await expect(shop.bill([await shop.line(PARACETAMOL, 2)])).rejects.toMatchObject({
      code: 'not_enough_stock',
      details: { lines: [{ problem: 'not_enough_stock', batches: [{ batchNumber: 'GOOD', quantity: 1 }] }] },
    });
    const old = await shop.batch('OLD');
    const byHand = { chosenByHand: true, picks: [{ batchId: old._id, quantity: 1 }] };
    await expect(shop.bill([await shop.line(PARACETAMOL, 1, byHand)])).rejects.toMatchObject({
      details: { lines: [{ problem: 'expired_batch' }] },
    });
    expect(await shop.quantities('OLD', 'GOOD')).toEqual([10, 1]);
  });

  test('a batch is sold until midnight of the last day of its month', async () => {
    await shop.receive({ expiry: '12/2026' });
    const beforeMidnight = momentAt(new Date('2026-12-31T23:59:59+05:30'), TIME_ZONE);
    const atMidnight = momentAt(new Date('2027-01-01T00:00:00+05:30'), TIME_ZONE);

    await shop.bill([await shop.line(PARACETAMOL, 1)], newKey(), beforeMidnight);
    await expect(shop.bill([await shop.line(PARACETAMOL, 1)], newKey(), atMidnight)).rejects.toMatchObject({
      code: 'not_enough_stock',
    });
  });

  test('the batch that the staff chose, when the shelf says otherwise', async () => {
    await shop.receive(
      { batchNumber: 'EARLY', expiry: '01/2027', quantity: '5' },
      { batchNumber: 'LATE', expiry: '05/2027', quantity: '5' },
    );
    const late = await shop.batch('LATE');
    const byHand = { chosenByHand: true, picks: [{ batchId: late._id, quantity: 2 }] };

    const { document: bill } = await shop.bill([await shop.line(PARACETAMOL, 2, byHand)]);

    expect(bill.lines).toMatchObject([{ batchNumber: 'LATE', quantity: 2, chosenByHand: true }]);
    expect(await shop.quantities('EARLY', 'LATE')).toEqual([5, 3]);
  });

  test('a split that is no longer what the counter showed is refused, not silently changed', async () => {
    await shop.receive(
      { batchNumber: 'EARLY', expiry: '01/2027', quantity: '3' },
      { batchNumber: 'LATE', expiry: '05/2027', quantity: '5' },
    );
    const shown = { picks: [{ batchId: (await shop.batch('EARLY'))._id, quantity: 2 }] };
    await shop.bill([await shop.line(PARACETAMOL, 2, shown)]);

    await expect(shop.bill([await shop.line(PARACETAMOL, 2, shown)])).rejects.toMatchObject({
      code: 'stock_changed',
      details: {
        lines: [
          {
            problem: 'batches_changed',
            batches: [{ batchNumber: 'EARLY', quantity: 1 }, { batchNumber: 'LATE' }],
          },
        ],
      },
    });
    expect(await shop.quantities('EARLY', 'LATE')).toEqual([1, 5]);
  });
});

test('a bill with one line that cannot be covered saves nothing at all', async () => {
  await shop.receive({ quantity: '10' }, { medicine: ZINC, batchNumber: 'Z1', quantity: '1' });
  const lines = [await shop.line(PARACETAMOL, 2), await shop.line(ZINC, 2)];

  await expect(shop.bill(lines)).rejects.toMatchObject({ status: 409, code: 'not_enough_stock' });

  expect(await shop.quantities('P1', 'Z1')).toEqual([10, 1]);
  expect(await shop.store.bills.countDocuments()).toBe(0);
  expect(await shop.store.movements.countDocuments({ reason: 'sold' })).toBe(0);
});

describe('a repeated request', () => {
  test('gets the bill that was saved the first time', async () => {
    await shop.receive({ quantity: '10' });
    const lines = [await shop.line(PARACETAMOL, 3)];
    const key = newKey();

    const first = await shop.bill(lines, key);
    const second = await shop.bill(lines, key);

    expect(first.repeated).toBe(false);
    expect(second.repeated).toBe(true);
    expect(second.document._id).toEqual(first.document._id);
    expect(await shop.quantities('P1')).toEqual([7]);
    expect(await shop.store.bills.countDocuments()).toBe(1);
  });

  test('is refused when it asks for something else under the same key', async () => {
    await shop.receive({ quantity: '10' });
    const key = newKey();
    await shop.bill([await shop.line(PARACETAMOL, 3)], key);

    await expect(shop.bill([await shop.line(PARACETAMOL, 4)], key)).rejects.toMatchObject({
      code: 'key_reused',
    });
    expect(await shop.quantities('P1')).toEqual([7]);
  });

  test('can still succeed after the first one was refused', async () => {
    await shop.receive({ batchNumber: 'P1', quantity: '1' });
    const lines = [await shop.line(PARACETAMOL, 3)];
    const key = newKey();
    await expect(shop.bill(lines, key)).rejects.toMatchObject({ code: 'not_enough_stock' });

    await shop.receive({ batchNumber: 'P2', quantity: '5' });
    expect((await shop.bill(lines, key)).repeated).toBe(false);
  });
});

describe('cancelling a bill', () => {
  test('puts the packs back into the same batches', async () => {
    await shop.receive(
      { batchNumber: 'EARLY', expiry: '01/2027', quantity: '2' },
      { batchNumber: 'LATE', expiry: '05/2027', quantity: '10' },
    );
    const { document: bill } = await shop.bill([await shop.line(PARACETAMOL, 5)]);

    const cancelled = await cancelBill(shop.store, bill._id, NOW);

    expect(cancelled.cancelledAt).toEqual(NOW.at);
    expect(await shop.quantities('EARLY', 'LATE')).toEqual([2, 10]);
    await shop.expectCleanLedger();
  });

  test('works once', async () => {
    await shop.receive({ quantity: '10' });
    const { document: bill } = await shop.bill([await shop.line(PARACETAMOL, 5)]);

    await cancelBill(shop.store, bill._id, NOW);
    const later = momentAt(new Date('2026-12-26T12:00:00+05:30'), TIME_ZONE);
    expect((await cancelBill(shop.store, bill._id, later)).cancelledAt).toEqual(NOW.at);

    expect(await shop.quantities('P1')).toEqual([10]);
  });

  test('says so when there is no such bill', async () => {
    await expect(cancelBill(shop.store, new ObjectId(), NOW)).rejects.toMatchObject({ status: 404 });
  });
});
