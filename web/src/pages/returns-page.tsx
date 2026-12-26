import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Refused, api } from '../api.ts';
import { BatchLabel } from '../components/batch-label.tsx';
import { CorrectionDialog } from '../components/correction-dialog.tsx';
import { Page } from '../components/page.tsx';
import { ReturnWindowText } from '../components/return-window-text.tsx';
import { Empty, Loaded } from '../components/states.tsx';
import { Unanswered } from '../components/unanswered.tsx';
import { batches, describeTerms, formatTime, money, packs } from '../format.ts';
import { useSaving } from '../saving.ts';
import type {
  BatchRow,
  ReturnRequest,
  ReturnsPage as Returns,
  SavedReturn,
  SupplierReturns,
} from '../shared.ts';
import { useTimeZone } from '../shop.ts';

export function ReturnsPage() {
  const query = useQuery({ queryKey: ['returns'], queryFn: () => api.get<Returns>('/returns') });
  const saving = useSaving<ReturnRequest, SavedReturn>('return', '/returns');
  const [saved, setSaved] = useState<SavedReturn | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);

  async function finish(answer: Promise<SavedReturn | null>) {
    setRefused(null);
    setSaved(null);
    try {
      setSaved(await answer);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      setRefused(error);
    }
  }

  return (
    <Page title="Returns" about="Batches that a supplier takes back today, the first to close on top.">
      {saving.state === 'unanswered' && (
        <Unanswered what="return" askAgain={() => void finish(saving.askAgain())} />
      )}
      {refused && (
        <p className="notice is-alert" role="alert">
          {refused.message}
        </p>
      )}
      {saved && (
        <p className="notice is-good" role="status">
          {batches(saved.batches)} with {packs(saved.packs)} worth {money(saved.valuePaise)} went back to{' '}
          {saved.supplierName}. They are out of the stock.
        </p>
      )}
      <Loaded query={query} what="the returns">
        {(returns) => (
          <>
            {returns.open.length === 0 && (
              <Empty title="Nothing can go back today">
                <p>
                  A batch is listed here as soon as its return window opens. The window is set for each{' '}
                  <Link to="/suppliers">supplier</Link>.
                </p>
              </Empty>
            )}
            {returns.open.map((group) => (
              <SupplierSection
                key={group.supplier.id}
                group={group}
                isLocked={saving.state !== 'idle'}
                send={(request) => void finish(saving.send(request))}
              />
            ))}
            {returns.tooLate.length > 0 && <TooLate rows={returns.tooLate} />}
            {returns.recent.length > 0 && <Recent returns={returns.recent} />}
          </>
        )}
      </Loaded>
    </Page>
  );
}

interface SectionProps {
  group: SupplierReturns;
  isLocked: boolean;
  send: (request: ReturnRequest) => void;
}

