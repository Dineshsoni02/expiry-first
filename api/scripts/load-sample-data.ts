/** npm run sample-data [-- --replace | --remove] */
import { readConfig } from '../src/config.ts';
import { type Store, openStore } from '../src/database.ts';
import { loadSample } from './load-sample.ts';

const config = readConfig();
const store = await openStore(config.mongoUrl);
try {
  console.log(await run(store, process.argv[2]));
} finally {
  await store.client.close();
}

async function run(store: Store, option: string | undefined): Promise<string> {
  const isEmpty =
    (await store.batches.countDocuments()) === 0 && (await store.suppliers.countDocuments()) === 0;
  const isSample = (await store.settings.findOne({ _id: 'shop' }))?.sampleData ?? false;

  if (!isEmpty && !isSample) {
    process.exitCode = 1;
    return 'This database holds stock that is not sample data. Nothing was changed.';
  }
  if (!isEmpty && option === undefined) {
    return 'The sample data is already there. Add "-- --replace" to load it again for today, or "-- --remove" to delete it.';
  }
  await empty(store);
  if (option === '--remove') return 'The sample data is gone and the database is empty.';

  await loadSample(store, new Date(), config.timeZone);
  const batches = await store.batches.countDocuments();
  const bills = await store.bills.countDocuments();
  return `Loaded made-up sample data: ${batches} batches and ${bills} bills.`;
}

async function empty(store: Store): Promise<void> {
  for (const collection of await store.db.collections()) {
    if (collection.collectionName !== 'counters') await collection.deleteMany({});
  }
}
