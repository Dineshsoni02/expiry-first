/** What the API accepts. Everything that comes from outside passes one of these schemas first. */
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import type { Month } from './calendar.ts';
import { MOST_ROWS } from './delivery-csv.ts';
import { parseExpiry } from './expiry.ts';

export const objectId = z
  .string()
  .regex(/^[0-9a-f]{24}$/i, 'is not an id')
  .transform((hex) => new ObjectId(hex));

const packs = z.int().min(1).max(100_000);
const stockCount = z.int().min(0).max(1_000_000);

/** A random text that the browser makes up for each bill, delivery or return. */
export const requestKey = z.string().regex(/^[\w-]{16,64}$/, 'has to be 16 to 64 letters, digits or hyphens');

const picks = z
  .array(z.strictObject({ batchId: objectId, quantity: packs }))
  .min(1)
  .max(100)
  .refine(distinct('batchId'), 'names a batch twice');

const billLine = z
  .strictObject({
    medicineId: objectId,
    quantity: packs,
    picks: picks.optional(),
    chosenByHand: z.boolean().default(false),
  })
  .refine((line) => !line.chosenByHand || line.picks, 'has to name the batches that were chosen by hand')
  .refine(
    (line) => !line.picks || line.picks.reduce((sum, pick) => sum + pick.quantity, 0) === line.quantity,
    'has batches that do not add up to the quantity',
  );

export const billRequest = z.strictObject({
  lines: z.array(billLine).min(1).max(100).refine(distinct('medicineId'), 'names a medicine twice'),
});

/** Cells stay text here. What they mean is checked row by row in receiving.ts. */
const cell = z.string().max(500);
const deliveryRow = z.strictObject({
  medicine: cell,
  batchNumber: cell,
  expiry: cell,
  quantity: cell,
  purchasePrice: cell,
  mrp: cell,
  supplier: cell,
});
export const deliveryRows = z.array(deliveryRow).min(1).max(MOST_ROWS);
export const deliveryRequest = z.strictObject({ rows: deliveryRows });
export const checkRequest = z.union([deliveryRequest, z.strictObject({ csv: z.string() })]);

const daysFromExpiry = z.int().min(-730).max(730);
export const supplierRequest = z
  .strictObject({
    name: z.string().trim().min(1, 'is missing').max(120),
    opensAfterDays: daysFromExpiry,
    closesAfterDays: daysFromExpiry,
  })
  .refine((terms) => terms.opensAfterDays <= terms.closesAfterDays, {
    path: ['closesAfterDays'],
    error: 'closes before it opens',
  });

export const returnRequest = z.strictObject({ supplierId: objectId, batches: picks });

export const correctionRequest = z.strictObject({
  expectedQuantity: stockCount,
  countedQuantity: stockCount,
  expiry: z.string().transform((text, context) => {
    const month = parseExpiry(text);
    if (month) return month;
    context.addIssue('Write the expiry as on the pack, for example 03/2027.');
    return z.NEVER;
  }),
  reason: z.enum(['counted', 'damaged', 'destroyed', 'mistyped']),
  note: z.string().trim().max(200).default(''),
});

const month = z.custom<Month>((value) => typeof value === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(value));

export const batchQuery = z.object({
  search: z.string().max(120).default(''),
  show: z.enum(['all', 'expired', 'this-month', 'three-months']).or(month).default('all'),
  page: z.coerce.number().int().min(0).max(10_000).default(0),
});

export const medicineQuery = z.object({ search: z.string().max(120).default('') });

export const billQuery = z.object({ before: z.coerce.number().int().min(1).optional() });

function distinct<K extends string>(field: K): (items: Record<K, ObjectId>[]) => boolean {
  return (items) => new Set(items.map((item) => item[field].toHexString())).size === items.length;
}
