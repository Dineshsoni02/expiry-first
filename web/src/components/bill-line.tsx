import { type CartLine, type Plan, chooseByHand, planLine, takeFirstExpiry } from '../cart.ts';
import { money, packs } from '../format.ts';
import { BatchLabel } from './batch-label.tsx';
import { QuantityInput } from './quantity-input.tsx';

export const quantityFieldId = (medicineId: string) => `quantity-${medicineId}`;

interface Props {
  line: CartLine;
  isLocked: boolean;
  change: (line: CartLine) => void;
  remove: () => void;
  /** The quantity is entered, the next medicine can follow. */
  done: () => void;
}

export function BillLine({ line, isLocked, change, remove, done }: Props) {
  const { id, name, batches } = line.medicine;
  const plan = planLine(line);
  const problem = plan.problem ?? plan.warning;
  return (
    <li className="bill-line">
      <h2>{name}</h2>
      <div className="bill-line-quantity">
        {line.byHand ? (
          packs(plan.quantity)
        ) : (
          <QuantityInput
            id={quantityFieldId(id)}
            label={`Packs of ${name}`}
            value={line.quantity}
            minimum={1}
            disabled={isLocked}
            change={(quantity) => {
              change({ ...line, quantity });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') done();
            }}
          />
        )}
      </div>
      <span className="bill-line-amount">{money(plan.amountPaise)}</span>
      <button
        type="button"
        className="link-button bill-line-remove"
        aria-label={`Remove ${name}`}
        disabled={isLocked}
        onClick={remove}
      >
        Remove
      </button>
      <div className="bill-line-batches">
        {problem !== null && (
          <p className="alert-text" role="alert">
            {problem}
          </p>
        )}
        {line.byHand ? (
          <ChosenBatches line={line} byHand={line.byHand} isLocked={isLocked} change={change} />
        ) : (
          <ProposedBatches picks={plan.picks} />
        )}
        {line.byHand ? (
          <button
            type="button"
            className="link-button small"
            disabled={isLocked}
            onClick={() => {
              change(takeFirstExpiry(line));
            }}
          >
            Take the first expiry again
          </button>
        ) : (
          batches.length > 1 && (
            <button
              type="button"
              className="link-button small"
              aria-label={`Take other batches of ${name}`}
              disabled={isLocked}
              onClick={() => {
                change(chooseByHand(line));
              }}
            >
              Take other batches
            </button>
          )
        )}
      </div>
    </li>
  );
}

function ProposedBatches({ picks }: { picks: Plan['picks'] }) {
  return (
    <ul className="picks">
      {picks.map(({ batch, quantity }) => (
        <li key={batch.id}>
          <span>
            Take <strong>{quantity}</strong> from
          </span>
          <BatchLabel {...batch} />
        </li>
      ))}
    </ul>
  );
}

interface ChosenProps {
  line: CartLine;
  byHand: Record<string, number>;
  isLocked: boolean;
  change: (line: CartLine) => void;
}

function ChosenBatches({ line, byHand, isLocked, change }: ChosenProps) {
  const { id, batches } = line.medicine;
  return (
    <ul className="picks">
      {batches.map((batch, index) => (
        <li key={batch.id}>
          <QuantityInput
            id={index === 0 ? quantityFieldId(id) : undefined}
            label={`Packs from batch ${batch.batchNumber}`}
            value={byHand[batch.id] ?? 0}
            minimum={0}
            disabled={isLocked}
            change={(quantity) => {
              change({ ...line, byHand: { ...byHand, [batch.id]: quantity } });
            }}
          />
          <BatchLabel {...batch} />
          <span className="soft small">
            {batch.quantity} in stock, MRP {money(batch.mrpPaise)}
          </span>
        </li>
      ))}
    </ul>
  );
}
