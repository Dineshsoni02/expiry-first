import { randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';
import { type OrderLine, saveBill } from '../src/billing.ts';
import { type Batch, type Store, openStore } from '../src/database.ts';
import { findLedgerErrors } from '../src/ledger.ts';
import { nameKey } from '../src/names.ts';
import { saveDelivery } from '../src/receiving.ts';
import type { DeliveryRow } from '../src/types.ts';
import { NOW } from './now.ts';

export function testDatabase(name: string): string {
  return `mongodb://127.0.0.1:27100/expiry_first_test_${name}?replicaSet=rs0`;
}

export function newKey(): string {
  return randomUUID();
}

export function row(changes: Partial<DeliveryRow> = {}): DeliveryRow {
  return {
    medicine: 'Paracetamol 500 mg',
    batchNumber: 'P1',
    expiry: '05/2027',
    quantity: '10',
    purchasePrice: '18.40',
    mrp: '25.00',
    supplier: 'Example Agency',
    ...changes,
  };
}

/** A shop with a database of its own in the real MongoDB, empty before each test of the file. */
export function useShop(name: string) {
  let store: Store;

  beforeAll(async () => {
    store = await openStore(testDatabase(name));
  });

  beforeEach(async () => {
    for (const collection of await store.db.collections()) {
      if (collection.collectionName !== 'counters') await collection.deleteMany({});
    }
    await store.suppliers.insertOne({
      _id: new ObjectId(),
      name: 'Example Agency',
      key: nameKey('Example Agency'),
      opensAfterDays: -90,
      closesAfterDays: 60,
    });
  });

  afterAll(async () => {
    await store.db.dropDatabase();
    await store.client.close();
  });

  async function batch(batchNumber: string): Promise<Batch> {
    const found = await store.batches.findOne({ batchNumber });
    if (!found) throw new Error(`There is no batch ${batchNumber}.`);
    return found;
  }

  return {
    get store() {
      return store;
    },
    batch,
    async receive(...rows: Partial<DeliveryRow>[]): Promise<void> {
      await saveDelivery(store, rows.map(row), newKey(), NOW);
    },
    async line(medicine: string, quantity: number, changes: Partial<OrderLine> = {}): Promise<OrderLine> {
      const found = await store.medicines.findOne({ key: nameKey(medicine) });
      if (!found) throw new Error(`There is no medicine ${medicine}.`);
      return { medicineId: found._id, quantity, chosenByHand: false, ...changes };
    },
    async bill(lines: OrderLine[], key = newKey(), moment = NOW) {
      return saveBill(store, lines, key, moment);
    },
    async quantities(...batchNumbers: string[]): Promise<number[]> {
      return Promise.all(batchNumbers.map(async (number) => (await batch(number)).quantity));
    },
    async expectCleanLedger(): Promise<void> {
      expect(await findLedgerErrors(store)).toEqual([]);
    },
  };
}
