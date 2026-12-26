import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';
import { Refused } from '../api.ts';
import { type CartLine, afterRefusal, newLine, planLine, sum, toBillRequest } from '../cart.ts';
import { BillLine, quantityFieldId } from '../components/bill-line.tsx';
import { MedicineSearch } from '../components/medicine-search.tsx';
import { Page } from '../components/page.tsx';
import { Empty } from '../components/states.tsx';
import { Unanswered } from '../components/unanswered.tsx';
import { count, money, packs } from '../format.ts';
import { useSaving } from '../saving.ts';
import { useSessionState } from '../session-state.ts';
import type { BillDetail, BillRequest, MedicineOnShelf } from '../shared.ts';

export function BillingPage() {
  const [lines, setLines] = useSessionState<CartLine[]>('bill', []);
  const [lastBill, setLastBill] = useState<BillDetail | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const saving = useSaving<BillRequest, BillDetail>('bill', '/bills');
  const search = useRef<HTMLInputElement>(null);

  const isLocked = saving.state !== 'idle';
  const plans = lines.map(planLine);
  const canSave =
    lines.length > 0 && plans.every((plan) => plan.problem === null) && saving.state !== 'unanswered';

  async function finish(answer: Promise<BillDetail | null>) {
    setRefused(null);
    try {
      const bill = await answer;
      if (!bill) return;
      setLines([]);
      setLastBill(bill);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      setLines(lines.map((line) => afterRefusal(line, error.details.lines ?? [])));
      setRefused(error);
    }
  }

  function save() {
    if (canSave) void finish(saving.send(toBillRequest(lines)));
  }

  function change(next: CartLine[]) {
    setLines(next);
    setLastBill(null);
    setRefused(null);
  }

  function add(medicine: MedicineOnShelf) {
    if (!lines.some((line) => line.medicine.id === medicine.id)) {
      // The quantity field has to exist before it can get the focus.
      flushSync(() => {
        change([...lines, newLine(medicine)]);
      });
    }
    document.getElementById(quantityFieldId(medicine.id))?.focus();
  }

  const toSearch = () => search.current?.focus();

  // The next step is the next bill, or the line that the server refused.
  useEffect(() => {
    const first = refused?.details.lines?.[0];
    const field = first && document.getElementById(quantityFieldId(first.medicineId));
    (field ?? search.current)?.focus();
  }, [lastBill, refused]);

  const saveWithKeyboard = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    save();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      saveWithKeyboard(event);
    };
    window.addEventListener('keydown', listen);
    return () => {
      window.removeEventListener('keydown', listen);
    };
  }, []);

  return (
    <Page title="Billing">
      <div className="billing">
        <div className="stack">
          <MedicineSearch ref={search} select={add} disabled={isLocked} />
          {saving.state === 'unanswered' && (
            <Unanswered what="bill" askAgain={() => void finish(saving.askAgain())} />
          )}
          {refused && (
            <p className="notice is-alert" role="alert">
              {refused.message}
            </p>
          )}
          {lines.length > 0 ? (
            <ul className="panel bill-lines">
              {lines.map((line, index) => (
                <BillLine
                  key={line.medicine.id}
                  line={line}
                  isLocked={isLocked}
                  change={(changed) => {
                    change(lines.with(index, { ...changed, refusal: null }));
                  }}
                  remove={() => {
                    change(lines.toSpliced(index, 1));
                    toSearch();
                  }}
                  done={toSearch}
                />
              ))}
            </ul>
          ) : lastBill ? (
            <SavedBill bill={lastBill} />
          ) : (
            <Empty title="No medicine on this bill yet">
              <p>
                Type a name, press Enter, type the packs, press Enter again for the next medicine. You see
                which batch to take from the shelf.
              </p>
            </Empty>
          )}
        </div>
        <aside className="panel bill-total" aria-label="Total">
          <p>
            <strong>{money(sum(plans.map((plan) => plan.amountPaise)))}</strong>
            <span className="soft">
              {count(lines.length, 'medicine')}, {packs(sum(plans.map((plan) => plan.quantity)))}
            </span>
          </p>
          <button type="button" className="button button-primary" disabled={!canSave} onClick={save}>
            {saving.state === 'sending' ? 'Saving…' : 'Save bill'}
          </button>
          <span className="soft small wide-only">or press Ctrl + Enter</span>
        </aside>
      </div>
    </Page>
  );
}

function SavedBill({ bill }: { bill: BillDetail }) {
  return (
    <div className="notice is-good" role="status">
      <h2>Bill {bill.number} is saved</h2>
      <p>
        {packs(bill.packs)} for {money(bill.totalPaise)}. <Link to={`/bills/${bill.id}`}>Open the bill</Link>
      </p>
    </div>
  );
}
