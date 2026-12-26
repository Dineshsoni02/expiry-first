import type { Filter, ObjectId } from 'mongodb';
import { type Day, addMonths, monthOf } from './calendar.ts';
import type { Batch, Store } from './database.ts';
import { isExpired } from './expiry.ts';
import { keyContains } from './names.ts';
import { notFound } from './refusal.ts';
import { returnWindow } from './return-window.ts';
import type { BatchDetail, BatchFilter, BatchPage, BatchRow } from './types.ts';

const PAGE_SIZE = 50;

export async function listBatches(
  store: Store,
  { search, show, page }: { search: string; show: BatchFilter; page: number },
  today: Day,
): Promise<BatchPage> {
  const filter = expiryFilter(show, today);
  const words = keyContains(search);
  if (words.length === 0) {
    filter.quantity = { $gt: 0 };
  } else {
    const medicines = await store.medicines
      .find({ $and: words })
      .project<{ _id: ObjectId }>({ _id: 1 })
      .toArray();
    filter.$or = [
      { medicineId: { $in: medicines.map(({ _id }) => _id) }, quantity: { $gt: 0 } },
      // Also with no packs left. When one turns up on the shelf after all, its count has to be corrected.
      { batchNumber: search.trim().toUpperCase() },
    ];
  }
  const total = await store.batches.countDocuments(filter);
  const batches = await store.batches
    .find(filter)
    .sort({ expiryMonth: 1, _id: 1 })
    .skip(page * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .toArray();
  return {
    batches: await describeBatches(store, batches, today),
    total,
    nextPage: (page + 1) * PAGE_SIZE < total ? page + 1 : null,
  };
}

function expiryFilter(show: BatchFilter, today: Day): Filter<Batch> {
  const month = monthOf(today);
  switch (show) {
    case 'all':
      return {};
    case 'expired':
      return { expiryMonth: { $lt: month } };
    case 'this-month':
      return { expiryMonth: month };
    case 'three-months':
      return { expiryMonth: { $gte: month, $lte: addMonths(month, 2) } };
    default:
      return { expiryMonth: show };
  }
}

/** One batch with every change of its quantity since it came in. */
export async function batchDetail(store: Store, batchId: ObjectId, today: Day): Promise<BatchDetail> {
  const batch = await store.batches.findOne({ _id: batchId });
  if (!batch) throw notFound('batch');
  const [row] = await describeBatches(store, [batch], today);
  if (!row) throw notFound('batch');
  const movements = await store.movements.find({ batchId }).sort({ sequence: -1 }).toArray();
  return {
    ...row,
    movements: movements.map(({ sequence, at, reason, sourceId, note, change, quantityAfter }) => ({
      sequence,
      at: at.toISOString(),
      reason,
      sourceId: sourceId.toHexString(),
      note,
      change,
      quantityAfter,
    })),
  };
}

/** Adds the names, the value and the return window to batches, in the same order. */
export async function describeBatches(store: Store, batches: Batch[], today: Day): Promise<BatchRow[]> {
  const medicines = await store.medicines
    .find({ _id: { $in: batches.map((batch) => batch.medicineId) } })
    .toArray();
  const suppliers = await store.suppliers.find().toArray();
  const names = new Map(medicines.map(({ _id, name }) => [_id.toHexString(), name]));
  const terms = new Map(suppliers.map((supplier) => [supplier._id.toHexString(), supplier]));

  return batches.map((batch) => {
    const supplier = terms.get(batch.supplierId.toHexString());
    if (!supplier) throw new Error(`Batch ${batch.batchNumber} has a supplier that does not exist.`);
    return {
      id: batch._id.toHexString(),
      medicineName: names.get(batch.medicineId.toHexString()) ?? '',
      batchNumber: batch.batchNumber,
      expiryMonth: batch.expiryMonth,
      expired: isExpired(batch.expiryMonth, today),
      quantity: batch.quantity,
      purchasePricePaise: batch.purchasePricePaise,
      mrpPaise: batch.mrpPaise,
      valuePaise: batch.quantity * batch.purchasePricePaise,
      supplierId: supplier._id.toHexString(),
      supplierName: supplier.name,
      returnWindow: returnWindow(batch.expiryMonth, supplier, today),
    };
  });
}
