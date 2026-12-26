import { packs } from './format.ts';
import {
  type BillRequest,
  type LineProblem,
  type MedicineOnShelf,
  type Pick,
  type ShelfBatch,
  pickFirstExpiry,
} from './shared.ts';

export interface CartLine {
  /**
   * With the batches as they were when the medicine was chosen. They stay like that while the staff take the
   * packs from the shelf. When another counter was faster, the server refuses the bill and sends new ones.
   */
  medicine: MedicineOnShelf;
  quantity: number;
  /** Packs for each batch id, once the staff take other batches than the proposed ones. */
  byHand: Record<string, number> | null;
  /** Why the server refused this line. Null again as soon as the staff change it. */
  refusal: LineProblem['problem'] | null;
}

const REFUSALS: Record<LineProblem['problem'], string> = {
  not_enough_stock: 'Another counter sold some of it. This is what is left.',
  batches_changed: 'Another counter sold some of it. Take the batches that are shown now.',
  expired_batch: 'A batch that you chose has expired and cannot be sold.',
};

/** What a line puts on the bill. */
export interface Plan {
  picks: Pick<ShelfBatch>[];
  quantity: number;
  amountPaise: number;
  /** Why the line cannot be saved like this. */
  problem: string | null;
  /** What the staff should know before they save it. */
  warning: string | null;
}

export function newLine(medicine: MedicineOnShelf): CartLine {
  return { medicine, quantity: 1, byHand: null, refusal: null };
}

export function planLine({ medicine: { batches }, quantity, byHand, refusal }: CartLine): Plan {
  const picks = byHand ? pickByHand(batches, byHand) : pickFirstExpiry(batches, quantity);
  const picked = sum(picks.map((pick) => pick.quantity));
  return {
    picks,
    quantity: picked,
    amountPaise: sum(picks.map((pick) => pick.quantity * pick.batch.mrpPaise)),
    problem: byHand ? problemByHand(picks) : problemByExpiry(quantity, picked),
    warning: refusal && REFUSALS[refusal],
  };
}

function pickByHand(batches: ShelfBatch[], byHand: Record<string, number>): Pick<ShelfBatch>[] {
  return batches
    .map((batch) => ({ batch, quantity: byHand[batch.id] ?? 0 }))
    .filter((pick) => pick.quantity > 0);
}

function problemByHand(picks: Pick<ShelfBatch>[]): string | null {
  if (picks.length === 0) return 'Take at least one pack, or remove this medicine.';
  const short = picks.find(({ batch, quantity }) => quantity > batch.quantity);
  return short ? `Batch ${short.batch.batchNumber} has only ${packs(short.batch.quantity)}.` : null;
}

function problemByExpiry(wanted: number, picked: number): string | null {
  if (wanted === 0) return 'Enter how many packs.';
  if (picked === 0) return 'No pack of this medicine can be sold any more.';
  return picked < wanted ? `Only ${packs(picked)} can be sold.` : null;
}

/** Starts from the proposed batches, so that only the difference has to be changed. */
export function chooseByHand(line: CartLine): CartLine {
  const { picks } = planLine(line);
  return { ...line, byHand: Object.fromEntries(picks.map(({ batch, quantity }) => [batch.id, quantity])) };
}

export function takeFirstExpiry(line: CartLine): CartLine {
  return { ...line, byHand: null, quantity: Math.max(1, planLine(line).quantity) };
}

/** The line with the batches that the server sent when it refused the bill. */
export function afterRefusal(line: CartLine, problems: LineProblem[]): CartLine {
  const found = problems.find(({ medicineId }) => medicineId === line.medicine.id);
  if (!found) return line;
  return { ...line, medicine: { ...line.medicine, batches: found.batches }, refusal: found.problem };
}

/** Names the batches on the screen, so that the server can refuse when they are not the right ones any more. */
export function toBillRequest(lines: CartLine[]): BillRequest {
  return {
    lines: lines.map((line) => {
      const { picks, quantity } = planLine(line);
      return {
        medicineId: line.medicine.id,
        quantity,
        picks: picks.map((pick) => ({ batchId: pick.batch.id, quantity: pick.quantity })),
        chosenByHand: line.byHand !== null,
      };
    }),
  };
}

export function sum(numbers: number[]): number {
  return numbers.reduce((total, number) => total + number, 0);
}
