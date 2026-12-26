import { ObjectId } from 'mongodb';
import { expect, test } from 'vitest';
import { overview } from '../src/overview.ts';
import { returnsPage, saveReturn } from '../src/returns.ts';
import { addSupplier, changeSupplier } from '../src/suppliers.ts';
import { NOW } from './now.ts';
import { newKey, useShop } from './shop.ts';

const shop = useShop('returns');

// Example Agency takes stock back from 90 days before to 60 days after expiry. Today is 26 December 2026.
const SHELF = [
  { batchNumber: 'SEP', expiry: '09/2026', quantity: '1', purchasePrice: '10.00' },
  { batchNumber: 'OCT', expiry: '10/2026', quantity: '2', purchasePrice: '10.00' },
  { batchNumber: 'DEC', expiry: '12/2026', quantity: '3', purchasePrice: '10.00' },
  { batchNumber: 'JUN', expiry: '06/2027', quantity: '4', purchasePrice: '10.00' },
];

test('lists what can go back today by supplier, the most urgent first', async () => {
  await addSupplier(shop.store, { name: 'Sample House', opensAfterDays: 1, closesAfterDays: 57 });
  await shop.receive(...SHELF, { batchNumber: 'OCT2', expiry: '10/2026', supplier: 'Sample House' });

  const { open, tooLate } = await returnsPage(shop.store, NOW.today);

  expect(
    open.map(({ supplier, batches }) => [
      supplier.name,
      batches.map(({ batchNumber, returnWindow }) => [batchNumber, returnWindow.daysLeft]),
    ]),
  ).toEqual([
    ['Sample House', [['OCT2', 1]]],
    [
      'Example Agency',
      [
        ['OCT', 4],
        ['DEC', 65],
      ],
    ],
  ]);
  expect(open[1]?.valuePaise).toBe(5000);
  expect(tooLate.map((batch) => batch.batchNumber)).toEqual(['SEP']);
});

test('new terms apply to the stock that is already there', async () => {
  await shop.receive(...SHELF);
  const { supplierId } = await shop.batch('SEP');

  await changeSupplier(shop.store, supplierId, {
    name: 'Example Agency',
    opensAfterDays: 0,
    closesAfterDays: 90,
  });

  const { open } = await returnsPage(shop.store, NOW.today);
  expect(open[0]?.batches.map((batch) => batch.batchNumber)).toEqual(['SEP', 'OCT']);
});

test('returned batches leave the stock and stay in the history', async () => {
  await shop.receive(...SHELF);
  const oct = await shop.batch('OCT');
  const dec = await shop.batch('DEC');
  const request = {
    supplierId: oct.supplierId,
    batches: [
      { batchId: oct._id, quantity: 2 },
      { batchId: dec._id, quantity: 3 },
    ],
  };
  const key = newKey();

  await saveReturn(shop.store, request, key, NOW);
  expect(await saveReturn(shop.store, request, key, NOW)).toMatchObject({ repeated: true });

  expect(await shop.quantities('OCT', 'DEC')).toEqual([0, 0]);
  const { open, recent } = await returnsPage(shop.store, NOW.today);
  expect(open).toEqual([]);
  expect(recent).toMatchObject([{ supplierName: 'Example Agency', batches: 2, packs: 5, valuePaise: 5000 }]);
  await shop.expectCleanLedger();
});

test('nothing goes back when one of the batches has changed since it was listed', async () => {
  await shop.receive(...SHELF);
  const oct = await shop.batch('OCT');
  const dec = await shop.batch('DEC');
  await shop.bill([await shop.line('Paracetamol 500 mg', 1)]);

  const request = {
    supplierId: oct.supplierId,
    batches: [
      { batchId: oct._id, quantity: 2 },
      { batchId: dec._id, quantity: 3 },
    ],
  };
  await expect(saveReturn(shop.store, request, newKey(), NOW)).rejects.toMatchObject({
    status: 409,
    message: 'Batch DEC now has 2 in stock instead of 3. Nothing was saved.',
  });
  expect(await shop.quantities('OCT', 'DEC')).toEqual([2, 2]);
});

test('a batch cannot go back to a supplier it did not come from', async () => {
  await shop.receive(...SHELF);
  const other = await addSupplier(shop.store, {
    name: 'Sample House',
    opensAfterDays: 0,
    closesAfterDays: 90,
  });
  const { _id } = await shop.batch('OCT');
  const request = { supplierId: new ObjectId(other.id), batches: [{ batchId: _id, quantity: 2 }] };
  await expect(saveReturn(shop.store, request, newKey(), NOW)).rejects.toMatchObject({ status: 404 });
});

test('the start page adds up the value at risk and names what to do today', async () => {
  await shop.receive(...SHELF, {
    batchNumber: 'FAR',
    expiry: '12/2027',
    quantity: '1',
    purchasePrice: '7.00',
  });

  const page = await overview(shop.store, NOW.today);

  expect(page.stock).toEqual({ batches: 5, valuePaise: 10_700 });
  expect(page.expired).toEqual({ batches: 2, valuePaise: 3000 });
  expect(page.returnable).toEqual({ batches: 2, valuePaise: 5000 });
  expect(page.months).toHaveLength(12);
  expect(page.months.filter((month) => month.batches > 0)).toEqual([
    { month: '2026-12', batches: 1, valuePaise: 3000 },
    { month: '2027-06', batches: 1, valuePaise: 4000 },
  ]);
  expect(page.later).toEqual({ batches: 1, valuePaise: 700 });
  expect(page.actions).toMatchObject([
    {
      kind: 'window_closing',
      supplierName: 'Example Agency',
      closesOn: '2026-12-30',
      daysLeft: 4,
      batches: 1,
    },
    { kind: 'set_apart', batches: 1, valuePaise: 2000 },
    { kind: 'write_off', batches: 1, valuePaise: 1000 },
    { kind: 'last_month', month: '2026-12', batches: 1 },
  ]);
});
