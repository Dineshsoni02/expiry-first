import { describe, expect, test } from 'vitest';
import { checkDelivery } from '../src/delivery-check.ts';
import { saveDelivery } from '../src/receiving.ts';
import type { DeliveryRow } from '../src/types.ts';
import { NOW } from './now.ts';
import { newKey, row, useShop } from './shop.ts';

const shop = useShop('receiving');

async function check(...rows: Partial<DeliveryRow>[]) {
  return checkDelivery(shop.store, rows.map(row), NOW.today);
}

async function problems(changes: Partial<DeliveryRow>) {
  const { rows } = await check(changes);
  return rows[0]?.problems.map(({ field }) => field);
}

describe('saving a delivery', () => {
  test('adds the medicine, the batch and the first movement', async () => {
    await shop.receive({ medicine: ' Zinc  20 mg', batchNumber: 'z 1', expiry: 'Mar-27', quantity: '12' });

    expect(await shop.store.medicines.findOne()).toMatchObject({ name: 'Zinc 20 mg' });
    const batch = await shop.batch('Z 1');
    expect(batch).toMatchObject({
      expiryMonth: '2027-03',
      quantity: 12,
      purchasePricePaise: 1840,
      mrpPaise: 2500,
    });
    expect(await shop.store.movements.find({ batchId: batch._id }).toArray()).toMatchObject([
      { sequence: 1, change: 12, quantityAfter: 12, reason: 'received' },
    ]);
  });

  test('adds a second delivery of the same batch to it', async () => {
    await shop.receive({ medicine: 'Zinc 20 mg', quantity: '12' });
    await shop.receive({ medicine: 'ZINC-20 MG', quantity: '8' });

    expect(await shop.store.medicines.countDocuments()).toBe(1);
    expect(await shop.quantities('P1')).toEqual([20]);
    await shop.expectCleanLedger();
  });

  test('keeps packs of the same batch apart when they cost something else', async () => {
    await shop.receive({ purchasePrice: '18.40' }, { purchasePrice: '17.90' });

    const batches = await shop.store.batches.find({ batchNumber: 'P1' }).toArray();
    expect(batches.map((batch) => batch.purchasePricePaise)).toEqual([1840, 1790]);
  });

  test('saves nothing when one row has a problem', async () => {
    const rows = [row({ batchNumber: 'GOOD' }), row({ batchNumber: 'BAD', quantity: 'ten' })];

    await expect(saveDelivery(shop.store, rows, newKey(), NOW)).rejects.toMatchObject({
      status: 400,
      details: { rows: [{ problems: [] }, { problems: [{ field: 'quantity' }] }] },
    });
    expect(await shop.store.batches.countDocuments()).toBe(0);
    expect(await shop.store.medicines.countDocuments()).toBe(0);
  });

  test('counts a repeated request once', async () => {
    const key = newKey();
    await saveDelivery(shop.store, [row()], key, NOW);
    expect(await saveDelivery(shop.store, [row()], key, NOW)).toMatchObject({ repeated: true });
    expect(await shop.quantities('P1')).toEqual([10]);
  });
});

describe('checking rows before they are saved', () => {
  test.each<[Partial<DeliveryRow>, keyof DeliveryRow]>([
    [{ medicine: ' ' }, 'medicine'],
    [{ batchNumber: '' }, 'batchNumber'],
    [{ expiry: '13/2027' }, 'expiry'],
    [{ quantity: '0' }, 'quantity'],
    [{ quantity: '2.5' }, 'quantity'],
    [{ purchasePrice: '' }, 'purchasePrice'],
    [{ purchasePrice: '30.00' }, 'purchasePrice'],
    [{ purchasePrice: '0', mrp: '0' }, 'mrp'],
    [{ mrp: '25.005' }, 'mrp'],
    [{ supplier: 'Somebody' }, 'supplier'],
  ])('%o has a problem in %s', async (changes, field) => {
    expect(await problems(changes)).toEqual([field]);
  });

  test('all problems of a row are named at once', async () => {
    expect(await problems({ medicine: '', expiry: 'soon', quantity: '-1', supplier: '' })).toEqual([
      'medicine',
      'expiry',
      'quantity',
      'supplier',
    ]);
  });

  test('free packs with a purchase price of zero are fine', async () => {
    expect(await problems({ purchasePrice: '0' })).toEqual([]);
  });

  test('a batch cannot have two expiry dates, in the stock or within one delivery', async () => {
    await shop.receive({ batchNumber: 'P1', expiry: '05/2027' });

    const { rows } = await check(
      { batchNumber: 'p1', expiry: '06/2027' },
      { batchNumber: 'P2', expiry: '07/2027' },
      { batchNumber: 'P2', expiry: '08/2027' },
    );

    expect(rows.map((checked) => checked.problems.map(({ message }) => message))).toEqual([
      ['This batch is already recorded with expiry 05/2027.'],
      [],
      ['This batch is already recorded with expiry 07/2027.'],
    ]);
  });

  test('odd but possible values are only pointed out', async () => {
    await shop.receive({ batchNumber: 'P1', quantity: '4' });

    const { rows } = await check(
      { batchNumber: 'P1' },
      { batchNumber: 'P2', expiry: '11/2026' },
      { batchNumber: 'P3', expiry: '01/2032' },
      { batchNumber: 'P4', medicine: 'Paracetmol 500 mg' },
    );

    expect(rows.map((checked) => checked.hints.map(({ field }) => field))).toEqual([
      ['batchNumber'],
      ['expiry'],
      ['expiry'],
      ['medicine'],
    ]);
    expect(rows.every((checked) => checked.problems.length === 0)).toBe(true);
  });

  test('unknown suppliers are listed once', async () => {
    const { unknownSuppliers } = await check(
      { supplier: 'Sample House' },
      { supplier: 'SAMPLE HOUSE' },
      { supplier: 'example agency' },
    );
    expect(unknownSuppliers).toEqual(['SAMPLE HOUSE']);
  });

  test('a file that was saved before is recognized', async () => {
    const rows = [row({ batchNumber: 'P1' }), row({ batchNumber: 'P2' })];
    expect((await checkDelivery(shop.store, rows, NOW.today)).savedBefore).toBeNull();

    await saveDelivery(shop.store, rows, newKey(), NOW);

    expect((await checkDelivery(shop.store, rows, NOW.today)).savedBefore).toBe(NOW.at.toISOString());
  });
});

test('a delivery of a thousand rows fits into one transaction', async () => {
  const rows = Array.from({ length: 1000 }, (_, index) =>
    row({ medicine: `Medicine ${index % 400}`, batchNumber: `B${index}` }),
  );
  const { document } = await saveDelivery(shop.store, rows, newKey(), NOW);
  expect(document.lines).toHaveLength(1000);
});
