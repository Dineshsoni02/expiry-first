import {
  type Collection,
  type Db,
  type IndexDescription,
  MongoClient,
  type MongoClientOptions,
  type ObjectId,
} from 'mongodb';
import type { Month } from './calendar.ts';
import type { ReturnTerms } from './return-window.ts';
import type { BillLine, CorrectionReason, MovementReason } from './types.ts';

export interface Medicine {
  _id: ObjectId;
  name: string;
  /** The name without case, spaces and hyphens, so that "DOLO-650" and "Dolo 650" are one medicine. */
  key: string;
}

export interface Supplier extends ReturnTerms {
  _id: ObjectId;
  name: string;
  key: string;
}

/** Packs of one medicine with the same batch number, supplier and prices. */
export interface Batch {
  _id: ObjectId;
  medicineId: ObjectId;
  supplierId: ObjectId;
  batchNumber: string;
  expiryMonth: Month;
  purchasePricePaise: number;
  mrpPaise: number;
  quantity: number;
  /** How often the quantity has changed. Every change is a document in `movements`. */
  changes: number;
}

export interface Movement {
  _id: ObjectId;
  batchId: ObjectId;
  /** 1 for the first change of the batch, then 2, 3 and so on without a gap. */
  sequence: number;
  change: number;
  quantityAfter: number;
  reason: MovementReason;
  /** The delivery, bill, return or correction that caused the change. */
  sourceId: ObjectId;
  note: string;
  at: Date;
}

/** A document that a repeated request must not create twice. */
export interface SavedOnce {
  _id: ObjectId;
  requestKey: string;
  requestHash: string;
  savedAt: Date;
}

export interface Delivery extends SavedOnce {
  lines: { batchId: ObjectId; quantity: number }[];
  packs: number;
  valuePaise: number;
}

export type StoredBillLine = Omit<BillLine, 'medicineId' | 'batchId'> & {
  medicineId: ObjectId;
  batchId: ObjectId;
};

export interface Bill extends SavedOnce {
  number: number;
  lines: StoredBillLine[];
  packs: number;
  totalPaise: number;
  cancelledAt: Date | null;
}

export interface SupplierReturn extends SavedOnce {
  supplierId: ObjectId;
  lines: { batchId: ObjectId; quantity: number; valuePaise: number }[];
  packs: number;
  valuePaise: number;
}

export interface Correction extends SavedOnce {
  batchId: ObjectId;
  quantityBefore: number;
  quantityAfter: number;
  expiryBefore: Month;
  expiryAfter: Month;
  reason: CorrectionReason;
  note: string;
}

export interface Store {
  client: MongoClient;
  db: Db;
  medicines: Collection<Medicine>;
  suppliers: Collection<Supplier>;
  batches: Collection<Batch>;
  movements: Collection<Movement>;
  deliveries: Collection<Delivery>;
  bills: Collection<Bill>;
  returns: Collection<SupplierReturn>;
  corrections: Collection<Correction>;
  counters: Collection<{ _id: string; last: number }>;
  settings: Collection<{ _id: string; sampleData: boolean }>;
}

const wholeNumber = (minimum: number) => ({ bsonType: 'int', minimum });

/**
 * The database itself refuses a batch below zero, even if a mistake in the code gets past the checks
 * in ledger.ts.
 */
const BATCH_RULES = {
  $jsonSchema: {
    required: ['medicineId', 'supplierId', 'batchNumber', 'expiryMonth', 'quantity', 'changes'],
    properties: {
      quantity: wholeNumber(0),
      changes: wholeNumber(0),
      purchasePricePaise: wholeNumber(0),
      mrpPaise: wholeNumber(1),
      expiryMonth: { bsonType: 'string', pattern: '^20[0-9]{2}-(0[1-9]|1[0-2])$' },
    },
  },
};

const MOVEMENT_RULES = {
  $jsonSchema: {
    required: ['batchId', 'sequence', 'change', 'quantityAfter', 'reason', 'sourceId', 'at'],
    properties: { change: { bsonType: 'int' }, quantityAfter: wholeNumber(0), sequence: wholeNumber(1) },
  },
};

const ONCE_PER_REQUEST: IndexDescription = { key: { requestKey: 1 }, unique: true };

const INDEXES: Record<string, IndexDescription[]> = {
  medicines: [{ key: { key: 1 }, unique: true }],
  suppliers: [{ key: { key: 1 }, unique: true }],
  batches: [
    { key: { medicineId: 1, expiryMonth: 1 } },
    { key: { expiryMonth: 1 } },
    {
      key: { medicineId: 1, batchNumber: 1, supplierId: 1, purchasePricePaise: 1, mrpPaise: 1 },
      unique: true,
    },
  ],
  movements: [{ key: { batchId: 1, sequence: 1 }, unique: true }],
  deliveries: [ONCE_PER_REQUEST],
  bills: [ONCE_PER_REQUEST, { key: { number: 1 }, unique: true }],
  returns: [ONCE_PER_REQUEST],
  corrections: [ONCE_PER_REQUEST],
};

export async function openStore(url: string, options: MongoClientOptions = {}): Promise<Store> {
  const client = new MongoClient(url, {
    // The default of 30 seconds is a long time to look at a counter that does not answer.
    serverSelectionTimeoutMS: 5000,
    ...options,
  });
  await client.connect();
  const db = client.db();
  await prepare(db);
  return {
    client,
    db,
    medicines: db.collection('medicines'),
    suppliers: db.collection('suppliers'),
    batches: db.collection('batches'),
    movements: db.collection('movements'),
    deliveries: db.collection('deliveries'),
    bills: db.collection('bills'),
    returns: db.collection('returns'),
    corrections: db.collection('corrections'),
    counters: db.collection('counters'),
    settings: db.collection('settings'),
  };
}

/** Creates collections, rules and indexes that are missing. Runs at every start. */
async function prepare(db: Db): Promise<void> {
  await withRules(db, 'batches', BATCH_RULES);
  await withRules(db, 'movements', MOVEMENT_RULES);
  for (const [name, indexes] of Object.entries(INDEXES)) {
    await db.collection(name).createIndexes(indexes);
  }
  await db
    .collection<{ _id: string; last: number }>('counters')
    .updateOne({ _id: 'bills' }, { $setOnInsert: { last: 1000 } }, { upsert: true });
}

async function withRules(db: Db, name: string, validator: object): Promise<void> {
  const exists = await db.listCollections({ name }, { nameOnly: true }).hasNext();
  if (exists) await db.command({ collMod: name, validator });
  else await db.createCollection(name, { validator });
}
