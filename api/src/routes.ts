import { type Request, type Response, Router } from 'express';
import { batchDetail, listBatches } from './batches.ts';
import { findBill, listBills, toBillDetail } from './bill-list.ts';
import { cancelBill, saveBill } from './billing.ts';
import { type Moment, momentAt } from './calendar.ts';
import { correctBatch } from './corrections.ts';
import type { Store } from './database.ts';
import { readDeliveryCsv } from './delivery-csv.ts';
import { overview } from './overview.ts';
import { checkDelivery } from './delivery-check.ts';
import { saveDelivery } from './receiving.ts';
import { Refusal } from './refusal.ts';
import * as requests from './requests.ts';
import { returnsPage, saveReturn, toSavedReturn } from './returns.ts';
import { proposePicks, searchMedicines } from './shelf.ts';
import { addSupplier, changeSupplier, listSuppliers } from './suppliers.ts';
import type * as types from './types.ts';

/** Every address of the API. The functions behind them know nothing about HTTP. */
export function apiRoutes(store: Store, timeZone: string, clock: () => Date): Router {
  const api = Router();
  const now = (): Moment => momentAt(clock(), timeZone);

  api.get('/shop', async (_req, res: Response<types.ShopInfo>) => {
    const settings = await store.settings.findOne({ _id: 'shop' });
    res.json({ today: now().today, timeZone, sampleData: settings?.sampleData ?? false });
  });

  api.get('/overview', async (_req, res: Response<types.Overview>) => {
    res.json(await overview(store, now().today));
  });

  api.get('/medicines', async (req, res: Response<types.MedicineHit[]>) => {
    const { search } = requests.medicineQuery.parse(req.query);
    res.json(await searchMedicines(store, search, now().today));
  });

  api.get('/medicines/:id/picks', async (req, res: Response<types.PickProposal>) => {
    const { quantity } = requests.pickQuery.parse(req.query);
    res.json(await proposePicks(store, idOf(req), quantity, now().today));
  });

  api.post('/bills', async (req, res: Response<types.BillDetail>) => {
    const { lines } = requests.billRequest.parse(req.body);
    const { document, repeated } = await saveBill(store, lines, keyOf(req), now());
    res.status(repeated ? 200 : 201).json(toBillDetail(document));
  });

  api.get('/bills', async (req, res: Response<types.BillSummary[]>) => {
    const { before } = requests.billQuery.parse(req.query);
    res.json(await listBills(store, before));
  });

  api.get('/bills/:id', async (req, res: Response<types.BillDetail>) => {
    res.json(await findBill(store, idOf(req)));
  });

  api.post('/bills/:id/cancel', async (req, res: Response<types.BillDetail>) => {
    res.json(toBillDetail(await cancelBill(store, idOf(req), now())));
  });

  api.post('/deliveries/check', async (req, res: Response<types.DeliveryCheck>) => {
    const body = requests.checkRequest.parse(req.body);
    const rows = 'csv' in body ? requests.deliveryRows.parse(readDeliveryCsv(body.csv)) : body.rows;
    res.json(await checkDelivery(store, rows, now().today));
  });

  api.post('/deliveries', async (req, res: Response<types.SavedDelivery>) => {
    const { rows } = requests.deliveryRequest.parse(req.body);
    const { document, repeated } = await saveDelivery(store, rows, keyOf(req), now());
    res.status(repeated ? 200 : 201).json({
      id: document._id.toHexString(),
      savedAt: document.savedAt.toISOString(),
      batches: document.lines.length,
      packs: document.packs,
      valuePaise: document.valuePaise,
    });
  });

  api.get('/batches', async (req, res: Response<types.BatchPage>) => {
    res.json(await listBatches(store, requests.batchQuery.parse(req.query), now().today));
  });

  api.get('/batches/:id', async (req, res: Response<types.BatchDetail>) => {
    res.json(await batchDetail(store, idOf(req), now().today));
  });

  api.post('/batches/:id/corrections', async (req, res: Response<types.BatchDetail>) => {
    const correction = requests.correctionRequest.parse(req.body);
    const { repeated } = await correctBatch(store, idOf(req), correction, keyOf(req), now());
    res.status(repeated ? 200 : 201).json(await batchDetail(store, idOf(req), now().today));
  });

  api.get('/returns', async (_req, res: Response<types.ReturnsPage>) => {
    res.json(await returnsPage(store, now().today));
  });

  api.post('/returns', async (req, res: Response<types.SavedReturn>) => {
    const request = requests.returnRequest.parse(req.body);
    const { document, repeated } = await saveReturn(store, request, keyOf(req), now());
    const supplier = await store.suppliers.findOne({ _id: document.supplierId });
    res.status(repeated ? 200 : 201).json(toSavedReturn(document, supplier?.name ?? ''));
  });

  api.get('/suppliers', async (_req, res: Response<types.SupplierView[]>) => {
    res.json(await listSuppliers(store));
  });

  api.post('/suppliers', async (req, res: Response<types.SupplierView>) => {
    res.status(201).json(await addSupplier(store, requests.supplierRequest.parse(req.body)));
  });

  api.put('/suppliers/:id', async (req, res: Response<types.SupplierView>) => {
    res.json(await changeSupplier(store, idOf(req), requests.supplierRequest.parse(req.body)));
  });

  return api;
}

function idOf(req: Request) {
  return requests.objectId.parse(req.params.id);
}

function keyOf(req: Request): string {
  const key = requests.requestKey.safeParse(req.get('Idempotency-Key'));
  if (!key.success) {
    throw new Refusal(
      400,
      'missing_key',
      'Send an Idempotency-Key header of 16 to 64 letters, digits or hyphens, and the same one when you repeat the request.',
    );
  }
  return key.data;
}
