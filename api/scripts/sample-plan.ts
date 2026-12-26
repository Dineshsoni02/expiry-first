/**
 * Made-up stock for trying the app. Expiry months are counted from the month in which it is loaded, so that
 * every state can be seen on any day: expired, too late to return, closing soon, selling, far away.
 */
import { type Day, addMonths, daysBetween, lastDayOf, monthOf } from '../src/calendar.ts';
import { printExpiry } from '../src/expiry.ts';
import type { DeliveryRow, SupplierRequest } from '../src/types.ts';

interface SampleBatch {
  medicine: string;
  supplier: string;
  /** Months from this month to the month of expiry. Negative for expired batches. */
  expiresIn: number;
  quantity: number;
  purchasePrice: string;
  mrp: string;
  receivedDaysAgo: number;
}

const EXAMPLE = 'Example Pharma Agency';
const SAMPLE = 'Sample Drug House';
const DEMO = 'Demo Medical Distributors';

/** Medicines that sell every day. The bills of the last weeks are drawn from these. */
const FAST = [
  ['Paracetamol 500 mg, strip of 10', EXAMPLE, '9.20', '14.50'],
  ['Cetirizine 10 mg, strip of 10', EXAMPLE, '11.80', '19.00'],
  ['Pantoprazole 40 mg, strip of 15', EXAMPLE, '61.40', '98.00'],
  ['Metformin 500 mg, strip of 10', SAMPLE, '13.10', '21.50'],
  ['Amlodipine 5 mg, strip of 10', SAMPLE, '17.60', '28.75'],
  ['Telmisartan 40 mg, strip of 10', SAMPLE, '42.30', '69.90'],
  ['Atorvastatin 10 mg, strip of 10', SAMPLE, '38.90', '64.25'],
  ['Azithromycin 500 mg, strip of 3', DEMO, '48.00', '79.50'],
  ['Amoxicillin 500 mg, strip of 10', DEMO, '52.70', '86.00'],
  ['ORS powder, sachet of 21 g', DEMO, '12.90', '21.80'],
] as const;

/** Medicines that hardly sell, which is why they are the ones that expire. */
const SLOW: SampleBatch[] = [
  slow('Clotrimazole cream 15 g', SAMPLE, -4, 6, '41.50', '68.00'),
  slow('Diclofenac gel 30 g', EXAMPLE, -4, 4, '58.20', '95.00'),
  slow('Montelukast 10 mg, strip of 10', EXAMPLE, -2, 14, '92.40', '151.00'),
  slow('Povidone iodine ointment 20 g', EXAMPLE, -2, 9, '47.10', '77.00'),
  slow('Glimepiride 2 mg, strip of 10', SAMPLE, -1, 11, '36.80', '60.50'),
  slow('Ondansetron 4 mg, strip of 10', EXAMPLE, -1, 7, '31.20', '51.00'),
  slow('Vitamin D3 60000 IU, strip of 4', EXAMPLE, 0, 18, '74.60', '122.00'),
  slow('Dextromethorphan syrup 100 ml', DEMO, 0, 8, '66.30', '108.00'),
  slow('Zinc 20 mg, strip of 10', SAMPLE, 1, 22, '28.40', '46.50'),
  slow('Salbutamol inhaler 100 mcg', DEMO, 2, 9, '118.00', '192.00'),
  slow('Insulin glargine 3 ml cartridge', DEMO, 2, 12, '412.00', '648.00'),
  slow('Levothyroxine 50 mcg, bottle of 100', EXAMPLE, 4, 10, '102.50', '168.00'),
  slow('Ibuprofen 400 mg, strip of 10', SAMPLE, 6, 30, '14.70', '24.00'),
  // Two packs of the first batch are left, so a bill for five has to be split.
  slow('Paracetamol 650 mg, strip of 15', EXAMPLE, 1, 2, '19.80', '32.00'),
  { ...slow('Paracetamol 650 mg, strip of 15', EXAMPLE, 11, 80, '20.10', '33.00'), receivedDaysAgo: 20 },
];

function slow(
  medicine: string,
  supplier: string,
  expiresIn: number,
  quantity: number,
  purchasePrice: string,
  mrp: string,
): SampleBatch {
  return { medicine, supplier, expiresIn, quantity, purchasePrice, mrp, receivedDaysAgo: 200 };
}

const FAST_BATCHES = FAST.flatMap(([medicine, supplier, purchasePrice, mrp], index): SampleBatch[] => [
  {
    medicine,
    supplier,
    purchasePrice,
    mrp,
    expiresIn: 3 + (index % 4),
    quantity: 90,
    receivedDaysAgo: 75,
  },
  {
    medicine,
    supplier,
    purchasePrice,
    mrp,
    expiresIn: 9 + index,
    quantity: 60 + 10 * (index % 3),
    receivedDaysAgo: 20,
  },
]);

export const FAST_MEDICINES: readonly string[] = FAST.map(([medicine]) => medicine);

export function sampleSuppliers(today: Day): SupplierRequest[] {
  // Rounded up to 15, 30, 45 and so on, so that what expired two months ago has to go back within two weeks.
  const sinceExpiry = daysBetween(lastDayOf(addMonths(monthOf(today), -2)), today);
  return [
    { name: EXAMPLE, opensAfterDays: -90, closesAfterDays: Math.ceil(sinceExpiry / 15) * 15 },
    { name: SAMPLE, opensAfterDays: 1, closesAfterDays: 90 },
    { name: DEMO, opensAfterDays: -120, closesAfterDays: -30 },
  ];
}

export function sampleDeliveries(today: Day): { receivedDaysAgo: number; rows: DeliveryRow[] }[] {
  const month = monthOf(today);
  const batches = [...SLOW, ...FAST_BATCHES].map((batch, index) => ({
    receivedDaysAgo: batch.receivedDaysAgo,
    row: {
      medicine: batch.medicine,
      batchNumber: `SMP-${2001 + 7 * index}`,
      expiry: printExpiry(addMonths(month, batch.expiresIn)),
      quantity: String(batch.quantity),
      purchasePrice: batch.purchasePrice,
      mrp: batch.mrp,
      supplier: batch.supplier,
    },
  }));
  return [...Map.groupBy(batches, (batch) => batch.receivedDaysAgo).entries()]
    .sort(([a], [b]) => b - a)
    .map(([receivedDaysAgo, group]) => ({ receivedDaysAgo, rows: group.map(({ row }) => row) }));
}
