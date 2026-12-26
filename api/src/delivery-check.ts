import type { ClientSession, ObjectId } from 'mongodb';
import { parseQuantity, parseRupees } from './amounts.ts';
import { type Day, type Month, addMonths, monthOf } from './calendar.ts';
import type { Batch, Medicine, Store, Supplier } from './database.ts';
import { isExpired, parseExpiry, printExpiry } from './expiry.ts';
import { cleanName, nameKey } from './names.ts';
import { hashOf } from './transaction.ts';
import type { CheckedRow, DeliveryCheck, DeliveryRow, RowNote } from './types.ts';

const MOST_PACKS = 100_000;
/** Ten lakh rupees for one pack. */
const HIGHEST_PRICE_PAISE = 100_000_000;
/** Medicines rarely keep longer, so a later year is most likely a typing mistake. */
const LONGEST_SHELF_LIFE_MONTHS = 60;

/** A row that can be saved. */
export interface ReadRow {
  medicineName: string;
  medicineKey: string;
  batchNumber: string;
  expiryMonth: Month;
  quantity: number;
  purchasePricePaise: number;
  mrpPaise: number;
  supplierId: ObjectId;
}

export interface Checked {
  row: CheckedRow;
  /** Null when the row has a problem. */
  read: ReadRow | null;
}

/** What the database already knows about the medicines, suppliers and batches in a delivery. */
export interface Known {
  /** By the key of the name. */
  medicines: Map<string, Medicine>;
  suppliers: Map<string, Supplier>;
  batches: Batch[];
}

/** Checks every row and says what is wrong with it. Saves nothing. */
export async function checkDelivery(store: Store, rows: DeliveryRow[], today: Day): Promise<DeliveryCheck> {
  const known = await lookUp(store, rows);
  const checked = checkRows(rows, known, today);
  const unknown = rows
    .map((row) => cleanName(row.supplier))
    .filter((name) => name !== '' && !known.suppliers.has(nameKey(name)));
  const before = await store.deliveries.findOne({ requestHash: hashOf(rows) }, { sort: { savedAt: -1 } });
  return {
    rows: checked.map(({ row }) => row),
    unknownSuppliers: [...new Map(unknown.map((name) => [nameKey(name), name])).values()],
    savedBefore: before?.savedAt.toISOString() ?? null,
  };
}

export async function lookUp(store: Store, rows: DeliveryRow[], session?: ClientSession): Promise<Known> {
  const options = session ? { session } : {};
  const keys = (field: 'medicine' | 'supplier') => [...new Set(rows.map((row) => nameKey(row[field])))];
  const medicines = await store.medicines.find({ key: { $in: keys('medicine') } }, options).toArray();
  const suppliers = await store.suppliers.find({ key: { $in: keys('supplier') } }, options).toArray();
  const batches = await store.batches
    .find(
      {
        medicineId: { $in: medicines.map((medicine) => medicine._id) },
        batchNumber: { $in: rows.map((row) => cleanBatchNumber(row.batchNumber)) },
      },
      options,
    )
    .toArray();

  return {
    medicines: new Map(medicines.map((medicine) => [medicine.key, medicine])),
    suppliers: new Map(suppliers.map((supplier) => [supplier.key, supplier])),
    batches,
  };
}

/** What is known about a batch number of a medicine, over all suppliers and prices. */
interface KnownNumber {
  expiryMonth: Month;
  quantity: number;
}

export function checkRows(rows: DeliveryRow[], known: Known, today: Day): Checked[] {
  const medicineKeys = new Map([...known.medicines.values()].map(({ _id, key }) => [_id.toHexString(), key]));
  const numbers = new Map<string, KnownNumber>();
  const remember = (key: string, { expiryMonth, quantity }: KnownNumber) => {
    numbers.set(key, { expiryMonth, quantity: quantity + (numbers.get(key)?.quantity ?? 0) });
  };
  for (const batch of known.batches) {
    remember(numberKey(medicineKeys.get(batch.medicineId.toHexString()) ?? '', batch.batchNumber), batch);
  }
  return rows.map((row) => {
    const checked = checkRow(row, known, numbers, today);
    // The rows of a delivery have to agree with each other as well.
    if (checked.read) remember(numberKey(checked.read.medicineKey, checked.read.batchNumber), checked.read);
    return checked;
  });
}

