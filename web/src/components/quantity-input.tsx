import type { KeyboardEventHandler } from 'react';

interface Props {
  id?: string | undefined;
  label: string;
  /** Below the minimum the field is empty, which the page has to refuse to save. */
  value: number;
  minimum: 0 | 1;
  change: (quantity: number) => void;
  disabled: boolean;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
}

const HIGHEST = 100_000;

export function QuantityInput({ label, value, minimum, change, disabled, ...input }: Props) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label="One less"
        disabled={disabled || value <= minimum}
        onClick={() => {
          change(value - 1);
        }}
      >
        −
      </button>
      <input
        {...input}
        className="input"
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        disabled={disabled}
        value={value < minimum ? '' : String(value)}
        onFocus={(event) => {
          event.target.select();
        }}
        onChange={(event) => {
          change(Math.min(HIGHEST, Number(event.target.value.replace(/\D/g, ''))));
        }}
      />
      <button
        type="button"
        aria-label="One more"
        disabled={disabled || value >= HIGHEST}
        onClick={() => {
          change(value + 1);
        }}
      >
        +
      </button>
    </span>
  );
}
