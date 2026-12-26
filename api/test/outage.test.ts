import { once } from 'node:events';
import { type AddressInfo, type Socket, connect, createServer } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { type Store, openStore } from '../src/database.ts';
import { NOW, TIME_ZONE } from './now.ts';
import { newKey, useShop } from './shop.ts';

const shop = useShop('outage');

/** The app reaches MongoDB through this line, so that the test can cut it without stopping MongoDB. */
const line = createServer((app) => {
  const database = connect(27100, '127.0.0.1');
  for (const socket of [app, database]) {
    sockets.add(socket);
    socket.on('error', () => socket.destroy());
  }
  app.pipe(database).pipe(app);
});
const sockets = new Set<Socket>();
let port = 0;
let store: Store;

async function connectLine() {
  line.listen(port, '127.0.0.1');
  await once(line, 'listening');
  port = (line.address() as AddressInfo).port;
}

function cutLine() {
  line.close();
  for (const socket of sockets) socket.destroy();
  sockets.clear();
}

beforeAll(async () => {
  await connectLine();
  store = await openStore(`mongodb://127.0.0.1:${port}/expiry_first_test_outage?directConnection=true`);
});

afterAll(async () => {
  await store.client.close();
  cutLine();
});

test('while the database is away nothing is saved, and the same request is saved once it is back', async () => {
  // The app writes down why it answers with a 503, which would only clutter the output of the tests.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await shop.receive({ quantity: '10' });
  const { medicineId } = await shop.line('Paracetamol 500 mg', 1);
  const app = createApp(store, { timeZone: TIME_ZONE, clock: () => NOW.at });
  const key = newKey();
  const bill = () =>
    request(app)
      .post('/api/bills')
      .set('Idempotency-Key', key)
      .send({ lines: [{ medicineId, quantity: 3 }] });
  const away = { code: 'no_database', message: 'The database cannot be reached.' };

  cutLine();
  const page = await request(app).get('/api/overview');
  expect([page.status, page.body]).toEqual([503, { error: away }]);
  const refused = await bill();
  expect([refused.status, refused.body]).toEqual([503, { error: away }]);
  expect(await shop.quantities('P1')).toEqual([10]);

  await connectLine();
  expect((await bill()).status).toBe(201);
  expect((await bill()).status).toBe(200);
  expect(await shop.quantities('P1')).toEqual([7]);
  await shop.expectCleanLedger();
});