function SupplierSection({ group: { supplier, batches: rows, valuePaise }, isLocked, send }: SectionProps) {
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  // A chosen batch may have left the shop since.
  const chosen = rows.filter((row) => chosenIds.includes(row.id));

  return (
    <section className="panel" aria-labelledby={`supplier-${supplier.id}`}>
      <div className="panel-head">
        <div>
          <h2 id={`supplier-${supplier.id}`}>{supplier.name}</h2>
          <p className="soft small">Takes stock back {describeTerms(supplier)}.</p>
        </div>
        <strong className="push">{money(valuePaise)}</strong>
      </div>
      <table className="table returns-table">
        <thead>
          <tr>
            <th className="tick">
              <input
                type="checkbox"
                aria-label={`Choose all batches of ${supplier.name}`}
                checked={chosen.length === rows.length}
                disabled={isLocked}
                onChange={(event) => {
                  setChosenIds(event.target.checked ? rows.map((row) => row.id) : []);
                }}
              />
            </th>
            <th>Medicine and batch</th>
            <th className="wide-only window">Return window</th>
            <th className="number value">Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="tick">
                <input
                  id={`choose-${row.id}`}
                  type="checkbox"
                  checked={chosenIds.includes(row.id)}
                  disabled={isLocked}
                  onChange={(event) => {
                    setChosenIds(
                      event.target.checked ? [...chosenIds, row.id] : chosenIds.filter((id) => id !== row.id),
                    );
                  }}
                />
              </td>
              <td>
                <label htmlFor={`choose-${row.id}`}>{row.medicineName}</label>
                <span className="cell-detail">
                  <BatchLabel {...row} />
                </span>
                <span className="cell-detail narrow-only">
                  <ReturnWindowText of={row.returnWindow} />
                </span>
              </td>
              <td className="wide-only">
                <ReturnWindowText of={row.returnWindow} />
              </td>
              <Value of={row} />
            </tr>
          ))}
        </tbody>
      </table>
      <div className="panel-foot">
        <span className="soft">
          {chosen.length === 0
            ? 'Tick what you hand over.'
            : `${batches(chosen.length)}, ${money(chosen.reduce((sum, row) => sum + row.valuePaise, 0))}`}
        </span>
        <button
          type="button"
          className="button button-primary push"
          disabled={chosen.length === 0 || isLocked}
          onClick={() => {
            send({
              supplierId: supplier.id,
              batches: chosen.map(({ id, quantity }) => ({ batchId: id, quantity })),
            });
          }}
        >
          Mark as returned
        </button>
      </div>
    </section>
  );
}

function Value({ of: { valuePaise, quantity } }: { of: BatchRow }) {
  return (
    <td className="number">
      {money(valuePaise)}
      <span className="cell-detail">{packs(quantity)}</span>
    </td>
  );
}

function TooLate({ rows }: { rows: BatchRow[] }) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  // Looked up again after every refusal, because the dialog has to know the count of now.
  const writingOff = rows.find((row) => row.id === chosenId);
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  // The start page links to this section, which is not there yet when the page opens.
  useEffect(() => {
    if (hash === '#too-late') section.current?.scrollIntoView();
  }, [hash]);
  return (
    <section className="panel" ref={section} aria-labelledby="too-late">
      <div className="panel-head">
        <div>
          <h2 id="too-late">Too late to return</h2>
          <p className="soft small">
            Expired, and the window has closed. Write them off once they are disposed of.
          </p>
        </div>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Medicine and batch</th>
            <th className="wide-only">Supplier</th>
            <th className="number">Value</th>
            <th>
              <span className="visually-hidden">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                {row.medicineName}
                <span className="cell-detail">
                  <BatchLabel {...row} />
                </span>
              </td>
              <td className="wide-only">
                {row.supplierName}
                <span className="cell-detail">
                  <ReturnWindowText of={row.returnWindow} />
                </span>
              </td>
              <Value of={row} />
              <td className="number">
                <button
                  type="button"
                  className="link-button"
                  aria-label={`Write off batch ${row.batchNumber}`}
                  onClick={() => {
                    setChosenId(row.id);
                  }}
                >
                  Write off
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {writingOff && (
        <CorrectionDialog
          batch={writingOff}
          writeOff
          close={() => {
            setChosenId(null);
          }}
        />
      )}
    </section>
  );
}

function Recent({ returns }: { returns: SavedReturn[] }) {
  const timeZone = useTimeZone();
  return (
    <section className="panel" aria-labelledby="recent-returns">
      <div className="panel-head">
        <h2 id="recent-returns">Sent back lately</h2>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Supplier</th>
            <th className="wide-only">Marked</th>
            <th className="number">Batches</th>
            <th className="number">Value</th>
          </tr>
        </thead>
        <tbody>
          {returns.map((saved) => (
            <tr key={saved.id}>
              <td>
                {saved.supplierName}
                <span className="cell-detail narrow-only">{formatTime(saved.savedAt, timeZone)}</span>
              </td>
              <td className="wide-only">{formatTime(saved.savedAt, timeZone)}</td>
              <td className="number">{saved.batches}</td>
              <td className="number">{money(saved.valuePaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