function checkRow(
  row: DeliveryRow,
  known: Known,
  numbers: ReadonlyMap<string, KnownNumber>,
  today: Day,
): Checked {
  const problems: RowNote[] = [];
  const hints: RowNote[] = [];
  const problem = (field: keyof DeliveryRow, message: string) => problems.push({ field, message });
  const hint = (field: keyof DeliveryRow, message: string) => hints.push({ field, message });

  const medicineName = cleanName(row.medicine);
  const medicineKey = nameKey(medicineName);
  if (medicineKey === '') problem('medicine', 'Write the name of the medicine.');
  else if (medicineName.length > 120) problem('medicine', 'Use at most 120 letters.');
  else if (!known.medicines.has(medicineKey)) hint('medicine', 'New medicine. It will be added to the list.');

  const batchNumber = cleanBatchNumber(row.batchNumber);
  if (batchNumber === '') problem('batchNumber', 'Write the batch number from the pack.');
  else if (batchNumber.length > 30) problem('batchNumber', 'Use at most 30 letters.');

  const expiryMonth = parseExpiry(row.expiry);
  const inStock = numbers.get(numberKey(medicineKey, batchNumber));
  if (!expiryMonth) {
    problem('expiry', 'Write the expiry as on the pack, for example 03/2027.');
  } else if (inStock && inStock.expiryMonth !== expiryMonth) {
    // One batch is made in one go and has one expiry, so one of the two was typed wrong.
    problem('expiry', `This batch is already recorded with expiry ${printExpiry(inStock.expiryMonth)}.`);
  } else if (isExpired(expiryMonth, today)) {
    hint('expiry', 'Expired. It will not be sold, only listed for return.');
  } else if (expiryMonth > addMonths(monthOf(today), LONGEST_SHELF_LIFE_MONTHS)) {
    hint('expiry', 'More than five years away. Check the year.');
  }
  if (inStock && inStock.quantity > 0) {
    hint('batchNumber', `Already ${inStock.quantity} in stock. This adds to them.`);
  }

  const quantity = parseQuantity(row.quantity);
  if (quantity === undefined || quantity < 1)
    problem('quantity', 'Write a whole number of packs, 1 or more.');
  else if (quantity > MOST_PACKS) problem('quantity', 'This is more than 1,00,000 packs.');

  const purchasePricePaise = parsePrice(row.purchasePrice, 'purchasePrice', problem);
  const mrpPaise = parsePrice(row.mrp, 'mrp', problem);
  if (mrpPaise === 0) problem('mrp', 'The MRP cannot be zero.');
  else if (purchasePricePaise !== undefined && mrpPaise !== undefined && purchasePricePaise > mrpPaise) {
    problem('purchasePrice', 'Higher than the MRP. Are the two prices swapped?');
  }

  const supplier = known.suppliers.get(nameKey(row.supplier));
  if (cleanName(row.supplier) === '') problem('supplier', 'Write the name of the supplier.');
  else if (!supplier) problem('supplier', 'Not in your list of suppliers yet.');

  const complete =
    problems.length === 0 &&
    expiryMonth &&
    quantity &&
    purchasePricePaise !== undefined &&
    mrpPaise &&
    supplier;
  return {
    row: {
      row,
      problems,
      hints,
      valuePaise:
        quantity !== undefined && purchasePricePaise !== undefined ? quantity * purchasePricePaise : null,
    },
    read: complete
      ? {
          medicineName,
          medicineKey,
          batchNumber,
          expiryMonth,
          quantity,
          purchasePricePaise,
          mrpPaise,
          supplierId: supplier._id,
        }
      : null,
  };
}

function parsePrice(
  text: string,
  field: 'purchasePrice' | 'mrp',
  problem: (field: keyof DeliveryRow, message: string) => void,
): number | undefined {
  const paise = parseRupees(text);
  if (paise === undefined) problem(field, 'Write rupees with at most two decimals, for example 18.40.');
  else if (paise > HIGHEST_PRICE_PAISE) problem(field, 'This is more than ₹10,00,000 for one pack.');
  else return paise;
  return undefined;
}

function cleanBatchNumber(text: string): string {
  return cleanName(text).toUpperCase();
}

function numberKey(medicineKey: string, batchNumber: string): string {
  return `${medicineKey} ${batchNumber}`;
}
