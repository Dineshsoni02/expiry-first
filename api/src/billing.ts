import type { ClientSession, ObjectId } from 'mongodb';
import type { Moment } from './calendar.ts';
import type { Batch, Bill, Store, StoredBillLine } from './database.ts';
import { isExpired } from './expiry.ts';
import { moveStock } from './ledger.ts';
import { type Pick, pickFirstExpiry } from './picking.ts';
import { Refusal, notFound } from './refusal.ts';
import { sellableBatches, toShelfBatch } from './shelf.ts';
import { type Saved, inTransaction, saveOnce } from './transaction.ts';
import type { LineProblem } from './types.ts';

export interface OrderLine {
  medicineId: ObjectId;
  quantity: number;
  /** The batches shown at the counter. Without them the batches that expire first are taken. */
  picks?: { batchId: ObjectId; quantity: number }[] | undefined;
  chosenByHand: boolean;
}

type Picked = { picks: Pick<Batch>[] } | { problem: LineProblem };

/**
 * Takes the stock and saves the bill in one transaction, so a bill is saved with all its stock or not at
 * all. Two counters that want the same last packs collide on the batch: one is saved, the other is run
 * again, sees what is left and is refused if that is not enough.
 */
export async function saveBill(
  store: Store,
  lines: OrderLine[],
  requestKey: string,
  { at, today }: Moment,
): Promise<Saved<Bill>> {
  let number: number | undefined;

  return saveOnce(store, store.bills, { key: requestKey, body: lines }, async (session, billId) => {
    const billLines: StoredBillLine[] = [];
    const problems: LineProblem[] = [];
    for (const line of lines) {
      const picked = await pickForLine(store, session, line, today);
      if ('problem' in picked) problems.push(picked.problem);
      else billLines.push(...(await toBillLines(store, session, line, picked.picks)));
    }
    if (problems.length > 0) throw cannotBill(problems);

    number ??= await nextBillNumber(store);
    await moveStock(
      store,
      session,
      billLines.map(({ batchId, quantity }) => ({ batchId, change: -quantity })),
      { reason: 'sold', sourceId: billId, note: `Bill ${number}`, at },
    );
    return {
      number,
      lines: billLines,
      packs: sum(billLines.map((line) => line.quantity)),
      totalPaise: sum(billLines.map((line) => line.amountPaise)),
      savedAt: at,
      cancelledAt: null,
    };
  });
}

/** Puts every pack back into the batch it came from. Cancelling a cancelled bill changes nothing. */
export async function cancelBill(store: Store, billId: ObjectId, { at }: Moment): Promise<Bill> {
  return inTransaction(store, async (session) => {
    const bill = await store.bills.findOneAndUpdate(
      { _id: billId, cancelledAt: null },
      { $set: { cancelledAt: at } },
      { session, returnDocument: 'after' },
    );
    if (!bill) {
      const cancelledBefore = await store.bills.findOne({ _id: billId }, { session });
      if (!cancelledBefore) throw notFound('bill');
      return cancelledBefore;
    }
    await moveStock(
      store,
      session,
      bill.lines.map(({ batchId, quantity }) => ({ batchId, change: quantity })),
      { reason: 'bill_cancelled', sourceId: billId, note: `Bill ${bill.number}`, at },
    );
    return bill;
  });
}

async function pickForLine(
  store: Store,
  session: ClientSession,
  line: OrderLine,
  today: Moment['today'],
): Promise<Picked> {
  const batches = await sellableBatches(store, [line.medicineId], today, session);
  const refuse = (problem: LineProblem['problem']): Picked => ({
    problem: { medicineId: line.medicineId.toHexString(), problem, batches: batches.map(toShelfBatch) },
  });

  if (line.chosenByHand) {
    const picks: Pick<Batch>[] = [];
    for (const { batchId, quantity } of line.picks ?? []) {
      const batch = batches.find(({ _id }) => _id.equals(batchId));
      if (!batch) return refuse(await whyNotSellable(store, session, batchId, today));
      if (batch.quantity < quantity) return refuse('batches_changed');
      picks.push({ batch, quantity });
    }
    return { picks };
  }

  const picks = pickFirstExpiry(batches, line.quantity);
  if (sum(picks.map((pick) => pick.quantity)) < line.quantity) return refuse('not_enough_stock');
  // The staff may already hold the packs from the batches on their screen, so a different split has to be
  // shown to them first.
  if (line.picks && !samePicks(line.picks, picks)) return refuse('batches_changed');
  return { picks };
}

async function whyNotSellable(
  store: Store,
  session: ClientSession,
  batchId: ObjectId,
  today: Moment['today'],
): Promise<LineProblem['problem']> {
  const batch = await store.batches.findOne({ _id: batchId }, { session });
  return batch && isExpired(batch.expiryMonth, today) ? 'expired_batch' : 'batches_changed';
}

function samePicks(shown: NonNullable<OrderLine['picks']>, picks: Pick<Batch>[]): boolean {
  return (
    shown.length === picks.length &&
    shown.every(({ batchId, quantity }) =>
      picks.some((pick) => pick.batch._id.equals(batchId) && pick.quantity === quantity),
    )
  );
}

async function toBillLines(
  store: Store,
  session: ClientSession,
  line: OrderLine,
  picks: Pick<Batch>[],
): Promise<StoredBillLine[]> {
  const medicine = await store.medicines.findOne({ _id: line.medicineId }, { session });
  if (!medicine) throw notFound('medicine');
  return picks.map(({ batch, quantity }) => ({
    medicineId: medicine._id,
    medicineName: medicine.name,
    batchId: batch._id,
    batchNumber: batch.batchNumber,
    expiryMonth: batch.expiryMonth,
    quantity,
    mrpPaise: batch.mrpPaise,
    amountPaise: quantity * batch.mrpPaise,
    chosenByHand: line.chosenByHand,
  }));
}

/**
 * Counts outside the transaction. Inside it, any two bills at the same moment would collide on the counter
 * even when they share no medicine. The price is a gap in the numbers when a bill is not saved.
 */
export async function nextBillNumber(store: Store): Promise<number> {
  const counter = await store.counters.findOneAndUpdate(
    { _id: 'bills' },
    { $inc: { last: 1 } },
    { returnDocument: 'after' },
  );
  if (!counter) throw new Error('The counter for bill numbers is missing.');
  return counter.last;
}

function cannotBill(lines: LineProblem[]): Refusal {
  const short = lines.some((line) => line.problem === 'not_enough_stock');
  return new Refusal(
    409,
    short ? 'not_enough_stock' : 'stock_changed',
    short
      ? 'There is not enough stock for this bill. Nothing was saved.'
      : 'The stock changed at another counter. Nothing was saved. Look at the batches again.',
    { lines },
  );
}

function sum(numbers: number[]): number {
  return numbers.reduce((total, number) => total + number, 0);
}
