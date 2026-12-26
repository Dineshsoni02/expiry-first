import request from 'supertest';
import { beforeAll, expect, test } from 'vitest';
import { createApp } from '../src/app.ts';
import { pickFirstExpiry } from '../src/picking.ts';
import type { BillDetail, ErrorBody, MedicineOnShelf } from '../src/types.ts';
import { NOW, TIME_ZONE } from './now.ts';
import { newKey, useShop } from './shop.ts';

const shop = useShop('http');
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  app = createApp(shop.store, { timeZone: TIME_ZONE, clock: () => NOW.at });
});

test('bills what the counter was told to take', async () => {
  await shop.receive(
    { batchNumber: 'EARLY', expiry: '01/2027', quantity: '1' },
    { batchNumber: 'LATE', expiry: '05/2027', quantity: '5' },
  );
  const found = await request(app).get('/api/medicines').query({ search: 'para' });
  const [medicine] = found.body as MedicineOnShelf[];
  if (!medicine) throw new Error('The search found nothing.');
  const picks = pickFirstExpiry(medicine.batches, 2).map(({ batch, quantity }) => ({
    batchId: batch.id,
    quantity,
  }));

  const send = () =>
    request(app)
      .post('/api/bills')
      .set('Idempotency-Key', 'one-and-the-same-key')
      .send({ lines: [{ medicineId: medicine.id, quantity: 2, picks }] });

  const first = await send();
  expect(first.status).toBe(201);
  expect((first.body as BillDetail).lines.map((line) => line.batchNumber)).toEqual(['EARLY', 'LATE']);
  const second = await send();
  expect(second.status).toBe(200);
  expect(second.body).toEqual(first.body);
  expect(await shop.quantities('EARLY', 'LATE')).toEqual([0, 4]);

  const cancelled = await request(app).post(`/api/bills/${(first.body as BillDetail).id}/cancel`);
  expect(cancelled.body).toMatchObject({ cancelledAt: NOW.at.toISOString() });
  expect(await shop.quantities('EARLY', 'LATE')).toEqual([1, 5]);
});

test('says for each line of a bill what is wrong', async () => {
  await shop.receive({ quantity: '1' });
  const { medicineId } = await shop.line('Paracetamol 500 mg', 1);

  const answer = await request(app)
    .post('/api/bills')
    .set('Idempotency-Key', newKey())
    .send({ lines: [{ medicineId, quantity: 2 }] });

  expect(answer.status).toBe(409);
  expect((answer.body as ErrorBody).error).toMatchObject({
    code: 'not_enough_stock',
    lines: [
      { medicineId: medicineId.toHexString(), problem: 'not_enough_stock', batches: [{ quantity: 1 }] },
    ],
  });
});

test('checks a CSV file without saving it', async () => {
  const csv =
    'medicine,batch,expiry,quantity,purchase price,mrp,supplier\nZinc 20 mg,Z1,03/2027,x,5,8,Nobody\n';
  const answer = await request(app).post('/api/deliveries/check').send({ csv });
  expect(answer.status).toBe(200);
  expect(answer.body).toMatchObject({
    unknownSuppliers: ['Nobody'],
    rows: [{ problems: [{ field: 'quantity' }, { field: 'supplier' }] }],
  });
  expect(await shop.store.batches.countDocuments()).toBe(0);
});

const ID = '0123456789abcdef01234567';
test.each<[string, string, object, string]>([
  ['no lines', '/api/bills', { lines: [] }, 'lines'],
  ['half a pack', '/api/bills', { lines: [{ medicineId: ID, quantity: 0.5 }] }, 'lines.0.quantity'],
  [
    'a query as id',
    '/api/bills',
    { lines: [{ medicineId: { $ne: '' }, quantity: 1 }] },
    'lines.0.medicineId',
  ],
  [
    'picks that do not add up',
    '/api/bills',
    { lines: [{ medicineId: ID, quantity: 3, picks: [{ batchId: ID, quantity: 1 }] }] },
    'lines.0',
  ],
  [
    'a medicine twice',
    '/api/bills',
    {
      lines: [
        { medicineId: ID, quantity: 1 },
        { medicineId: ID, quantity: 1 },
      ],
    },
    'lines',
  ],
  [
    'a window that closes before it opens',
    '/api/suppliers',
    { name: 'S', opensAfterDays: 10, closesAfterDays: 5 },
    'closesAfterDays',
  ],
])('refuses %s', async (_what, address, body, field) => {
  const answer = await request(app).post(address).set('Idempotency-Key', newKey()).send(body);
  expect(answer.status).toBe(400);
  expect((answer.body as ErrorBody).error.fields?.[0]?.field).toBe(field);
});

test('a bill needs a request key', async () => {
  const answer = await request(app)
    .post('/api/bills')
    .send({ lines: [{ medicineId: ID, quantity: 1 }] });
  expect(answer.status).toBe(400);
  expect((answer.body as ErrorBody).error.code).toBe('missing_key');
});

test('two suppliers cannot have the same name', async () => {
  const supplier = { name: 'example-agency', opensAfterDays: 0, closesAfterDays: 30 };
  const answer = await request(app).post('/api/suppliers').send(supplier);
  expect(answer.status).toBe(409);
  expect((answer.body as ErrorBody).error.fields?.[0]?.field).toBe('name');
});

test('a page of another website cannot send requests', async () => {
  const address = `/api/bills/${ID}/cancel`;
  const send = (origin: string) =>
    request(app).post(address).set('Host', 'shop.local:4100').set('Origin', origin);
  expect((await send('https://elsewhere.example')).status).toBe(403);
  expect((await send('null')).status).toBe(403);
  // From the shop's own page the request gets through, and there is no such bill.
  expect((await send('http://shop.local:4100')).status).toBe(404);
});

test('a website that points its own name at this server gets nothing', async () => {
  const read = async (host: string) => (await request(app).get('/api/suppliers').set('Host', host)).status;
  for (const host of [
    'elsewhere.example:4100',
    'localhost.elsewhere.example',
    '127.0.0.1.elsewhere.example',
  ]) {
    expect(await read(host), host).toBe(403);
  }
  for (const host of [
    '127.0.0.1:4100',
    'localhost:4100',
    '[::1]:4100',
    '192.168.1.20:4100',
    'shop-pc:4100',
  ]) {
    expect(await read(host), host).toBe(200);
  }
});

test('mistakes in the request get an answer that says so', async () => {
  const post = () => request(app).post('/api/suppliers').set('Content-Type', 'application/json');
  expect((await post().send('{"name":')).status).toBe(400);
  expect((await post().send(JSON.stringify({ name: 'x'.repeat(2_000_000) }))).status).toBe(413);
  expect((await request(app).get('/api/bills/not-an-id')).status).toBe(400);
  expect((await request(app).get(`/api/bills/${ID}`)).status).toBe(404);
  expect((await request(app).get('/api/nothing')).status).toBe(404);
});
