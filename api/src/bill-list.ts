import type { ObjectId } from 'mongodb';
import type { Bill, Store } from './database.ts';
import { notFound } from './refusal.ts';
import type { BillDetail, BillSummary } from './types.ts';

const PAGE_SIZE = 50;

/** The latest bills, or those before a bill number. */
export async function listBills(store: Store, before?: number): Promise<BillSummary[]> {
  const bills = await store.bills
    .find(before === undefined ? {} : { number: { $lt: before } })
    .sort({ number: -1 })
    .limit(PAGE_SIZE)
    .toArray();
  return bills.map(toBillSummary);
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
