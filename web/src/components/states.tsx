import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { NoAnswer } from '../api.ts';

interface LoadedProps<T> {
  query: UseQueryResult<T>;
  /** For example "the stock". */
  what: string;
  children: (data: T) => ReactNode;
}

/** Shows what a query returned, or that it is loading or failed. */
export function Loaded<T>({ query, what, children }: LoadedProps<T>) {
  if (query.data === undefined) {
    return query.isError ? <LoadError error={query.error} retry={query.refetch} /> : <Loading what={what} />;
  }
  return (
    <>
      {query.isError && (
        <p className="notice is-alert" role="alert">
          The server does not answer, so this may be out of date.
        </p>
      )}
      {children(query.data)}
    </>
  );
}

function Loading({ what }: { what: string }) {
  return (
    <div className="loading" role="status">
      <span className="visually-hidden">Loading {what}</span>
      <i />
      <i />
      <i />
    </div>
  );
}

function LoadError({ error, retry }: { error: Error; retry: () => unknown }) {
  return (
    <div className="notice is-alert" role="alert">
      <h2>{error instanceof NoAnswer ? 'No connection to the shop’s server' : 'This could not be loaded'}</h2>
      <p>{error.message}</p>
      <button type="button" className="button" onClick={() => void retry()}>
        Try again
      </button>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
