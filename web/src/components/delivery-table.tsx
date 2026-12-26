import { useState } from 'react';
import { LABELS } from '../delivery.ts';
import { count } from '../format.ts';
import type { CheckedRow, DeliveryRow } from '../shared.ts';

const FIELDS = Object.keys(LABELS) as (keyof DeliveryRow)[];
const isNumber = (field: keyof DeliveryRow) => ['quantity', 'purchasePrice', 'mrp'].includes(field);

interface Props {
  rows: CheckedRow[];
  isLocked: boolean;
  edit: (position: number) => void;
  remove: (position: number) => void;
}

/** Every row as it was typed or read, with what is wrong with it below the value. */
export function DeliveryTable({ rows, isLocked, edit, remove }: Props) {
  const [onlyWrong, setOnlyWrong] = useState(false);
  const numbered = rows.map((checked, position) => ({ checked, position }));
  const wrong = numbered.filter(({ checked }) => checked.problems.length > 0);
  // Nothing to filter any more once the last problem is corrected.
  const shown = onlyWrong && wrong.length > 0 ? wrong : numbered;

  return (
    <div className="panel">
      {wrong.length > 0 && wrong.length < rows.length && (
        <label className="panel-head check">
          <input
            type="checkbox"
            checked={onlyWrong}
            onChange={(event) => {
              setOnlyWrong(event.target.checked);
            }}
          />
          Show only the {count(wrong.length, 'row')} to correct
        </label>
      )}
      <table className="table delivery-table">
        <thead>
          <tr>
            <th>Row</th>
            {FIELDS.map((field) => (
              <th key={field} className={isNumber(field) ? 'number' : undefined}>
                {LABELS[field]}
              </th>
            ))}
            <th>
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ checked, position }) => (
            <tr key={position}>
              <th scope="row">{position + 1}</th>
              {FIELDS.map((field) => (
                <Cell key={field} checked={checked} field={field} />
              ))}
              <td className="delivery-actions">
                <button
                  type="button"
                  className="link-button"
                  aria-label={`Edit row ${position + 1}`}
                  disabled={isLocked}
                  onClick={() => {
                    edit(position);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="link-button"
                  aria-label={`Remove row ${position + 1}`}
                  disabled={isLocked}
                  onClick={() => {
                    remove(position);
                  }}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ checked, field }: { checked: CheckedRow; field: keyof DeliveryRow }) {
  const problem = checked.problems.find((note) => note.field === field)?.message;
  const hint = checked.hints.find((note) => note.field === field)?.message;
  return (
    <td
      className={isNumber(field) ? 'number' : undefined}
      data-label={LABELS[field]}
      data-wrong={problem !== undefined || undefined}
    >
      {checked.row[field] || <span className="soft">empty</span>}
      {problem !== undefined && <span className="cell-detail alert-text">{problem}</span>}
      {problem === undefined && hint !== undefined && <span className="cell-detail">{hint}</span>}
    </td>
  );
}
