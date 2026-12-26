import { describe, expect, test } from 'vitest';
import { loadSample } from '../scripts/load-sample.ts';
import { sampleDeliveries, sampleSuppliers } from '../scripts/sample-plan.ts';
import { type Day, addDays } from '../src/calendar.ts';
import { isExpired, parseExpiry } from '../src/expiry.ts';
import { overview } from '../src/overview.ts';
import { returnWindow } from '../src/return-window.ts';
import { NOW, TIME_ZONE } from './now.ts';
import { useShop } from './shop.ts';

const shop = useShop('sample');

function statesOn(today: Day): Set<string> {
  const terms = new Map(sampleSuppliers(today).map((supplier) => [supplier.name, supplier]));
  const states = new Set<string>();
  for (const { rows } of sampleDeliveries(today)) {
    for (const row of rows) {
      const month = parseExpiry(row.expiry);
      const supplier = terms.get(row.supplier);
      if (!month || !supplier) throw new Error(`Cannot read the sample row ${JSON.stringify(row)}.`);
      const { state, daysLeft } = returnWindow(month, supplier, today);
      const closing = state === 'open' && daysLeft <= 14 ? ', closing soon' : '';
      states.add(`${isExpired(month, today) ? 'expired' : 'usable'}, window ${state}${closing}`);
    }
  }
  return states;
}

describe('the sample data', () => {
  test('shows every state, whichever day it is loaded', () => {
    for (let day: Day = '2026-12-26'; day < '2029-01-01'; day = addDays(day, 1)) {
      expect([...statesOn(day)], day).toEqual(
        expect.arrayContaining([
          'expired, window closed',
          'expired, window open',
          'expired, window open, closing soon',
          'usable, window open',
          'usable, window not_open',
        ]),
      );
    }
  });

  test('is loaded through the real functions, so every quantity can be explained', async () => {
    await shop.store.suppliers.deleteMany({});
    await loadSample(shop.store, NOW.at, TIME_ZONE);

    await shop.expectCleanLedger();
    const { actions } = await overview(shop.store, NOW.today);
    expect(actions.map((action) => action.kind)).toEqual([
      'window_closing',
      'set_apart',
      'write_off',
      'last_month',
    ]);
  }, 60_000);
});
