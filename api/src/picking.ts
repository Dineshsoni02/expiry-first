import type { Month } from './calendar.ts';

interface Stock {
  expiryMonth: Month;
  quantity: number;
}

export interface Pick<T extends Stock> {
  batch: T;
  quantity: number;
}

/**
 * Takes the wanted quantity from the batches that expire first and splits it when one batch is not enough.
 * When all batches together hold less than wanted, the picks cover what there is. The counter shows what
 * this function returns, and the API runs it again on the stock at the moment of saving.
 */
export function pickFirstExpiry<T extends Stock>(batches: readonly T[], wanted: number): Pick<T>[] {
  const picks: Pick<T>[] = [];
  let missing = wanted;
  // The sort is stable, so batches of the same month stay in the order they came in.
  for (const batch of batches.toSorted((a, b) => a.expiryMonth.localeCompare(b.expiryMonth))) {
    const quantity = Math.min(batch.quantity, missing);
    if (quantity > 0) picks.push({ batch, quantity });
    missing -= quantity;
  }
  return picks;
}
