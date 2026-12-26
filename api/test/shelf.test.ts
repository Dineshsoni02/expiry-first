import { expect, test } from 'vitest';
import { searchMedicines } from '../src/shelf.ts';
import { NOW } from './now.ts';
import { useShop } from './shop.ts';

const shop = useShop('shelf');

test('the search brings the batches that can be sold, and shows a medicine that is used up', async () => {
  await shop.receive(
    { medicine: 'Aceclofenac and paracetamol', batchNumber: 'A1' },
    { medicine: 'Paracetamol 500 mg', batchNumber: 'LATE', expiry: '05/2027' },
    { medicine: 'Paracetamol 500 mg', batchNumber: 'EARLY', expiry: '01/2027' },
    { medicine: 'Paracetamol 500 mg', batchNumber: 'EXPIRED', expiry: '11/2026' },
    { medicine: 'Paracetamol syrup', batchNumber: 'SOLD', quantity: '1' },
    { medicine: 'Zinc 20 mg', batchNumber: 'Z1' },
  );
  await shop.bill([await shop.line('Paracetamol syrup', 1)]);

  const found = await searchMedicines(shop.store, 'para', NOW.today);

  expect(found.map(({ name, batches }) => [name, ...batches.map((batch) => batch.batchNumber)])).toEqual([
    ['Paracetamol 500 mg', 'EARLY', 'LATE'],
    ['Paracetamol syrup'],
    ['Aceclofenac and paracetamol', 'A1'],
  ]);
});

test('a search without a letter finds nothing', async () => {
  await shop.receive({});
  expect(await searchMedicines(shop.store, ' - ', NOW.today)).toEqual([]);
});
