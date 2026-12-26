import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { Page } from '../components/page.tsx';
import { Empty, Loaded } from '../components/states.tsx';
import { ValueByMonth } from '../components/value-by-month.tsx';
import { batches, count, formatDay, formatLongDay, formatMonth, roundMoney } from '../format.ts';
import type { Action, Overview } from '../shared.ts';

export function TodayPage() {
  const query = useQuery({ queryKey: ['overview'], queryFn: () => api.get<Overview>('/overview') });
  return (
    <Page title="Today" about={query.data && formatLongDay(query.data.today)}>
      <Loaded query={query} what="the overview">
        {(overview) => (overview.stock.batches === 0 ? <NoStock /> : <Summary overview={overview} />)}
      </Loaded>
    </Page>
  );
}

function Summary({ overview }: { overview: Overview }) {
  const { returnable, expired, stock, actions } = overview;
  return (
    <>
      <ul className="figures">
        <Figure to="/returns" value={returnable.valuePaise} text="can go back to suppliers now" />
        <Figure to="/stock?show=expired" value={expired.valuePaise} text="has expired on the shelf" />
        <Figure to="/stock" value={stock.valuePaise} text="of stock in the shop" />
      </ul>
      <div className="today-columns">
        <section aria-labelledby="to-do">
          <h2 id="to-do">To do today</h2>
          {actions.length === 0 ? (
            <Empty title="Nothing needs attention today" />
          ) : (
            <ul className="actions panel">
              {actions.map((action) => (
                <li
                  key={action.kind === 'window_closing' ? action.supplierId + action.closesOn : action.kind}
                >
                  <ActionLink action={action} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <ValueByMonth overview={overview} />
      </div>
    </>
  );
}

function Figure({ to, value, text }: { to: string; value: number; text: string }) {
  return (
    <li>
      <Link to={to}>
        <strong>{roundMoney(value)}</strong> {text}
      </Link>
    </li>
  );
}

function ActionLink({ action }: { action: Action }) {
  const { to, when, title, detail } = describe(action);
  return (
    <Link to={to}>
      <span className="action-when">{when}</span>
      <span>
        <strong>{title}</strong>
        <span className="soft">{detail}</span>
      </span>
      <span className="action-value">{roundMoney(action.valuePaise)}</span>
    </Link>
  );
}

function describe(action: Action): { to: string; when: string; title: string; detail: string } {
  const some = batches(action.batches);
  switch (action.kind) {
    case 'window_closing':
      return {
        to: '/returns',
        when: action.daysLeft === 0 ? 'Last day' : `${count(action.daysLeft, 'day')} left`,
        title: `Send ${some} back to ${action.supplierName}`,
        detail: `Taken back until ${formatDay(action.closesOn)}.`,
      };
    case 'set_apart':
      return {
        to: '/stock?show=expired',
        when: 'Now',
        title: `Take ${some} off the shelf`,
        detail: 'Expired. Keep apart, marked “Not for sale”, until the supplier takes them back.',
      };
    case 'write_off':
      return {
        to: '/returns#too-late',
        when: 'Now',
        title: `Write off ${some}`,
        detail: 'Expired, and no supplier takes them back any more.',
      };
    case 'last_month':
      return {
        to: '/stock?show=this-month',
        when: 'This month',
        title: `Sell ${some} first`,
        detail: `Can be sold until the end of ${formatMonth(action.month)}.`,
      };
  }
}

function NoStock() {
  return (
    <Empty title="There is no stock yet">
      <p>
        Add the batches on your shelf, one by one or from a CSV file. This page then shows what to do first.
      </p>
      <Link to="/stock/receive" className="button button-primary">
        Receive stock
      </Link>
    </Empty>
  );
}
