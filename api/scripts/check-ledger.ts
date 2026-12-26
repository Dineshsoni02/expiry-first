/** npm run check-ledger: recounts every batch from its movements. */
import { readConfig } from '../src/config.ts';
import { openStore } from '../src/database.ts';
import { findLedgerErrors } from '../src/ledger.ts';

const store = await openStore(readConfig().mongoUrl);
try {
  const errors = await findLedgerErrors(store);
  const batches = await store.batches.countDocuments();
  const movements = await store.movements.countDocuments();
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exitCode = 1;
  else console.log(`${batches} batches: every quantity is explained by its movements (${movements} in all).`);
} finally {
  await store.client.close();
}
