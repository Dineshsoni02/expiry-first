import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import type { OrderLine } from '../../src/billing.ts';
import { Refusal } from '../../src/refusal.ts';
import { newKey, testDatabase, useShop } from '../shop.ts';

const shop = useShop('crash');
const PARACETAMOL = 'Paracetamol 500 mg';

async function billAndDie(
  diesAt: 'before-the-bill-is-written' | 'before-the-answer',
  { medicineId, quantity }: OrderLine,
  key: string,
): Promise<void> {
  const child = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('dying-counter.ts', import.meta.url)),
      testDatabase('crash'),
      diesAt,
      medicineId.toHexString(),
      String(quantity),
      key,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let errors = '';
  child.stderr.on('data', (chunk: Buffer) => (errors += chunk.toString()));
  await once(child, 'exit');
  expect(errors).toBe('');
}

async function billUntilSaved(line: OrderLine, key: string): Promise<void> {
  try {
    await shop.bill([line], key);
  } catch (error) {
    if (!(error instanceof Refusal) || error.code !== 'busy') throw error;
    await billUntilSaved(line, key);
  }
}

test('a power cut after the stock was taken and before the bill was written leaves nothing behind', async () => {
  await shop.receive({ quantity: '10' });
  const line = await shop.line(PARACETAMOL, 3);
  const key = newKey();

  await billAndDie('before-the-bill-is-written', line, key);

  expect(await shop.quantities('P1')).toEqual([10]);
  expect(await shop.store.bills.countDocuments()).toBe(0);

  // The dead process holds the batch until MongoDB drops its transaction, and compose.yaml limits that to
  // 15 seconds. Until then the counter is told to try again.
  const started = performance.now();
  await billUntilSaved(line, key);
  console.log('the next bill was saved after', Math.round(performance.now() - started), 'ms');
  expect(await shop.quantities('P1')).toEqual([7]);
  await shop.expectCleanLedger();
}, 60_000);

test('a power cut after the bill was saved and before the answer does not lead to a second bill', async () => {
  await shop.receive({ quantity: '10' });
  const line = await shop.line(PARACETAMOL, 3);
  const key = newKey();

  await billAndDie('before-the-answer', line, key);
  expect(await shop.quantities('P1')).toEqual([7]);

  expect((await shop.bill([line], key)).repeated).toBe(true);
  expect(await shop.quantities('P1')).toEqual([7]);
  expect(await shop.store.bills.countDocuments()).toBe(1);
  await shop.expectCleanLedger();
});
