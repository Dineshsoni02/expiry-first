import { CsvError, parse } from 'csv-parse/sync';
import { MOST_ROWS } from './limits.ts';
import { Refusal } from './refusal.ts';
import type { DeliveryRow } from './types.ts';

/** The first line of the file names the columns, in any order. Other columns are ignored. */
const COLUMNS: Record<keyof DeliveryRow, { name: string; alsoKnownAs: string[] }> = {
  medicine: { name: 'medicine', alsoKnownAs: ['medicinename', 'product', 'productname', 'item', 'itemname'] },
  batchNumber: { name: 'batch', alsoKnownAs: ['batchno', 'batchnumber', 'bno'] },
  expiry: { name: 'expiry', alsoKnownAs: ['exp', 'expdate', 'expirydate', 'expirymonth'] },
  quantity: { name: 'quantity', alsoKnownAs: ['qty'] },
  purchasePrice: { name: 'purchase price', alsoKnownAs: ['purchaserate', 'rate', 'ptr'] },
  mrp: { name: 'mrp', alsoKnownAs: [] },
  supplier: { name: 'supplier', alsoKnownAs: ['suppliername', 'distributor'] },
};

const FIELDS = Object.keys(COLUMNS) as (keyof DeliveryRow)[];

export function readDeliveryCsv(text: string): DeliveryRow[] {
  if (text.startsWith('PK')) {
    throw unreadable('This is an Excel workbook. Save it as CSV in Excel and choose the new file.');
  }
  const [header, ...records] = readRecords(text);
  if (!header) throw unreadable('The file is empty.');

  const positions = findColumns(header);
  if (records.length === 0) throw unreadable('The file has column names but no rows.');
  if (records.length > MOST_ROWS) {
    throw unreadable(`The file has ${records.length} rows. Split it into files of at most ${MOST_ROWS}.`);
  }
  return records.map((record) => {
    const cell = (field: keyof DeliveryRow) => record[positions[field]] ?? '';
    return {
      medicine: cell('medicine'),
      batchNumber: cell('batchNumber'),
      expiry: cell('expiry'),
      quantity: cell('quantity'),
      purchasePrice: cell('purchasePrice'),
      mrp: cell('mrp'),
      supplier: cell('supplier'),
    };
  });
}

function readRecords(text: string): string[][] {
  try {
    return parse(text, {
      bom: true,
      trim: true,
      relax_column_count: true,
      skip_empty_lines: true,
      skip_records_with_empty_values: true,
    });
  } catch (error) {
    if (error instanceof CsvError)
      throw unreadable(`This is not a CSV file that can be read. ${error.message}.`);
    throw error;
  }
}

function findColumns(header: string[]): Record<keyof DeliveryRow, number> {
  // "Purchase Price (Rs)" and "purchase_price" both become "purchaseprice".
  const names = header.map((name) =>
    name
      .toLowerCase()
      .replace(/\(.*?\)/g, '')
      .replace(/[^a-z]/g, ''),
  );
  const position = (field: keyof DeliveryRow) => {
    const { name, alsoKnownAs } = COLUMNS[field];
    const accepted = [name.replaceAll(' ', ''), ...alsoKnownAs];
    return names.findIndex((found) => accepted.includes(found));
  };
  const positions = Object.fromEntries(FIELDS.map((field) => [field, position(field)])) as Record<
    keyof DeliveryRow,
    number
  >;
  const missing = FIELDS.filter((field) => positions[field] === -1).map((field) => COLUMNS[field].name);
  if (missing.length > 0) {
    throw unreadable(
      `The first line has to name the columns. Missing: ${missing.join(', ')}. ` +
        `Expected: ${FIELDS.map((field) => COLUMNS[field].name).join(', ')}.`,
    );
  }
  return positions;
}

function unreadable(message: string): Refusal {
  return new Refusal(400, 'unreadable_file', message);
}
