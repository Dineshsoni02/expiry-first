import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { api } from '../api.ts';
import { LABELS, checkRows } from '../delivery.ts';
import { type DeliveryRow, nameKey, type RowNote, type SupplierView } from '../shared.ts';
import { Field } from './field.tsx';
import { SupplierDialog } from './supplier-dialog.tsx';

const EMPTY: DeliveryRow = {
  medicine: '',
  batchNumber: '',
  expiry: '',
  quantity: '',
  purchasePrice: '',
  mrp: '',
  supplier: '',
};

const TEXT_FIELDS = [
  { field: 'medicine', placeholder: 'Name, strength and pack', inputMode: 'text' },
  { field: 'batchNumber', placeholder: 'As on the pack', inputMode: 'text' },
  { field: 'expiry', placeholder: '03/2028', inputMode: 'text' },
  { field: 'quantity', placeholder: '20', inputMode: 'numeric' },
  { field: 'purchasePrice', placeholder: '18.40', inputMode: 'decimal' },
  { field: 'mrp', placeholder: '25.00', inputMode: 'decimal' },
] as const;

interface Props {
  rows: DeliveryRow[];
  /** The position of the row that is being corrected, or null for a new one. */
  editing: number | null;
  save: (rows: DeliveryRow[]) => void;
  leave: () => void;
}

export function DeliveryForm({ rows, editing, save, leave }: Props) {
  const [row, setRow] = useState<DeliveryRow>((editing === null ? undefined : rows[editing]) ?? EMPTY);
  const [problems, setProblems] = useState<RowNote[]>([]);
  const firstField = useRef<HTMLInputElement>(null);

  // The new row is checked together with the others, because rows can contradict each other.
  const check = useMutation({
    mutationFn: async () => {
      const position = editing ?? rows.length;
      const all = rows.toSpliced(position, 1, row);
      const result = await checkRows(all);
      return { all, problems: result.rows[position]?.problems ?? [] };
    },
    onSuccess: (result) => {
      setProblems(result.problems);
      if (result.problems.length > 0) return;
      setRow({ ...EMPTY, supplier: row.supplier });
      firstField.current?.focus();
      save(result.all);
    },
  });

  const problemOf = (field: keyof DeliveryRow) =>
    problems.find((problem) => problem.field === field)?.message;
  const change = (field: keyof DeliveryRow, value: string) => {
    setRow({ ...row, [field]: value });
    setProblems(problems.filter((problem) => problem.field !== field));
  };

  return (
    <form
      className="panel panel-body delivery-form"
      aria-label={editing === null ? 'Add a batch' : `Correct row ${editing + 1}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!check.isPending) check.mutate();
      }}
    >
      {TEXT_FIELDS.map(({ field, ...input }) => (
        <Field
          key={field}
          className={`field-${field}`}
          label={LABELS[field]}
          autoComplete="off"
          value={row[field]}
          problem={problemOf(field)}
          onChange={(event) => {
            change(field, event.target.value);
          }}
          {...input}
          {...(field === 'medicine' ? { ref: firstField, autoFocus: true } : {})}
        />
      ))}
      <SupplierField
        value={row.supplier}
        problem={problemOf('supplier')}
        change={(name) => {
          change('supplier', name);
        }}
      />
      <div className="row">
        <button type="submit" className="button">
          {editing === null ? 'Add this batch' : 'Correct the row'}
        </button>
        {editing !== null && (
          <button type="button" className="link-button" onClick={leave}>
            Leave the row as it is
          </button>
        )}
        {check.isError && (
          <span className="alert-text" role="alert">
            {check.error.message}
          </span>
        )}
      </div>
    </form>
  );
}

interface SupplierFieldProps {
  value: string;
  problem: string | undefined;
  change: (name: string) => void;
}

function SupplierField({ value, problem, change }: SupplierFieldProps) {
  const id = useId();
  const [isAdding, setIsAdding] = useState(false);
  const suppliers = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api.get<SupplierView[]>('/suppliers'),
  });
  const names = suppliers.data?.map((supplier) => supplier.name) ?? [];
  // A CSV file may write the name in capitals.
  const known = names.find((name) => nameKey(name) === nameKey(value));

  return (
    <div className="field field-supplier">
      <label htmlFor={id}>{LABELS.supplier}</label>
      <select
        id={id}
        className="input"
        value={known ?? value}
        aria-invalid={problem !== undefined}
        aria-describedby={`${id}-problem`}
        onChange={(event) => {
          change(event.target.value);
        }}
      >
        <option value="">Choose a supplier</option>
        {names.map((name) => (
          <option key={name}>{name}</option>
        ))}
        {value !== '' && known === undefined && <option value={value}>{value} (not in the list)</option>}
      </select>
      {problem !== undefined && (
        <p id={`${id}-problem`} className="field-problem">
          {problem}
        </p>
      )}
      <button
        type="button"
        className="link-button small"
        onClick={() => {
          setIsAdding(true);
        }}
      >
        Add a supplier
      </button>
      {isAdding && (
        <SupplierDialog
          name={known === undefined ? value : ''}
          saved={(supplier) => {
            change(supplier.name);
          }}
          close={() => {
            setIsAdding(false);
          }}
        />
      )}
    </div>
  );
}
