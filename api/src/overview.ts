import { describeBatches } from './batches.ts';
import { type Day, addMonths, monthOf } from './calendar.ts';
import type { Store } from './database.ts';
import type { Action, Amount, BatchRow, Overview } from './types.ts';

const MONTHS_AHEAD = 12;
/** Packing a return and handing it to the salesman takes a few days, so the reminder comes early. */
const REMIND_DAYS_BEFORE_CLOSING = 14;

export async function overview(store: Store, today: Day): Promise<Overview> {
  const batches = await store.batches.find({ quantity: { $gt: 0 } }).toArray();
  return summarize(await describeBatches(store, batches, today), today);
}

export function summarize(rows: BatchRow[], today: Day): Overview {
  const thisMonth = monthOf(today);
  const lastMonth = addMonths(thisMonth, MONTHS_AHEAD - 1);
  const expired = rows.filter((row) => row.expired);
  const tooLate = expired.filter((row) => row.returnWindow.state === 'closed');
  const lastChance = rows.filter((row) => row.expiryMonth === thisMonth);

  const actions: Action[] = [
    ...closingWindows(rows),
    { kind: 'set_apart', ...amount(expired.filter((row) => !tooLate.includes(row))) },
    { kind: 'write_off', ...amount(tooLate) },
    { kind: 'last_month', month: thisMonth, ...amount(lastChance) },
  ];
  return {
    today,
    stock: amount(rows),
    expired: amount(expired),
    returnable: amount(rows.filter((row) => row.returnWindow.state === 'open')),
    months: Array.from({ length: MONTHS_AHEAD }, (_, index) => {
      const month = addMonths(thisMonth, index);
      return { month, ...amount(rows.filter((row) => row.expiryMonth === month)) };
    }),
    later: amount(rows.filter((row) => row.expiryMonth > lastMonth)),
    actions: actions.filter((action) => action.batches > 0),
  };
}

/** One reminder for each supplier and closing day, the most urgent first. */
function closingWindows(rows: BatchRow[]): Action[] {
  const closing = rows.filter(
    ({ returnWindow }) =>
      returnWindow.state === 'open' && returnWindow.daysLeft <= REMIND_DAYS_BEFORE_CLOSING,
  );
  return [...Map.groupBy(closing, (row) => `${row.returnWindow.closesOn} ${row.supplierId}`).values()]
    .flatMap((group) => {
      const [first] = group;
      if (!first) return [];
      const { supplierId, supplierName, returnWindow } = first;
      const { closesOn, daysLeft } = returnWindow;
      return [
        { kind: 'window_closing' as const, supplierId, supplierName, closesOn, daysLeft, ...amount(group) },
      ];
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

function amount(rows: BatchRow[]): Amount {
  return { batches: rows.length, valuePaise: rows.reduce((sum, row) => sum + row.valuePaise, 0) };
}
