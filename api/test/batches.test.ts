import { describe, expect, test } from 'vitest';
import { batchDetail, listBatches } from '../src/batches.ts';
import { cancelBill } from '../src/billing.ts';
import { type CorrectionOrder, correctBatch } from '../src/corrections.ts';
import { findLedgerErrors } from '../src/ledger.ts';
import type { BatchFilter } from '../src/types.ts';
import { NOW } from './now.ts';
import { newKey, useShop } from './shop.ts';

const shop = useShop('batches');

function correction(expectedQuantity: number, countedQuantity: number): CorrectionOrder {
  return { expectedQuantity, countedQuantity, expiry: '2027-05', reason: 'damaged', note: 'Two are wet.' };
}

describe('the list of batches', () => {
  test.each<[BatchFilter, string[]]>([
    ['all', ['OLD', 'DEC', 'FEB', 'MAR']],
    ['expired', ['OLD']],
    ['this-month', ['DEC']],
    ['three-months', ['DEC', 'FEB']],
    ['2027-03', ['MAR']],
  ])('shows %s: %j', async (show, expected) => {
    await shop.receive(
      { batchNumber: 'MAR', expiry: '03/2027' },
      { batchNumber: 'FEB', expiry: '02/2027' },
      { batchNumber: 'DEC', expiry: '12/2026' },
      { batchNumber: 'OLD', expiry: '11/2026' },
    );
    const { batches, total } = await listBatches(shop.store, { search: '', show, page: 0 }, NOW.today);
    expect(batches.map((batch) => batch.batchNumber)).toEqual(expected);
    expect(total).toBe(expected.length);
  });

  test('finds a batch by the words of the medicine, and by its number even when it is sold out', async () => {
    await shop.receive(
      { batchNumber: 'P1' },
      { batchNumber: 'SOLD', expiry: '01/2027', quantity: '1' },
      { medicine: 'Zinc 20 mg', batchNumber: 'Z9' },
    );
    await shop.bill([await shop.line('Paracetamol 500 mg', 1)]);
    const find = async (search: string) =>
      (await listBatches(shop.store, { search, show: 'all', page: 0 }, NOW.today)).batches.map(
        (batch) => batch.batchNumber,
      );
    expect(await find('500 para')).toEqual(['P1']);
    expect(await find('z9')).toEqual(['Z9']);
    expect(await find('sold')).toEqual(['SOLD']);
    expect(await find('nothing')).toEqual([]);
  });
});

test('the history of a batch explains its quantity', async () => {
  await shop.receive({ quantity: '10' });
  const { _id } = await shop.batch('P1');
  const { document: bill } = await shop.bill([await shop.line('Paracetamol 500 mg', 3)]);
  await cancelBill(shop.store, bill._id, NOW);
  await correctBatch(shop.store, _id, correction(10, 8), newKey(), NOW);

  const { quantity, movements } = await batchDetail(shop.store, _id, NOW.today);

  expect(quantity).toBe(8);
  expect(movements.map((m) => [m.sequence, m.reason, m.change, m.quantityAfter, m.note])).toEqual([
    [4, 'damaged', -2, 8, 'Two are wet.'],
    [3, 'bill_cancelled', 3, 10, `Bill ${bill.number}`],
    [2, 'sold', -3, 7, `Bill ${bill.number}`],
    [1, 'received', 10, 10, ''],
  ]);
  await shop.expectCleanLedger();
});

test('a count is refused when somebody sold from the batch in the meantime', async () => {
  await shop.receive({ quantity: '10' });
  const { _id } = await shop.batch('P1');
  await shop.bill([await shop.line('Paracetamol 500 mg', 1)]);

  await expect(correctBatch(shop.store, _id, correction(10, 8), newKey(), NOW)).rejects.toMatchObject({
    status: 409,
    message: 'This batch now has 9 in stock instead of 10. Count it again.',
  });
  expect(await shop.quantities('P1')).toEqual([9]);
});

test('a mistyped expiry is corrected for all packs of the batch', async () => {
  await shop.receive({ expiry: '05/2072' }, { expiry: '05/2072', purchasePrice: '17.00' });
  const { _id } = await shop.batch('P1');

  await correctBatch(shop.store, _id, { ...correction(10, 10), reason: 'mistyped', note: '' }, newKey(), NOW);

  const batches = await shop.store.batches.find().toArray();
  expect(batches.map((batch) => [batch.expiryMonth, batch.quantity])).toEqual([
    ['2027-05', 10],
    ['2027-05', 10],
  ]);
  const { movements } = await batchDetail(shop.store, _id, NOW.today);
  expect(movements[0]).toMatchObject({ change: 0, note: 'Expiry 05/2072 changed to 05/2027.' });
  await shop.expectCleanLedger();
});

test('the ledger check finds a quantity that was changed behind its back', async () => {
  await shop.receive({ quantity: '10' });
  await shop.store.batches.updateOne({ batchNumber: 'P1' }, { $set: { quantity: 12 } });
  expect(await findLedgerErrors(shop.store)).toEqual([
    'Batch P1: 12 in stock, but the movements add up to 10.',
  ]);
});
