import { useState } from 'react';

/**
 * State that survives a reload but stays in its tab, because every counter has its own bill. It is written
 * at once and not in an effect: a request must never be on its way before it can be remembered.
 */
export function useSessionState<T>(name: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const stored = sessionStorage.getItem(name);
    return stored === null ? initial : (JSON.parse(stored) as T);
  });
  const change = (next: T) => {
    sessionStorage.setItem(name, JSON.stringify(next));
    setValue(next);
  };
  return [value, change];
}
