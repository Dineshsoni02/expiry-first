/** The JSON that the API sends and receives. The web app imports these types and nothing else from here. */
import type { Day, Month } from './calendar.ts';
import type { ReturnTerms, ReturnWindow } from './return-window.ts';

export type { Day, Month, ReturnTerms, ReturnWindow };

export interface ShopInfo {
  today: Day;
  timeZone: string;
  sampleData: boolean;
}

export interface MedicineHit {
  id: string;
  name: string;
  /** Packs that can be sold today, over all batches. */
  available: number;
  firstExpiry: Month | null;
}

export interface ShelfBatch {
  id: string;
  batchNumber: string;
  expiryMonth: Month;
  quantity: number;
  mrpPaise: number;
}

/** From which batches a quantity would be taken now. */
export interface PickProposal {
  medicineId: string;
  medicineName: string;
  available: number;
  picks: PickRequest[];
  /** Every batch that can be sold today, first expiry first. */
  batches: ShelfBatch[];
}

export interface PickRequest {
  batchId: string;
  quantity: number;
}

export interface BillRequest {
  lines: BillRequestLine[];
}

export interface BillRequestLine {
  medicineId: string;
  quantity: number;
  /** The batches shown at the counter. Without them the batches that expire first are taken. */
  picks?: PickRequest[];
  /** True when the staff chose the batches instead of following the proposal. */
  chosenByHand?: boolean;
}

export interface BillSummary {
  id: string;
  number: number;
  savedAt: string;
  cancelledAt: string | null;
  packs: number;
  totalPaise: number;
}

export interface BillDetail extends BillSummary {
  lines: BillLine[];
}

/** One batch on a bill. A quantity that was split over two batches takes two lines. */
export interface BillLine {
  medicineId: string;
  medicineName: string;
  batchId: string;
  batchNumber: string;
  expiryMonth: Month;
  quantity: number;
  mrpPaise: number;
  amountPaise: number;
  chosenByHand: boolean;
}

/** Why a line of a bill could not be saved. */
export interface LineProblem {
  medicineId: string;
  problem: 'not_enough_stock' | 'batches_changed' | 'expired_batch';
  available: number;
}

/** One batch of a delivery, as typed into the form or read from a CSV file. */
export interface DeliveryRow {
  medicine: string;
  batchNumber: string;
  expiry: string;
  quantity: string;
  purchasePrice: string;
  mrp: string;
  supplier: string;
}

export interface RowNote {
  field: keyof DeliveryRow;
  message: string;
}

export interface CheckedRow {
  row: DeliveryRow;
  /** What has to be corrected before anything can be saved. */
  problems: RowNote[];
  /** What is worth a second look but can be saved. */
  hints: RowNote[];
  /** Quantity times purchase price, once both can be read. */
  valuePaise: number | null;
}

export interface DeliveryCheck {
  rows: CheckedRow[];
  unknownSuppliers: string[];
  /** Set when exactly the same rows were saved before, which usually means the same file was loaded twice. */
  savedBefore: string | null;
}

export interface SavedDelivery {
  id: string;
  savedAt: string;
  batches: number;
  packs: number;
  valuePaise: number;
}

export interface SupplierView extends ReturnTerms {
  id: string;
  name: string;
}

export interface SupplierRequest extends ReturnTerms {
  name: string;
}

export interface BatchRow {
  id: string;
  medicineName: string;
  batchNumber: string;
  expiryMonth: Month;
  expired: boolean;
  quantity: number;
  purchasePricePaise: number;
  mrpPaise: number;
  /** Quantity times purchase price: what the shop paid for the packs that are left. */
  valuePaise: number;
  supplierId: string;
  supplierName: string;
  returnWindow: ReturnWindow;
}

export type BatchFilter = 'all' | 'this-month' | 'three-months' | 'expired';

export interface BatchPage {
  batches: BatchRow[];
  total: number;
  nextPage: number | null;
}

export type CorrectionReason = 'counted' | 'damaged' | 'destroyed' | 'mistyped';

export type MovementReason = 'received' | 'sold' | 'bill_cancelled' | 'returned' | CorrectionReason;

export interface MovementRow {
  sequence: number;
  at: string;
  reason: MovementReason;
  /** The bill, delivery, return or correction behind this change. */
  sourceId: string;
  note: string;
  change: number;
  quantityAfter: number;
}

export interface BatchDetail extends BatchRow {
  movements: MovementRow[];
}

export interface CorrectionRequest {
  /** What the app showed when the staff counted. The correction is refused when it has changed since. */
  expectedQuantity: number;
  countedQuantity: number;
  /** As printed on the pack, for example 03/2027, in case it was typed wrong when the stock came in. */
  expiry: string;
  reason: CorrectionReason;
  note: string;
}

export interface SupplierReturns {
  supplier: SupplierView;
  /** The batches that can go back today, first closing first. */
  batches: BatchRow[];
  valuePaise: number;
}

export interface ReturnRequest {
  supplierId: string;
  batches: PickRequest[];
}

export interface SavedReturn {
  id: string;
  savedAt: string;
  supplierName: string;
  batches: number;
  packs: number;
  valuePaise: number;
}

export interface ReturnsPage {
  open: SupplierReturns[];
  /** Expired batches that no supplier takes back any more. */
  tooLate: BatchRow[];
  recent: SavedReturn[];
}

export interface Amount {
  batches: number;
  valuePaise: number;
}

export interface MonthAtRisk extends Amount {
  month: Month;
}

export type Action =
  | (Amount & {
      kind: 'window_closing';
      supplierId: string;
      supplierName: string;
      closesOn: Day;
      daysLeft: number;
    })
  | (Amount & { kind: 'set_apart' })
  | (Amount & { kind: 'write_off' })
  | (Amount & { kind: 'last_month'; month: Month });

export interface Overview {
  today: Day;
  stock: Amount;
  expired: Amount;
  returnable: Amount;
  /** This month and the eleven after it. */
  months: MonthAtRisk[];
  later: Amount;
  actions: Action[];
}

export interface ErrorBody {
  error: {
    code: string;
    message: string;
    lines?: LineProblem[];
    rows?: CheckedRow[];
    fields?: { field: string; message: string }[];
  };
}
