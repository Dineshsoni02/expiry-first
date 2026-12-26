import { expect, test } from 'vitest';
import { listBills } from '../src/bill-list.ts';
import { useShop } from './shop.ts';

const shop = useShop('bill_list');

test('lists the latest bills first and says where the older ones begin', async () => {
  await shop.receive({ quantity: '51' });
  const line = await shop.line('Paracetamol 500 mg', 1);
  const numbers: number[] = [];
  for (let bill = 0; bill < 51; bill++) numbers.push((await shop.bill([line])).document.number);

  const latest = await listBills(shop.store);
  const older = await listBills(shop.store, latest.nextBefore ?? undefined);

  expect([...latest.bills, ...older.bills].map((bill) => bill.number)).toEqual(numbers.toReversed());
  expect([latest.bills.length, latest.nextBefore, older.nextBefore]).toEqual([50, numbers[1], null]);
});
