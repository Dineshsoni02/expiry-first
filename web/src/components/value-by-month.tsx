import { Link } from 'react-router';
import { formatMonth, roundMoney } from '../format.ts';
import type { Amount, Overview } from '../shared.ts';

/** A bar for each month. It is a table, so every value can be read and heard without the bars. */
export function ValueByMonth({ overview }: { overview: Overview }) {
  const { months, expired, later } = overview;
  const highest = Math.max(1, expired.valuePaise, ...months.map((month) => month.valuePaise));
  const last = months.at(-1);
  return (
    <section aria-labelledby="value-by-month">
      <h2 id="value-by-month">Stock value by expiry month</h2>
      <div className="panel panel-body">
        <table className="bars">
          <thead className="visually-hidden">
            <tr>
              <th>Expiry</th>
              <th>Share of the highest value</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            <Bar label="Expired" to="/stock?show=expired" amount={expired} highest={highest} expired />
            {months.map((month) => (
              <Bar
                key={month.month}
                label={formatMonth(month.month)}
                to={`/stock?show=${month.month}`}
                amount={month}
                highest={highest}
              />
            ))}
          </tbody>
        </table>
        {later.batches > 0 && last && (
          <p className="soft small">
            Another {roundMoney(later.valuePaise)} expires after {formatMonth(last.month)}.
          </p>
        )}
        <p className="soft small">Value is what the shop paid.</p>
      </div>
    </section>
  );
}

interface BarProps {
  label: string;
  to: string;
  amount: Amount;
  highest: number;
  expired?: boolean;
}

function Bar({ label, to, amount, highest, expired = false }: BarProps) {
  const isEmpty = amount.batches === 0;
  return (
    <tr className={expired ? 'is-expired' : undefined}>
      <th scope="row">{isEmpty ? label : <Link to={to}>{label}</Link>}</th>
      <td>{!isEmpty && <i style={{ inlineSize: `${(amount.valuePaise / highest) * 100}%` }} />}</td>
      <td>{isEmpty ? <span aria-label="nothing">–</span> : roundMoney(amount.valuePaise)}</td>
    </tr>
  );
}
