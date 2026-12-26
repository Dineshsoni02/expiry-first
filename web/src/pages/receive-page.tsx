import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Refused } from '../api.ts';
import { sum } from '../cart.ts';
import { CsvButton } from '../components/csv-button.tsx';
import { DeliveryForm } from '../components/delivery-form.tsx';
import { DeliveryTable } from '../components/delivery-table.tsx';
import { Page } from '../components/page.tsx';
import { Loaded } from '../components/states.tsx';
import { SupplierDialog } from '../components/supplier-dialog.tsx';
import { Unanswered } from '../components/unanswered.tsx';
import { checkRows } from '../delivery.ts';
import { batches, count, formatTime, money, packs } from '../format.ts';
import { useSaving } from '../saving.ts';
import { useSessionState } from '../session-state.ts';
import { type DeliveryRow, MOST_ROWS, type SavedDelivery } from '../shared.ts';
import { useTimeZone } from '../shop.ts';

export function ReceivePage() {
  const timeZone = useTimeZone();
  // The rows stay here until all of them are right. Then they are saved together.
  const [rows, setRows] = useSessionState<DeliveryRow[]>('delivery', []);
  const [editing, setEditing] = useState<number | null>(null);
  const [newSupplier, setNewSupplier] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedDelivery | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const saving = useSaving<{ rows: DeliveryRow[] }, SavedDelivery>('delivery', '/deliveries');
  const isLocked = saving.state !== 'idle';

  const check = useQuery({
    queryKey: ['delivery-check', rows],
    queryFn: () => checkRows(rows),
    enabled: rows.length > 0,
    placeholderData: keepPreviousData,
  });

  async function finish(answer: Promise<SavedDelivery | null>) {
    setRefused(null);
    try {
      const delivery = await answer;
      if (!delivery) return;
      setRows([]);
      setEditing(null);
      setSaved(delivery);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      setRefused(error.message);
    }
  }

  function change(next: DeliveryRow[]) {
    setRows(next);
    setEditing(null);
    setSaved(null);
    setRefused(null);
  }

  return (
    <Page
      title="Receive stock"
      about="Type the batches from the bill of the supplier, or load them from a CSV file."
      actions={
        <CsvButton
          disabled={isLocked}
          loaded={(loaded) => {
            if (rows.length + loaded.length <= MOST_ROWS) change([...rows, ...loaded]);
            else setRefused(`A delivery can have ${MOST_ROWS} rows at most. Save the rows below first.`);
          }}
          failed={setRefused}
        />
      }
    >
      {refused !== null && (
        <p className="notice is-alert" role="alert">
          {refused}
        </p>
      )}
      {saved && (
        <div className="notice is-good" role="status">
          <h2>The delivery is saved</h2>
          <p>
            {batches(saved.batches)} with {packs(saved.packs)} worth {money(saved.valuePaise)} are in stock.{' '}
            <Link to="/stock">Look at the stock</Link>
          </p>
        </div>
      )}
      {saving.state === 'unanswered' ? (
        <Unanswered what="delivery" askAgain={() => void finish(saving.askAgain())} />
      ) : (
        <DeliveryForm
          key={editing ?? 'new'}
          rows={rows}
          editing={editing}
          isLocked={isLocked}
          save={change}
          leave={() => {
            setEditing(null);
          }}
        />
      )}
      {rows.length > 0 && (
        <Loaded query={check} what="the check of the rows">
          {(result) => {
            const wrong = result.rows.filter((row) => row.problems.length > 0).length;
            const value = sum(result.rows.map((row) => row.valuePaise ?? 0));
            // The rows on the screen are not the current ones until the check has come back.
            const isOutdated = check.isPlaceholderData;
            return (
              <>
                {result.savedBefore !== null && (
                  <p className="notice is-alert" role="alert">
                    Exactly these rows were saved before, on {formatTime(result.savedBefore, timeZone)}. If
                    you save them again, the stock is added a second time.
                  </p>
                )}
                {result.unknownSuppliers.map((name) => (
                  <div key={name} className="notice row">
                    <span>{name} is not in your list of suppliers.</span>
                    <button
                      type="button"
                      className="button push"
                      onClick={() => {
                        setNewSupplier(name);
                      }}
                    >
                      Add {name}
                    </button>
                  </div>
                ))}
                <DeliveryTable
                  rows={result.rows}
                  isLocked={isLocked || isOutdated}
                  edit={setEditing}
                  remove={(index) => {
                    change(rows.toSpliced(index, 1));
                  }}
                />
                <div className="row save-delivery">
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={wrong > 0 || editing !== null || isLocked || isOutdated}
                    onClick={() => void finish(saving.send({ rows }))}
                  >
                    {saving.state === 'sending' ? 'Saving…' : `Save ${batches(result.rows.length)}`}
                  </button>
                  <span className={wrong > 0 ? 'alert-text' : 'soft'}>
                    {wrong > 0
                      ? `${count(wrong, 'row has', 'rows have')} to be corrected first.`
                      : editing !== null
                        ? `You are still correcting row ${editing + 1}.`
                        : `Worth ${money(value)}.`}{' '}
                    Nothing is saved yet.
                  </span>
                  <button
                    type="button"
                    className="link-button push"
                    disabled={isLocked}
                    onClick={() => {
                      change([]);
                    }}
                  >
                    Remove all rows
                  </button>
                </div>
              </>
            );
          }}
        </Loaded>
      )}
      {newSupplier !== null && (
        <SupplierDialog
          name={newSupplier}
          close={() => {
            setNewSupplier(null);
          }}
        />
      )}
    </Page>
  );
}
