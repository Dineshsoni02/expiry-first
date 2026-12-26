import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, type Ref, useId, useState } from 'react';
import { api } from '../api.ts';
import { sum } from '../cart.ts';
import { packs } from '../format.ts';
import { type MedicineOnShelf, printExpiry } from '../shared.ts';

interface Props {
  ref: Ref<HTMLInputElement>;
  select: (medicine: MedicineOnShelf) => void;
  disabled: boolean;
}

/** A search field with a list below it. The arrow keys move through the list and Enter takes a medicine. */
export function MedicineSearch({ ref, select, disabled }: Props) {
  const id = useId();
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const search = text.trim();
  const hits = useQuery({
    queryKey: ['medicines', search],
    queryFn: () => api.get<MedicineOnShelf[]>(`/medicines?search=${encodeURIComponent(search)}`),
    enabled: search !== '',
    placeholderData: keepPreviousData,
    // The batches that come with a medicine go on the bill, so an answer from earlier must not be used again.
    gcTime: 0,
  });
  const isOpen = search !== '' && hits.data !== undefined;
  const list = hits.data ?? [];

  function take(medicine: MedicineOnShelf | undefined) {
    if (!medicine || medicine.batches.length === 0) return;
    setText('');
    setActive(0);
    select(medicine);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (list.length > 0) setActive((active + step + list.length) % list.length);
    } else if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      // While the list still belongs to the text before the last key, Enter could take the wrong medicine.
      if (!hits.isPlaceholderData) take(list[active]);
    } else if (event.key === 'Escape') {
      setText('');
    }
  }

  return (
    <div className="search">
      <label htmlFor={id} className="visually-hidden">
        Medicine
      </label>
      <input
        ref={ref}
        id={id}
        className="input"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={isOpen && list.length > 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        autoFocus
        placeholder="Type a medicine, for example para 650"
        disabled={disabled}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {isOpen && (
        <ul id={`${id}-list`} className="search-list" role="listbox" aria-label="Medicines">
          {list.map((medicine, index) => (
            <li
              key={medicine.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              aria-disabled={medicine.batches.length === 0}
              onPointerMove={() => {
                setActive(index);
              }}
              // The field would lose the focus on pointer down, before the click arrives.
              onPointerDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                take(medicine);
              }}
            >
              <span>{medicine.name}</span>
              <span className="soft small">{stockOf(medicine)}</span>
            </li>
          ))}
          {list.length === 0 && (
            <li className="search-none soft" role="option" aria-selected={false} aria-disabled>
              No medicine with this name.
            </li>
          )}
        </ul>
      )}
      {hits.isError && (
        <p className="alert-text" role="alert">
          {hits.error.message}
        </p>
      )}
    </div>
  );
}

function stockOf({ batches }: MedicineOnShelf): string {
  const [first] = batches;
  if (!first) return 'Not in stock';
  return `${packs(sum(batches.map((batch) => batch.quantity)))}, first expiry ${printExpiry(first.expiryMonth)}`;
}
