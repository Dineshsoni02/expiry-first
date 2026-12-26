import type { ClientSession, ObjectId } from 'mongodb';
import { type Day, monthOf } from './calendar.ts';
import type { Batch, Store } from './database.ts';
import { keyContains, nameKey } from './names.ts';
import { pickFirstExpiry } from './picking.ts';
import { notFound } from './refusal.ts';
import type { MedicineHit, PickProposal } from './types.ts';

const MOST_HITS = 12;

/** The batches of a medicine that may be sold today, first expiry first. Expired batches are never among them. */
export function sellableBatches(
  store: Store,
  medicineId: ObjectId,
  today: Day,
  session?: ClientSession,
): Promise<Batch[]> {
  return store.batches
    .find(
      { medicineId, expiryMonth: { $gte: monthOf(today) }, quantity: { $gt: 0 } },
      session ? { session } : {},
    )
    .sort({ expiryMonth: 1, _id: 1 })
    .toArray();
}

export async function searchMedicines(store: Store, text: string, today: Day): Promise<MedicineHit[]> {
  const words = keyContains(text);
  if (words.length === 0) return [];
  const medicines = await store.medicines.find({ $and: words }).sort({ name: 1 }).limit(100).toArray();

  const start = nameKey(text);
  const hits = medicines
    .toSorted((a, b) => Number(b.key.startsWith(start)) - Number(a.key.startsWith(start)))
    .slice(0, MOST_HITS);

  const stock = await store.batches
    .aggregate<{ _id: ObjectId; available: number; firstExpiry: Batch['expiryMonth'] }>([
      {
        $match: {
          medicineId: { $in: hits.map((medicine) => medicine._id) },
          expiryMonth: { $gte: monthOf(today) },
          quantity: { $gt: 0 },
        },
      },
      {
        $group: {
          _id: '$medicineId',
          available: { $sum: '$quantity' },
          firstExpiry: { $min: '$expiryMonth' },
        },
      },
    ])
    .toArray();

  return hits.map((medicine) => {
    const inStock = stock.find((group) => group._id.equals(medicine._id));
    return {
      id: medicine._id.toHexString(),
      name: medicine.name,
      available: inStock?.available ?? 0,
      firstExpiry: inStock?.firstExpiry ?? null,
    };
  });
}

/** Tells the counter from which batches to take a quantity. */
export async function proposePicks(
  store: Store,
  medicineId: ObjectId,
  quantity: number,
  today: Day,
): Promise<PickProposal> {
  const medicine = await store.medicines.findOne({ _id: medicineId });
  if (!medicine) throw notFound('medicine');
  const batches = await sellableBatches(store, medicineId, today);
  return {
    medicineId: medicineId.toHexString(),
    medicineName: medicine.name,
    available: batches.reduce((sum, batch) => sum + batch.quantity, 0),
    picks: pickFirstExpiry(batches, quantity).map((pick) => ({
      batchId: pick.batch._id.toHexString(),
      quantity: pick.quantity,
    })),
    batches: batches.map((batch) => ({
      id: batch._id.toHexString(),
      batchNumber: batch.batchNumber,
      expiryMonth: batch.expiryMonth,
      quantity: batch.quantity,
      mrpPaise: batch.mrpPaise,
    })),
  };
}
