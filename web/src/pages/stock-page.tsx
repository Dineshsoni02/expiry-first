import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { BatchLabel } from '../components/batch-label.tsx';
import { Page } from '../components/page.tsx';
import { ReturnWindowText } from '../components/return-window-text.tsx';
import { Empty, Loaded } from '../components/states.tsx';
import { batches, formatMonth, money } from '../format.ts';
import type { BatchFilter, BatchPage, BatchRow, Month } from '../shared.ts';

const FILTERS: { show: BatchFilter; text: string }[] = [
  { show: 'all', text: 'All' },
  { show: 'expired', text: 'Expired' },
  { show: 'this-month', text: 'This month' },
  { show: 'three-months', text: '3 months' },
];

export function StockPage() {
  // The filters live in the address, so that the start page can link to them and Back works.
  const [params, setParams] = useSearchParams();
  const search = params.get('search') ?? '';
  const show = (params.get('show') ?? 'all') as BatchFilter;
  const page = Number(params.get('page') ?? 0);
  const query = useQuery({
    queryKey: ['batches', search, show, page],
    queryFn: () =>
      api.get<BatchPage>(`/batches?${new URLSearchParams({ search, show, page: String(page) }).toString()}`),
    placeholderData: keepPreviousData,
  });

  const isMonth = !FILTERS.some((filter) => filter.show === show);
  const filters = isMonth ? [...FILTERS, { show, text: formatMonth(show as Month) }] : FILTERS;

  function go(change: Record<string, string>) {
    const next = new URLSearchParams(params);
    next.delete('page');
    for (const [name, value] of Object.entries(change)) next.set(name, value);
    // Every typed letter would otherwise become a step of the Back button.
    setParams(next, { replace: 'search' in change });
  }

  return (
    <Page
      title="Stock"
      actions={
        <Link to="/stock/receive" className="button button-primary">
          Receive stock
        </Link>
      }
    >
      <div className="filters">
        <input
          type="search"
          className="input"
          aria-label="Search by medicine or batch number"
          placeholder="Medicine or batch number"
          value={search}
          onChange={(event) => {
            go({ search: event.target.value });
          }}
        />
        <div className="choices" role="group" aria-label="Expiry">
          {filters.map((filter) => (
            <button
              key={filter.show}
              type="button"
              aria-pressed={filter.show === show}
              onClick={() => {
                go({ show: filter.show });
              }}
            >
              {filter.text}
            </button>
          ))}
        </div>
      </div>
      <Loaded query={query} what="the stock">
        {(result) =>
          result.total === 0 ? (
            <Empty title="No batch found">
              {search === '' && show === 'all' ? (
                <p>There is nothing in stock. Receive stock to add the first batches.</p>
              ) : (
                <p>
                  Try another word or another expiry. A batch with no packs left is only found by its full
                  number.
                </p>
              )}
            </Empty>
          ) : (
            <>
              <BatchTable rows={result.batches} />
              <div className="row">
                <span className="soft">{batches(result.total)}, first expiry first</span>
                {page > 0 && (
                  <button
                    type="button"
                    className="button push"
                    onClick={() => {
                      go({ page: String(page - 1) });
                    }}
                  >
                    Previous
                  </button>
                )}
                {result.nextPage !== null && (
                  <button
                    type="button"
                    className={page > 0 ? 'button' : 'button push'}
                    onClick={() => {
                      go({ page: String(result.nextPage) });
                    }}
                  >
                    Next
                  </button>
                )}
              </div>
            </>
          )
        }
      </Loaded>
    </Page>
  );
}

function BatchTable({ rows }: { rows: BatchRow[] }) {
  return (
    <div className="panel">
      <table className="table">
        <thead>
          <tr>
            <th>Medicine and batch</th>
            <th className="wide-only">Supplier</th>
            <th className="number">Packs</th>
            <th className="number">Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="is-link">
              <td>
                <Link to={`/stock/${row.id}`}>{row.medicineName}</Link>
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
              <td className="number">{row.quantity.toLocaleString('en-IN')}</td>
              <td className="number">{money(row.valuePaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
