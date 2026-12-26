import { cancelBill, saveBill } from '../src/billing.ts';
import { type Moment, momentAt } from '../src/calendar.ts';
import { correctBatch } from '../src/corrections.ts';
import type { Batch, Store } from '../src/database.ts';
import { nameKey } from '../src/names.ts';
import { saveDelivery } from '../src/receiving.ts';
import { saveReturn } from '../src/returns.ts';
import { addSupplier } from '../src/suppliers.ts';
import { FAST_MEDICINES, sampleDeliveries, sampleSuppliers } from './sample-plan.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_WITH_BILLS = 30;
const BILLS_A_DAY = 5;

/**
 * Loads the plan through the same functions that the app uses, at moments in the past, so that the history
 * of every batch is as real as one from a counter.
 */
export async function loadSample(store: Store, now: Date, timeZone: string): Promise<void> {
  const random = repeatableRandom(2026);
  let requests = 0;
  const nextKey = () => `sample-data-request-${++requests}`;
  const daysAgo = (days: number, minutes = 0): Moment =>
    momentAt(new Date(now.getTime() - days * DAY_MS - minutes * 60_000), timeZone);

  const { today } = momentAt(now, timeZone);
  for (const supplier of sampleSuppliers(today)) await addSupplier(store, supplier);
  for (const { receivedDaysAgo, rows } of sampleDeliveries(today)) {
    await saveDelivery(store, rows, nextKey(), daysAgo(receivedDaysAgo));
  }

  const medicines = await store.medicines.find({ key: { $in: FAST_MEDICINES.map(nameKey) } }).toArray();
  for (let day = DAYS_WITH_BILLS; day > 0; day--) {
    for (let bill = BILLS_A_DAY; bill > 0; bill--) {
      const lines = pickSome(medicines, 1 + Math.floor(random() * 3), random).map(({ _id }) => ({
        medicineId: _id,
        quantity: 1 + Math.floor(random() * 3),
        chosenByHand: false,
      }));
      const { document } = await saveBill(store, lines, nextKey(), daysAgo(day, 90 * bill));
      if (random() < 0.03) await cancelBill(store, document._id, daysAgo(day, 90 * bill - 10));
    }
  }

  const syrup = await batchOf(store, 'Dextromethorphan syrup 100 ml');
  await correctBatch(
    store,
    syrup._id,
    {
      expectedQuantity: syrup.quantity,
      countedQuantity: syrup.quantity - 1,
      expiry: syrup.expiryMonth,
      reason: 'damaged',
      note: 'One bottle broke.',
    },
    nextKey(),
    daysAgo(9),
  );
  const ointment = await batchOf(store, 'Povidone iodine ointment 20 g');
  await saveReturn(
    store,
    { supplierId: ointment.supplierId, batches: [{ batchId: ointment._id, quantity: ointment.quantity }] },
    nextKey(),
    daysAgo(6),
  );
  await store.settings.updateOne({ _id: 'shop' }, { $set: { sampleData: true } }, { upsert: true });
}

async function batchOf(store: Store, medicine: string): Promise<Batch> {
  const found = await store.medicines.findOne({ key: nameKey(medicine) });
  const batch = found && (await store.batches.findOne({ medicineId: found._id }));
  if (!batch) throw new Error(`The sample has no batch of ${medicine}.`);
  return batch;
}

function pickSome<T>(items: readonly T[], count: number, random: () => number): T[] {
  return items
    .map((item) => ({ item, order: random() }))
    .sort((a, b) => a.order - b.order)
    .slice(0, count)
    .map(({ item }) => item);
}

/** Math.random() cannot be started from a fixed number. This is mulberry32, and it gives the same bills each time. */
function repeatableRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}
