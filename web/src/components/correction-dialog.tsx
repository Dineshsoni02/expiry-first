import { type SubmitEvent, useState } from 'react';
import { Refused } from '../api.ts';
import { useSaving } from '../saving.ts';
import {
  type BatchDetail,
  type BatchRow,
  type CorrectionReason,
  type CorrectionRequest,
  printExpiry,
} from '../shared.ts';
import { BatchLabel } from './batch-label.tsx';
import { Dialog } from './dialog.tsx';
import { Field } from './field.tsx';
import { Unanswered } from './unanswered.tsx';

const REASONS: { reason: CorrectionReason; text: string }[] = [
  { reason: 'counted', text: 'Counted again' },
  { reason: 'damaged', text: 'Damaged or lost' },
  { reason: 'destroyed', text: 'Expired and disposed of' },
  { reason: 'mistyped', text: 'Typed wrong when the stock came in' },
];

interface Props {
  batch: BatchRow;
  /** Starts with no packs left and the reason that they were disposed of. */
  writeOff?: boolean;
  close: () => void;
}

export function CorrectionDialog({ batch, writeOff = false, close }: Props) {
  const [quantity, setQuantity] = useState(writeOff ? '0' : String(batch.quantity));
  const [expiry, setExpiry] = useState(printExpiry(batch.expiryMonth));
  const [reason, setReason] = useState<CorrectionReason>(writeOff ? 'destroyed' : 'counted');
  const [note, setNote] = useState('');
  const [refused, setRefused] = useState<Refused | null>(null);
  const saving = useSaving<CorrectionRequest, BatchDetail>(
    `correction ${batch.id}`,
    `/batches/${batch.id}/corrections`,
  );
  const isWholeNumber = /^\d+$/.test(quantity.trim());

  async function finish(answer: Promise<BatchDetail | null>) {
    setRefused(null);
    try {
      if (await answer) close();
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      setRefused(error);
    }
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    if (!isWholeNumber) return;
    const countedQuantity = Number(quantity);
    void finish(saving.send({ expectedQuantity: batch.quantity, countedQuantity, expiry, reason, note }));
  }

  return (
    <Dialog title={writeOff ? 'Write off this batch' : 'Correct this batch'} close={close}>
      <p>
        {batch.medicineName}
        <span className="cell-detail">
          <BatchLabel {...batch} />
        </span>
      </p>
      {saving.state === 'unanswered' ? (
        <Unanswered what="correction" askAgain={() => void finish(saving.askAgain())} />
      ) : (
        <form onSubmit={save} noValidate>
          <div className="two-fields">
            <Field
              label="Packs there now"
              inputMode="numeric"
              autoComplete="off"
              value={quantity}
              problem={isWholeNumber ? undefined : 'Write a whole number, 0 for none.'}
              note={`${batch.quantity} on record`}
              onChange={(event) => {
                setQuantity(event.target.value);
              }}
            />
            <Field
              label="Expiry on the pack"
              autoComplete="off"
              value={expiry}
              problem={refused?.forField('expiry')}
              onChange={(event) => {
                setExpiry(event.target.value);
              }}
            />
          </div>
          <fieldset className="radios">
            <legend>Why</legend>
            {REASONS.map((it) => (
              <label key={it.reason}>
                <input
                  type="radio"
                  name="reason"
                  checked={reason === it.reason}
                  onChange={() => {
                    setReason(it.reason);
                  }}
                />
                {it.text}
              </label>
            ))}
          </fieldset>
          <Field
            label="Note (optional)"
            maxLength={200}
            autoComplete="off"
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
          {refused && refused.forField('expiry') === undefined && (
            <p className="alert-text" role="alert">
              {refused.message}
            </p>
          )}
          <div className="dialog-buttons">
            <button type="button" className="button" onClick={close}>
              Leave it as it is
            </button>
            <button type="submit" className="button button-primary">
              {saving.state === 'sending' ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
