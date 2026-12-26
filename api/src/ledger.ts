import { type ClientSession, ObjectId } from 'mongodb';
import type { Movement, Store } from './database.ts';
import { Refusal } from './refusal.ts';

export interface StockChange {
  batchId: ObjectId;
  /** Packs that come in, or a negative number for packs that go out. */
  change: number;
}

/**
 * Changes the quantity of batches and writes down why. Nothing else in the app touches a quantity.
 * Fails when a batch holds less than is taken from it, which undoes the whole transaction.
 */
export async function moveStock(
  store: Store,
  session: ClientSession,
  changes: StockChange[],
  cause: Pick<Movement, 'reason' | 'sourceId' | 'note' | 'at'>,
): Promise<void> {
  const movements: Movement[] = [];
  for (const { batchId, change } of changes) {
    const batch = await store.batches.findOneAndUpdate(
      { _id: batchId, quantity: { $gte: Math.max(0, -change) } },
      { $inc: { quantity: change, changes: 1 } },
      { session, returnDocument: 'after' },
    );
    if (!batch) {
      throw new Refusal(
        409,
        'stock_changed',
        'A batch holds fewer packs than before. Look at the stock again.',
      );
    }
    movements.push({
      _id: new ObjectId(),
      batchId,
      sequence: batch.changes,
      change,
      quantityAfter: batch.quantity,
      ...cause,
    });
  }
  await store.movements.insertMany(movements, { session });
}

/**
 * Recounts every batch from its movements and every bill from the batches it took. An empty list means
 * that each quantity on the shelf can be explained.
 */
export async function findLedgerErrors(store: Store): Promise<string[]> {
  const errors: string[] = [];
  for await (const batch of store.batches.find()) {
    const movements = await store.movements.find({ batchId: batch._id }).sort({ sequence: 1 }).toArray();
    let quantity = 0;
    movements.forEach((movement, index) => {
      quantity += movement.change;
      if (movement.sequence !== index + 1 || movement.quantityAfter !== quantity) {
        errors.push(
          `Batch ${batch.batchNumber}: movement ${movement.sequence} does not follow the one before.`,
        );
      }
    });
    if (quantity !== batch.quantity || movements.length !== batch.changes) {
      errors.push(
        `Batch ${batch.batchNumber}: ${batch.quantity} in stock, but the movements add up to ${quantity}.`,
      );
    }
  }

  const onBills = new Map<string, number>();
  for await (const bill of store.bills.find({ cancelledAt: null })) {
    for (const line of bill.lines) add(onBills, line.batchId, line.quantity);
  }
  const taken = new Map<string, number>();
  for await (const movement of store.movements.find({ reason: { $in: ['sold', 'bill_cancelled'] } })) {
    add(taken, movement.batchId, -movement.change);
  }
  for (const id of new Set([...onBills.keys(), ...taken.keys()])) {
    const billed = onBills.get(id) ?? 0;
    const sold = taken.get(id) ?? 0;
    if (billed !== sold)
      errors.push(`Batch ${id}: ${sold} left the shelf for bills, but the bills say ${billed}.`);
  }
  return errors;
}

function add(totals: Map<string, number>, id: ObjectId, quantity: number): void {
  const key = id.toHexString();
  totals.set(key, (totals.get(key) ?? 0) + quantity);
}
