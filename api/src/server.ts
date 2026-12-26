import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import { openStore } from './database.ts';

const config = readConfig();
const store = await openStore(config.mongoUrl);
const app = createApp(store, { timeZone: config.timeZone });

const server = app.listen(config.port, config.host, (error) => {
  if (error) throw error;
  console.log(`Expiry First is running on http://${config.host}:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void store.client.close());
  });
}
