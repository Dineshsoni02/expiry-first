import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.ts';
import { BatchLabel } from '../components/batch-label.tsx';
import { CorrectionDialog } from '../components/correction-dialog.tsx';
import { Page } from '../components/page.tsx';
import { ReturnWindowText } from '../components/return-window-text.tsx';
import { Loaded } from '../components/states.tsx';
import { formatTime, money, packs } from '../format.ts';
import type { BatchDetail, MovementReason, MovementRow } from '../shared.ts';
import { useTimeZone } from '../shop.ts';

const REASONS: Record<MovementReason, string> = {
  received: 'Received',
  sold: 'Sold',
  bill_cancelled: 'Bill cancelled',
  returned: 'Sent back',
  counted: 'Counted again',
  damaged: 'Damaged or lost',
  destroyed: 'Expired and disposed of',
  mistyped: 'Typing mistake corrected',
};

export function BatchPage() {
  const { id = '' } = useParams();
  const [isCorrecting, setIsCorrecting] = useState(false);
  const query = useQuery({
    queryKey: ['batch', id],
    queryFn: () => api.get<BatchDetail>(`/batches/${id}`),
  });
  return (
    <Page
      title={query.data?.medicineName ?? 'Batch'}
      about={query.data && <BatchLabel {...query.data} />}
      actions={
        query.data && (
          <button
            type="button"
            className="button"
            onClick={() => {
              setIsCorrecting(true);
            }}
          >
            Correct this batch
          </button>
        )
      }
    >
      <Loaded query={query} what="the batch">
        {(batch) => (
          <>
            <Facts batch={batch} />
            <History movements={batch.movements} />
            {isCorrecting && (
              <CorrectionDialog
                batch={batch}
                close={() => {
                  setIsCorrecting(false);
                }}
              />
            )}
          </>
        )}
      </Loaded>
    </Page>
  );
}

function Facts({ batch }: { batch: BatchDetail }) {
  return (
    <dl className="panel facts">
      <div>
        <dt>In stock</dt>
        <dd>
          {packs(batch.quantity)}
          {batch.expired && batch.quantity > 0 && (
            <span className="cell-detail alert-text">Expired. Keep apart, marked “Not for sale”.</span>
          )}
        </dd>
      </div>
      <div>
        <dt>Value</dt>
        <dd>
          {money(batch.valuePaise)}
          <span className="cell-detail">{money(batch.purchasePricePaise)} a pack</span>
        </dd>
      </div>
      <div>
        <dt>MRP</dt>
        <dd>{money(batch.mrpPaise)}</dd>
      </div>
      <div>
        <dt>Supplier</dt>
        <dd>
          {batch.supplierName}
          <span className="cell-detail">
            <ReturnWindowText of={batch.returnWindow} />
          </span>
        </dd>
      </div>
    </dl>
  );
}

function History({ movements }: { movements: MovementRow[] }) {
  const timeZone = useTimeZone();
  return (
    <section className="stack-tight">
      <h2>How the stock came to this number</h2>
      <div className="panel">
        <table className="table">
          <thead>
            <tr>
              <th>What</th>
              <th className="wide-only">When</th>
              <th className="number">Change</th>
              <th className="number">Left</th>
            </tr>
          </thead>
          <tbody>
            {movements.map((movement) => (
              <tr key={movement.sequence}>
                <td>
                  {REASONS[movement.reason]}
                  {movement.note !== '' && (
                    <span className="cell-detail">
                      <Source movement={movement} />
                    </span>
                  )}
                  <span className="cell-detail narrow-only">{formatTime(movement.at, timeZone)}</span>
                </td>
                <td className="wide-only">{formatTime(movement.at, timeZone)}</td>
                <td className="number">{signed(movement.change)}</td>
                <td className="number">{movement.quantityAfter.toLocaleString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Source({ movement: { reason, sourceId, note } }: { movement: MovementRow }) {
  const isBill = reason === 'sold' || reason === 'bill_cancelled';
  return isBill ? <Link to={`/bills/${sourceId}`}>{note}</Link> : note;
}

function signed(change: number): string {
  if (change === 0) return '0';
  return `${change > 0 ? '+' : '−'}${Math.abs(change).toLocaleString('en-IN')}`;
}
