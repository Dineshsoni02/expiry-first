/**
 * npm run oversell
 *
 * Fires bills at the same stock at the same moment and counts the packs that were sold but never existed,
 * once with the plain version in naive-bill.ts and once with the app's own saveBill. It works in a database
 * of its own and deletes it at the end.
 */
import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { ObjectId } from 'mongodb';
import { saveBill } from '../src/billing.ts';
import { type Moment, addMonths, momentAt, monthOf } from '../src/calendar.ts';
import { readConfig } from '../src/config.ts';
import { type Store, openStore } from '../src/database.ts';
import { printExpiry } from '../src/expiry.ts';
import { nameKey } from '../src/names.ts';
import { saveDelivery } from '../src/receiving.ts';
import { Refusal } from '../src/refusal.ts';
import { addSupplier } from '../src/suppliers.ts';
import { saveNaiveBill } from './naive-bill.ts';

const DATABASE = 'expiry_first_oversell';
const SUPPLIER = 'Measurement Supplier';

/** Saves a bill for some packs of a medicine, or nothing when there are not enough. */
type Sell = (store: Store, medicineId: ObjectId, packs: number, now: Moment) => Promise<void>;

interface Outcome {
  /** Packs on all bills that were saved. */
  sold: number;
  /** From the first bill of a round to the last answer, the median of all rounds. */
  medianMs: number;
}

interface Scenario {
  name: string;
  /** Packs in each batch at the start of every round. */
  batches: number[];
  bills: number;
  packsPerBill: number;
  rounds: number;
}

const SCENARIOS: Scenario[] = [
  { name: '1 bill for the last pack', batches: [1], bills: 1, packsPerBill: 1, rounds: 200 },
  { name: '2 bills for the last pack', batches: [1], bills: 2, packsPerBill: 1, rounds: 200 },
  {
    name: '3 bills of 2 packs, 4 left in 2 batches',
    batches: [3, 1],
    bills: 3,
    packsPerBill: 2,
    rounds: 200,
  },
  {
    name: '50 bills of 1 pack, 20 left in 3 batches',
    batches: [5, 5, 10],
    bills: 50,
    packsPerBill: 1,
    rounds: 20,
  },
];

const GAPS_MS = [0, 2, 5, 10, 20];

const config = readConfig();
const now = momentAt(new Date(), config.timeZone);
const store = await openEmptyStore();
try {
  await addSupplier(store, { name: SUPPLIER, opensAfterDays: 0, closesAfterDays: 30 });
  // The first operations open connections and fill caches, so they are not counted.
  await fire(store, saveNaiveBill, { name: '', batches: [10], bills: 50, packsPerBill: 1, rounds: 3 });

  const { version } = (await store.db.admin().serverInfo()) as { version: string };
  console.log(`MongoDB ${version}, Node ${process.versions.node}, ${process.platform}`);
  await compareVersions(store);
  await measureGaps(store);
} finally {
  await store.db.dropDatabase();
  await store.client.close();
}

async function compareVersions(store: Store): Promise<void> {
  const sales = [];
  const times = [];
  for (const scenario of SCENARIOS) {
    const stock = scenario.rounds * sum(scenario.batches);
    const naive = await fire(store, saveNaiveBill, scenario);
    const app = await fire(store, sellWithApp, scenario);
    // All of the stock is wanted in every scenario, so a safe version sells exactly that.
    if (app.sold !== stock) process.exitCode = 1;
    const compare = ({ sold }: Outcome) => `${sold} (${Math.max(0, sold - stock)} too many)`;
    sales.push([scenario.name, scenario.rounds, stock, compare(naive), compare(app)]);
    times.push([scenario.name, `${naive.medianMs.toFixed(0)} ms`, `${app.medianMs.toFixed(0)} ms`]);
  }
  printTable(
    'Packs sold when bills arrive at the same moment',
    ['Every round', 'Rounds', 'Packs in stock', 'Sold by read-then-write', 'Sold by this app'],
    sales,
  );
  printTable(
    'Median time until the last bill of a round is answered',
    ['Every round', 'Read-then-write', 'This app'],
    times,
  );
}

