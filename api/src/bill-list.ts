import type { ObjectId } from 'mongodb';
import type { Bill, Store } from './database.ts';
import { notFound } from './refusal.ts';
import type { BillDetail, BillPage, BillSummary } from './types.ts';

const PAGE_SIZE = 50;

/** The latest bills, or those before a bill number. */
export async function listBills(store: Store, before?: number): Promise<BillPage> {
  // One more than a page holds, to know whether another page follows.
  const found = await store.bills
    .find(before === undefined ? {} : { number: { $lt: before } })
    .sort({ number: -1 })
    .limit(PAGE_SIZE + 1)
    .toArray();
  const bills = found.slice(0, PAGE_SIZE);
  return {
    bills: bills.map(toBillSummary),
    nextBefore: found.length > PAGE_SIZE ? (bills.at(-1)?.number ?? null) : null,
  };
}

export async function findBill(store: Store, id: ObjectId): Promise<BillDetail> {
  const bill = await store.bills.findOne({ _id: id });
  if (!bill) throw notFound('bill');
  return toBillDetail(bill);
}

function toBillSummary(bill: Bill): BillSummary {
  return {
    id: bill._id.toHexString(),
    number: bill.number,
    savedAt: bill.savedAt.toISOString(),
    cancelledAt: bill.cancelledAt?.toISOString() ?? null,
    packs: bill.packs,
    totalPaise: bill.totalPaise,
  };
}

export function toBillDetail(bill: Bill): BillDetail {
  return {
    ...toBillSummary(bill),
    lines: bill.lines.map((line) => ({
      ...line,
      medicineId: line.medicineId.toHexString(),
      batchId: line.batchId.toHexString(),
    })),
  };
}
