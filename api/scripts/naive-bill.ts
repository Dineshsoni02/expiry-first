import { randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { nextBillNumber } from '../src/billing.ts';
import type { Moment } from '../src/calendar.ts';
import type { Store } from '../src/database.ts';
import { pickFirstExpiry } from '../src/picking.ts';
import { sellableBatches } from '../src/shelf.ts';

/**
 * Only for the measurement: a bill as it is often written first. It reads the stock, works out what is left
 * and writes that back. The picking is the app's own, so the two versions differ only in how they save.
 * Returns false when there is not enough.
 */
export async function saveNaiveBill(
  store: Store,
  medicineId: ObjectId,
  packs: number,
  { at, today }: Moment,
): Promise<boolean> {
  const batches = await sellableBatches(store, [medicineId], today);
  const picks = pickFirstExpiry(batches, packs);
  if (picks.reduce((sum, pick) => sum + pick.quantity, 0) < packs) return false;

  for (const { batch, quantity } of picks) {
    // Another counter may have changed the batch since it was read, and this overwrites that change.
    await store.batches.updateOne({ _id: batch._id }, { $set: { quantity: batch.quantity - quantity } });
  }
  await store.bills.insertOne({
    _id: new ObjectId(),
    requestKey: randomUUID(),
    requestHash: '',
    number: await nextBillNumber(store),
    lines: picks.map(({ batch, quantity }) => ({
      medicineId,
      medicineName: '',
      batchId: batch._id,
      batchNumber: batch.batchNumber,
      expiryMonth: batch.expiryMonth,
      quantity,
      mrpPaise: batch.mrpPaise,
      amountPaise: quantity * batch.mrpPaise,
      chosenByHand: false,
    })),
    packs,
    totalPaise: picks.reduce((sum, { batch, quantity }) => sum + quantity * batch.mrpPaise, 0),
    savedAt: at,
    cancelledAt: null,
  });
  return true;
}
