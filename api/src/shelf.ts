import type { ClientSession, ObjectId } from 'mongodb';
import { type Day, monthOf } from './calendar.ts';
import type { Batch, Store } from './database.ts';
import { keyContains, nameKey } from './names.ts';
import type { MedicineOnShelf, ShelfBatch } from './types.ts';

const MOST_HITS = 12;

/** The batches that may be sold today, first expiry first. Expired batches are never among them. */
export function sellableBatches(
  store: Store,
  medicineIds: ObjectId[],
  today: Day,
  session?: ClientSession,
): Promise<Batch[]> {
  return store.batches
    .find(
      { medicineId: { $in: medicineIds }, expiryMonth: { $gte: monthOf(today) }, quantity: { $gt: 0 } },
      session ? { session } : {},
    )
    .sort({ expiryMonth: 1, _id: 1 })
    .toArray();
}

export async function searchMedicines(store: Store, text: string, today: Day): Promise<MedicineOnShelf[]> {
  const words = keyContains(text);
  if (words.length === 0) return [];
  const medicines = await store.medicines.find({ $and: words }).sort({ name: 1 }).limit(100).toArray();

  const start = nameKey(text);
  const hits = medicines
    .toSorted((a, b) => Number(b.key.startsWith(start)) - Number(a.key.startsWith(start)))
    .slice(0, MOST_HITS);

  const batches = await sellableBatches(
    store,
    hits.map((medicine) => medicine._id),
    today,
  );
  return hits.map(({ _id, name }) => ({
    id: _id.toHexString(),
    name,
    batches: batches.filter((batch) => batch.medicineId.equals(_id)).map(toShelfBatch),
  }));
}

export function toShelfBatch({ _id, batchNumber, expiryMonth, quantity, mrpPaise }: Batch): ShelfBatch {
  return { id: _id.toHexString(), batchNumber, expiryMonth, quantity, mrpPaise };
}