/** How close together two bills have to be for the plain version to sell the last pack twice. */
async function measureGaps(store: Store): Promise<void> {
  const rounds = 100;
  const rows = [];
  for (const gapMs of GAPS_MS) {
    const { sold } = await fire(
      store,
      saveNaiveBill,
      { name: '', batches: [1], bills: 2, packsPerBill: 1, rounds },
      gapMs,
    );
    rows.push([`${gapMs} ms`, `${sold - rounds} of ${rounds}`]);
  }
  printTable('The last pack sold twice by read-then-write', ['Second bill starts after', 'Sold twice'], rows);
}

/** Plays all rounds of a scenario, each with a new medicine. */
async function fire(store: Store, sell: Sell, scenario: Scenario, gapMs = 0): Promise<Outcome> {
  let sold = 0;
  const times: number[] = [];
  for (let round = 0; round < scenario.rounds; round++) {
    const medicineId = await stockUp(store, scenario.batches);
    const start = performance.now();
    await Promise.all(
      Array.from({ length: scenario.bills }, async (_, bill) => {
        await waitUntil(start + bill * gapMs);
        await sell(store, medicineId, scenario.packsPerBill, now);
      }),
    );
    times.push(performance.now() - start);
    const bills = await store.bills.find({ 'lines.medicineId': medicineId }).toArray();
    sold += sum(bills.map((bill) => bill.packs));
  }
  times.sort((a, b) => a - b);
  return { sold, medianMs: times[Math.floor(times.length / 2)] ?? 0 };
}

async function sellWithApp(store: Store, medicineId: ObjectId, packs: number, now: Moment): Promise<void> {
  const key = randomUUID();
  for (;;) {
    try {
      await saveBill(store, [{ medicineId, quantity: packs, chosenByHand: false }], key, now);
      return;
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      if (error.code === 'not_enough_stock') return;
      // The staff would press the button again, which sends the same key.
      if (error.code !== 'busy') throw error;
    }
  }
}

/** Adds a new medicine with one batch for each number of packs, each expiring a month after the last. */
async function stockUp(store: Store, batches: number[]): Promise<ObjectId> {
  const medicine = `Measurement ${randomUUID()}`;
  const rows = batches.map((quantity, index) => ({
    medicine,
    batchNumber: `M${index + 1}`,
    expiry: printExpiry(addMonths(monthOf(now.today), index + 1)),
    quantity: String(quantity),
    purchasePrice: '10',
    mrp: '15',
    supplier: SUPPLIER,
  }));
  await saveDelivery(store, rows, randomUUID(), now);
  const saved = await store.medicines.findOne({ key: nameKey(medicine) });
  if (!saved) throw new Error('The medicine was not saved.');
  return saved._id;
}

/** Timers on Windows are too coarse for a few milliseconds, so this looks at the clock between other work. */
async function waitUntil(time: number): Promise<void> {
  while (performance.now() < time) await setImmediate();
}

async function openEmptyStore(): Promise<Store> {
  const url = new URL(config.mongoUrl);
  url.pathname = DATABASE;
  const leftovers = await openStore(url.href);
  await leftovers.db.dropDatabase();
  await leftovers.client.close();
  return openStore(url.href, { minPoolSize: 50, maxPoolSize: 50 });
}

function printTable(title: string, header: string[], rows: (string | number)[][]): void {
  const lines = [header, header.map(() => '---'), ...rows].map((cells) => `| ${cells.join(' | ')} |`);
  console.log(`\n${title}\n\n${lines.join('\n')}`);
}

function sum(numbers: number[]): number {
  return numbers.reduce((total, number) => total + number, 0);
}
