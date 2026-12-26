import type { ObjectId } from 'mongodb';
import type { Moment, Month } from './calendar.ts';
import type { Correction, Store } from './database.ts';
import { printExpiry } from './expiry.ts';
import { moveStock } from './ledger.ts';
import { Refusal, notFound } from './refusal.ts';
import { type Saved, saveOnce } from './transaction.ts';
import type { CorrectionRequest } from './types.ts';

export type CorrectionOrder = CorrectionRequest & { expiry: Month };

/**
 * Sets a batch to what was counted on the shelf and to the expiry on the pack. Refused when somebody
 * changed the batch since the count.
 */
export async function correctBatch(
  store: Store,
  batchId: ObjectId,
  order: CorrectionOrder,
  requestKey: string,
  { at }: Moment,
): Promise<Saved<Correction>> {
  const { expectedQuantity, countedQuantity, expiry, reason, note } = order;
  const request = { key: requestKey, body: { batchId, ...order } };

  return saveOnce(store, store.corrections, request, async (session, correctionId) => {
    const batch = await store.batches.findOne({ _id: batchId }, { session });
    if (!batch) throw notFound('batch');
    if (batch.quantity !== expectedQuantity) {
      throw new Refusal(
        409,
        'stock_changed',
        `This batch now has ${batch.quantity} in stock instead of ${expectedQuantity}. Count it again.`,
      );
    }

    const changes = [{ batchId, change: countedQuantity - batch.quantity }];
    const notes = [note];
    if (expiry !== batch.expiryMonth) {
      // Packs of this batch that came at another price or from another supplier have the same expiry.
      const { medicineId, batchNumber } = batch;
      const siblings = await store.batches
        .find({ medicineId, batchNumber, _id: { $ne: batchId } }, { session })
        .toArray();
      changes.push(...siblings.map(({ _id }) => ({ batchId: _id, change: 0 })));
      await store.batches.updateMany(
        { medicineId, batchNumber },
        { $set: { expiryMonth: expiry } },
        { session },
      );
      notes.unshift(`Expiry ${printExpiry(batch.expiryMonth)} changed to ${printExpiry(expiry)}.`);
    }
    await moveStock(store, session, changes, {
      reason,
      sourceId: correctionId,
      note: notes.join(' ').trim(),
      at,
    });
    return {
      batchId,
      quantityBefore: batch.quantity,
      quantityAfter: countedQuantity,
      expiryBefore: batch.expiryMonth,
      expiryAfter: expiry,
      reason,
      note,
      savedAt: at,
    };
  });
}
