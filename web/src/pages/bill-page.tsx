import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.ts';
import { BatchLabel } from '../components/batch-label.tsx';
import { Dialog } from '../components/dialog.tsx';
import { Page } from '../components/page.tsx';
import { Loaded } from '../components/states.tsx';
import { formatTime, money, packs } from '../format.ts';
import type { BillDetail } from '../shared.ts';
import { useTimeZone } from '../shop.ts';

export function BillPage() {
  const { id = '' } = useParams();
  const timeZone = useTimeZone();
  const [isCancelling, setIsCancelling] = useState(false);
  const query = useQuery({ queryKey: ['bill', id], queryFn: () => api.get<BillDetail>(`/bills/${id}`) });
  const bill = query.data;
  return (
    <Page
      title={bill ? `Bill ${bill.number}` : 'Bill'}
      about={bill && `Saved ${formatTime(bill.savedAt, timeZone)}`}
      actions={
        bill?.cancelledAt === null && (
          <button
            type="button"
            className="button"
            onClick={() => {
              setIsCancelling(true);
            }}
          >
            Cancel this bill
          </button>
        )
      }
    >
      <Loaded query={query} what="the bill">
        {(data) => (
          <>
            {data.cancelledAt !== null && (
              <p className="notice" role="status">
                Cancelled {formatTime(data.cancelledAt, timeZone)}. The packs went back into their batches.
              </p>
            )}
            <Lines bill={data} />
          </>
        )}
      </Loaded>
      {bill && isCancelling && (
        <CancelDialog
          bill={bill}
          close={() => {
            setIsCancelling(false);
          }}
        />
      )}
    </Page>
  );
}

function Lines({ bill }: { bill: BillDetail }) {
  return (
    <div className="panel">
      <table className="table">
        <thead>
          <tr>
            <th>Medicine and batch</th>
            <th className="number">Packs</th>
            <th className="number wide-only">MRP</th>
            <th className="number">Amount</th>
          </tr>
        </thead>
        <tbody>
          {bill.lines.map((line) => (
            <tr key={line.batchId} className="is-link">
              <td>
                <Link to={`/stock/${line.batchId}`}>{line.medicineName}</Link>
                <span className="cell-detail">
                  <BatchLabel {...line} />
                  {line.chosenByHand && ' chosen by hand'}
                </span>
              </td>
              <td className="number">{line.quantity}</td>
              <td className="number wide-only">{money(line.mrpPaise)}</td>
              <td className="number">{money(line.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="number">{bill.packs}</td>
            <td className="wide-only" />
            <td className="number">{money(bill.totalPaise)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CancelDialog({ bill, close }: { bill: BillDetail; close: () => void }) {
  const queries = useQueryClient();
  // Cancelling twice changes nothing, so this needs no request key.
  const cancel = useMutation({
    mutationFn: () => api.post<BillDetail>(`/bills/${bill.id}/cancel`),
    onSuccess: async () => {
      await queries.invalidateQueries();
      close();
    },
  });
  return (
    <Dialog title={`Cancel bill ${bill.number}?`} close={close}>
      <p>
        {packs(bill.packs)} worth {money(bill.totalPaise)} go back into the batches they came from. The bill
        stays in the list, marked as cancelled.
      </p>
      {cancel.isError && (
        <p className="alert-text" role="alert">
          {cancel.error.message}
        </p>
      )}
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={close}>
          Keep the bill
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={cancel.isPending}
          onClick={() => {
            cancel.mutate();
          }}
        >
          {cancel.isPending ? 'Cancelling…' : 'Cancel the bill'}
        </button>
      </div>
    </Dialog>
  );
}
