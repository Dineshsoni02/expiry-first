import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { Page } from '../components/page.tsx';
import { Empty, Loaded } from '../components/states.tsx';
import { formatTime, money } from '../format.ts';
import type { BillSummary } from '../shared.ts';
import { useTimeZone } from '../shop.ts';

export function BillsPage() {
  const timeZone = useTimeZone();
  const query = useInfiniteQuery({
    queryKey: ['bills'],
    queryFn: ({ pageParam }) => api.get<BillSummary[]>(`/bills${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: 0,
    // An empty page is the only sign that there are no older bills.
    getNextPageParam: (page) => page.at(-1)?.number,
    select: ({ pages }) => pages.flat(),
  });
  return (
    <Page title="Bills">
      <Loaded query={query} what="the bills">
        {(bills) =>
          bills.length === 0 ? (
            <Empty title="No bill yet">
              <p>
                Saved bills are listed here. <Link to="/billing">Write the first bill</Link>
              </p>
            </Empty>
          ) : (
            <>
              <div className="panel">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Bill</th>
                      <th>Saved</th>
                      <th className="number wide-only">Packs</th>
                      <th className="number">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bills.map((bill) => (
                      <tr key={bill.id} className="is-link">
                        <td>
                          <Link to={`/bills/${bill.id}`}>{bill.number}</Link>
                        </td>
                        <td>
                          {formatTime(bill.savedAt, timeZone)}
                          {bill.cancelledAt !== null && <span className="cell-detail">Cancelled</span>}
                        </td>
                        <td className="number wide-only">{bill.packs}</td>
                        <td className="number">
                          {bill.cancelledAt === null ? (
                            money(bill.totalPaise)
                          ) : (
                            <s className="soft">{money(bill.totalPaise)}</s>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {query.hasNextPage && (
                <button
                  type="button"
                  className="button older"
                  disabled={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  Show older bills
                </button>
              )}
            </>
          )
        }
      </Loaded>
    </Page>
  );
}
