import type { ObjectId } from 'mongodb';
import { describeBatches } from './batches.ts';
import type { Day, Moment } from './calendar.ts';
import type { Store, SupplierReturn } from './database.ts';
import { moveStock } from './ledger.ts';
import { Refusal, notFound } from './refusal.ts';
import { toSupplierView } from './suppliers.ts';
import { type Saved, saveOnce } from './transaction.ts';
import type { ReturnsPage, SavedReturn, SupplierReturns } from './types.ts';

const RECENT_RETURNS = 10;

export async function returnsPage(store: Store, today: Day): Promise<ReturnsPage> {
  const suppliers = await store.suppliers.find().toArray();
  const batches = await store.batches
    .find({ quantity: { $gt: 0 } })
    .sort({ expiryMonth: 1, _id: 1 })
    .toArray();
  const rows = await describeBatches(store, batches, today);

  const open = suppliers
    .map((supplier): SupplierReturns => {
      const view = toSupplierView(supplier);
      const own = rows.filter((row) => row.supplierId === view.id && row.returnWindow.state === 'open');
      return { supplier: view, batches: own, valuePaise: own.reduce((sum, row) => sum + row.valuePaise, 0) };
    })
    .filter((group) => group.batches.length > 0)
    .sort((a, b) => firstClosing(a).localeCompare(firstClosing(b)));

  const names = new Map(suppliers.map(({ _id, name }) => [_id.toHexString(), name]));
  const recent = await store.returns.find().sort({ savedAt: -1 }).limit(RECENT_RETURNS).toArray();
  return {
    open,
    tooLate: rows.filter((row) => row.expired && row.returnWindow.state === 'closed'),
    recent: recent.map((saved) => toSavedReturn(saved, names.get(saved.supplierId.toHexString()) ?? '')),
  };
}

/** Batches are sorted by expiry and share the terms of one supplier, so the first one closes first. */
function firstClosing({ batches }: SupplierReturns): string {
  return batches[0]?.returnWindow.closesOn ?? '';
}

/**
 * Takes batches out of the stock because they went back to their supplier. The return window is not checked
 * here: when a supplier makes an exception, the packs have left the shop all the same.
 */
export async function saveReturn(
  store: Store,
  request: { supplierId: ObjectId; batches: { batchId: ObjectId; quantity: number }[] },
  requestKey: string,
  { at, today }: Moment,
): Promise<Saved<SupplierReturn>> {
  return saveOnce(store, store.returns, { key: requestKey, body: request }, async (session, returnId) => {
    const supplier = await store.suppliers.findOne({ _id: request.supplierId }, { session });
    if (!supplier) throw notFound('supplier');
    const ids = request.batches.map(({ batchId }) => batchId);
    const batches = await store.batches
      .find({ _id: { $in: ids }, supplierId: supplier._id }, { session })
      .toArray();
    const rows = await describeBatches(store, batches, today);

    const lines = request.batches.map(({ batchId, quantity }) => {
      const row = rows.find(({ id }) => id === batchId.toHexString());
      if (!row) throw notFound('batch at this supplier');
      if (row.quantity !== quantity) {
        throw new Refusal(
          409,
          'stock_changed',
          `Batch ${row.batchNumber} now has ${row.quantity} in stock instead of ${quantity}. Nothing was saved.`,
        );
      }
      return { batchId, quantity, valuePaise: row.valuePaise };
    });
    await moveStock(
      store,
      session,
      lines.map(({ batchId, quantity }) => ({ batchId, change: -quantity })),
      { reason: 'returned', sourceId: returnId, note: supplier.name, at },
    );
    return {
      supplierId: supplier._id,
      lines,
      packs: lines.reduce((sum, line) => sum + line.quantity, 0),
      valuePaise: lines.reduce((sum, line) => sum + line.valuePaise, 0),
      savedAt: at,
    };
  });
}

export function toSavedReturn(saved: SupplierReturn, supplierName: string): SavedReturn {
  return {
    id: saved._id.toHexString(),
    savedAt: saved.savedAt.toISOString(),
    supplierName,
    batches: saved.lines.length,
    packs: saved.packs,
    valuePaise: saved.valuePaise,
  };
}
