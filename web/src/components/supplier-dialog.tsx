import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type SubmitEvent, useId, useState } from 'react';
import { Refused, api } from '../api.ts';
import { formatDay, formatMonth } from '../format.ts';
import { type Day, type Month, returnWindow, type SupplierRequest, type SupplierView } from '../shared.ts';
import { useShopInfo } from '../shop.ts';
import { Dialog } from './dialog.tsx';
import { Field } from './field.tsx';

interface Props {
  /** The supplier to change, or nothing to add one. */
  supplier?: SupplierView;
  /** Fills in the name of a new supplier. */
  name?: string;
  close: () => void;
  saved?: (supplier: SupplierView) => void;
}

export function SupplierDialog({ supplier, name: suggestedName = '', close, saved }: Props) {
  const queries = useQueryClient();
  const [name, setName] = useState(supplier?.name ?? suggestedName);
  // There is no usual window to suggest. A wrong one that is saved by habit would cost money.
  const [opens, setOpens] = useState<Distance>(
    supplier ? toDistance(supplier.opensAfterDays) : { days: '', side: 'before' },
  );
  const [closes, setCloses] = useState<Distance>(
    supplier ? toDistance(supplier.closesAfterDays) : { days: '', side: 'after' },
  );
  const [wasSubmitted, setWasSubmitted] = useState(false);
  const save = useMutation({
    mutationFn: (body: SupplierRequest) =>
      supplier
        ? api.put<SupplierView>(`/suppliers/${supplier.id}`, { body })
        : api.post<SupplierView>('/suppliers', { body }),
    onSuccess: async (result) => {
      await queries.invalidateQueries();
      saved?.(result);
      close();
    },
  });
  const refused = save.error instanceof Refused ? save.error : null;
  const terms = { opensAfterDays: toDays(opens), closesAfterDays: toDays(closes) };
  const isUnreadable = Number.isNaN(terms.opensAfterDays) || Number.isNaN(terms.closesAfterDays);
  const isBackwards = terms.opensAfterDays > terms.closesAfterDays;

  function submit(event: SubmitEvent) {
    event.preventDefault();
    setWasSubmitted(true);
    if (!isUnreadable && !isBackwards) save.mutate({ name, ...terms });
  }

  return (
    <Dialog title={supplier ? `Change ${supplier.name}` : 'Add a supplier'} close={close}>
      <form onSubmit={submit} noValidate>
        <Field
          label="Name"
          autoComplete="off"
          maxLength={120}
          value={name}
          problem={refused?.forField('name')}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <DistanceField label="Takes stock back from" value={opens} change={setOpens} />
        <DistanceField label="until" value={closes} change={setCloses} />
        {isUnreadable ? (
          <p className={wasSubmitted ? 'alert-text' : 'soft'}>
            Write both as whole days, as agreed with the supplier.
          </p>
        ) : isBackwards ? (
          <p className="alert-text">This would close before it opens.</p>
        ) : (
          <p className="soft">
            <Example terms={terms} />
          </p>
        )}
        {save.isError && !refused?.details.fields && (
          <p className="alert-text" role="alert">
            {save.error.message}
          </p>
        )}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={close}>
            Do not save
          </button>
          <button type="submit" className="button button-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Days are signed for the API. People think of a number and of before or after. */
interface Distance {
  days: string;
  side: 'before' | 'after';
}

const toDistance = (days: number): Distance => ({
  days: String(Math.abs(days)),
  side: days < 0 ? 'before' : 'after',
});

function toDays({ days, side }: Distance): number {
  if (!/^\d{1,3}$/.test(days.trim())) return Number.NaN;
  return Number(days) * (side === 'before' ? -1 : 1);
}

interface DistanceProps {
  label: string;
  value: Distance;
  change: (value: Distance) => void;
}

function DistanceField({ label, value, change }: DistanceProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="distance">
        <input
          id={id}
          className="input"
          inputMode="numeric"
          autoComplete="off"
          value={value.days}
          onChange={(event) => {
            change({ ...value, days: event.target.value });
          }}
        />
        <span>days</span>
        <select
          className="input"
          aria-label={`${label}: before or after expiry`}
          value={value.side}
          onChange={(event) => {
            change({ ...value, side: event.target.value as Distance['side'] });
          }}
        >
          <option value="before">before expiry</option>
          <option value="after">after expiry</option>
        </select>
      </div>
    </div>
  );
}

export function Example({ terms }: { terms: Omit<SupplierRequest, 'name'> }) {
  const today = useShopInfo()?.today;
  if (!today) return null;
  const month = threeMonthsLater(today);
  const { opensOn, closesOn } = returnWindow(month, terms, today);
  return `A batch with expiry ${formatMonth(month)} goes back from ${formatDay(opensOn)} to ${formatDay(closesOn)}.`;
}

function threeMonthsLater(day: Day): Month {
  const date = new Date(day);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 3);
  return date.toISOString().slice(0, 7) as Month;
}
