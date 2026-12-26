import { randomUUID } from 'node:crypto';
import { type APIRequestContext, type Page, test as base, expect } from '@playwright/test';
import { loadSample } from '../api/scripts/load-sample.ts';
import { type Month, addMonths, momentAt, monthOf } from '../api/src/calendar.ts';
import { type Store, openStore } from '../api/src/database.ts';
import { printExpiry } from '../api/src/expiry.ts';
import { findLedgerErrors } from '../api/src/ledger.ts';
import type { DeliveryRow } from '../api/src/types.ts';

export { expect };

const TIME_ZONE = 'Asia/Kolkata';
export const DATABASE_URL = 'mongodb://127.0.0.1:27100/expiry_first_e2e?replicaSet=rs0';

/** An expiry as printed on a pack, counted in months from now. */
export function expiresIn(months: number): string {
  const thisMonth: Month = monthOf(momentAt(new Date(), TIME_ZONE).today);
  return printExpiry(addMonths(thisMonth, months));
}

interface Shop {
  store: Store;
  receive: (...rows: Partial<DeliveryRow>[]) => Promise<void>;
  loadSample: () => Promise<void>;
  stockOf: (batchNumber: string) => Promise<number | undefined>;
}

/** Every test starts with an empty shop, and afterwards every quantity has to be explained by its movements. */
export const test = base.extend<{ shop: Shop }, { store: Store }>({
  store: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the names of the fixtures from here.
    async ({}, use) => {
      const store = await openStore(DATABASE_URL);
      await use(store);
      await store.db.dropDatabase();
      await store.client.close();
    },
    { scope: 'worker' },
  ],
  shop: [
    async ({ store, request, baseURL }, use) => {
      for (const collection of await store.db.collections()) {
        if (collection.collectionName !== 'counters') await collection.deleteMany({});
      }
      await use({
        store,
        receive: (...rows) => receive(request, baseURL ?? '', rows),
        loadSample: () => loadSample(store, new Date(), TIME_ZONE),
        stockOf: async (batchNumber) => (await store.batches.findOne({ batchNumber }))?.quantity,
      });
      expect(await findLedgerErrors(store)).toEqual([]);
    },
    { auto: true },
  ],
});

async function receive(
  request: APIRequestContext,
  baseURL: string,
  rows: Partial<DeliveryRow>[],
): Promise<void> {
  const supplier = { name: 'Example Agency', opensAfterDays: -90, closesAfterDays: 60 };
  await request.post(`${baseURL}/api/suppliers`, { data: supplier });
  const complete = rows.map((row) => ({
    medicine: 'Paracetamol 500 mg',
    batchNumber: 'P1',
    expiry: expiresIn(5),
    quantity: '10',
    purchasePrice: '18.40',
    mrp: '25.00',
    supplier: supplier.name,
    ...row,
  }));
  const saved = await request.post(`${baseURL}/api/deliveries`, {
    data: { rows: complete },
    headers: { 'Idempotency-Key': randomUUID() },
  });
  expect(saved.status(), await saved.text()).toBe(201);
}

/** Puts a medicine on the bill the way the staff do it, without the mouse. */
export async function addToBill(page: Page, medicine: string, quantity: number): Promise<void> {
  // The form for a delivery also has a field for the medicine, so the page has to be there first.
  await expect(page.getByRole('heading', { name: 'Billing', level: 1 })).toBeVisible();
  await page.getByRole('combobox', { name: 'Medicine' }).fill(medicine);
  await expect(page.getByRole('option').first()).toContainText(medicine);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: `Packs of ${medicine}` })).toBeFocused();
  await page.keyboard.type(String(quantity));
  await page.keyboard.press('Enter');
}
