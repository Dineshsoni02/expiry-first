import { type ClientSession, ObjectId } from 'mongodb';
import type { Moment } from './calendar.ts';
import type { Batch, Delivery, Medicine, Store } from './database.ts';
import { type Known, type ReadRow, checkRows, lookUp } from './delivery-check.ts';
import { moveStock } from './ledger.ts';
import { Refusal } from './refusal.ts';
import { type Saved, saveOnce } from './transaction.ts';
import type { DeliveryRow } from './types.ts';

/** Saves all rows or none. The rows are checked again, because the check on the screen may be old. */
export async function saveDelivery(
  store: Store,
  rows: DeliveryRow[],
  requestKey: string,
  { at, today }: Moment,
): Promise<Saved<Delivery>> {
  return saveOnce(store, store.deliveries, { key: requestKey, body: rows }, async (session, deliveryId) => {
    const known = await lookUp(store, rows, session);
    const checked = checkRows(rows, known, today);
    const read = checked.map((row) => row.read).filter((row) => row !== null);
    if (read.length < rows.length) {
      throw new Refusal(400, 'wrong_rows', 'Some rows need a correction. Nothing was saved.', {
        rows: checked.map(({ row }) => row),
      });
    }

    const lines = await addMissing(store, session, read, known);
    await moveStock(
      store,
      session,
      lines.map(({ batchId, quantity }) => ({ batchId, change: quantity })),
      { reason: 'received', sourceId: deliveryId, note: '', at },
    );
    return {
      lines,
      packs: read.reduce((sum, row) => sum + row.quantity, 0),
      valuePaise: read.reduce((sum, row) => sum + row.quantity * row.purchasePricePaise, 0),
      savedAt: at,
    };
  });
}

/**
 * Finds the batch for each row and adds medicines and batches that are new, still without any stock.
 * A row belongs to a batch that is already there when the supplier and both prices are the same too.
 */
async function addMissing(
  store: Store,
  session: ClientSession,
  rows: ReadRow[],
  known: Known,
): Promise<Delivery['lines']> {
  const medicines = new Map(known.medicines);
  const batches = new Map(known.batches.map((batch) => [identityOf(batch), batch]));
  const newMedicines: Medicine[] = [];
  const newBatches: Batch[] = [];

  const lines = rows.map((row) => {
    let medicine = medicines.get(row.medicineKey);
    if (!medicine) {
      medicine = { _id: new ObjectId(), name: row.medicineName, key: row.medicineKey };
      medicines.set(medicine.key, medicine);
      newMedicines.push(medicine);
    }
    const { batchNumber, expiryMonth, supplierId, purchasePricePaise, mrpPaise, quantity } = row;
    const wanted = { medicineId: medicine._id, batchNumber, supplierId, purchasePricePaise, mrpPaise };
    let batch = batches.get(identityOf(wanted));
    if (!batch) {
      batch = { _id: new ObjectId(), ...wanted, expiryMonth, quantity: 0, changes: 0 };
      batches.set(identityOf(batch), batch);
      newBatches.push(batch);
    }
    return { batchId: batch._id, quantity };
  });

  if (newMedicines.length > 0) await store.medicines.insertMany(newMedicines, { session });
  if (newBatches.length > 0) await store.batches.insertMany(newBatches, { session });
  return lines;
}

/** What makes two deliveries the same batch. The database has a unique index on these fields. */
function identityOf(batch: Omit<Batch, '_id' | 'expiryMonth' | 'quantity' | 'changes'>): string {
  const { medicineId, batchNumber, supplierId, purchasePricePaise, mrpPaise } = batch;
  return JSON.stringify([medicineId, batchNumber, supplierId, purchasePricePaise, mrpPaise]);
}
