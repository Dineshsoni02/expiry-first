import { useRef } from 'react';
import { checkCsv } from '../delivery.ts';
import type { DeliveryRow } from '../shared.ts';

interface Props {
  disabled: boolean;
  loaded: (rows: DeliveryRow[]) => void;
  failed: (message: string) => void;
}

/** Reads a CSV file into rows. Choosing a file saves nothing. */
export function CsvButton({ disabled, loaded, failed }: Props) {
  const input = useRef<HTMLInputElement>(null);

  async function read(file: File) {
    try {
      const { rows } = await checkCsv(await file.text());
      loaded(rows.map(({ row }) => row));
    } catch (error) {
      failed(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        aria-label="CSV file with a delivery"
        hidden
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          if (file) void read(file);
          // Without this, choosing the same file again after correcting it would do nothing.
          event.target.value = '';
        }}
      />
      <button type="button" className="button" disabled={disabled} onClick={() => input.current?.click()}>
        Load a CSV file
      </button>
    </>
  );
}
