import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { NoAnswer, api, newRequestKey } from './api.ts';
import { useSessionState } from './session-state.ts';

interface Pending<Body> {
  requestKey: string;
  body: Body;
}

export interface Saving<Body, Result> {
  /** "unanswered" means that it may or may not have been saved. Only asking again can tell. */
  state: 'idle' | 'sending' | 'unanswered';
  /** Resolves to null when no answer came. Throws Refused when the server said no. */
  send: (body: Body) => Promise<Result | null>;
  /** Sends the unanswered request once more, with the same key, so that it cannot be saved twice. */
  askAgain: () => Promise<Result | null>;
}

/**
 * Sends something that must be saved once. The request and its key are kept until the server has said what
 * became of them, also across a reload of the page.
 */
export function useSaving<Body, Result>(name: string, path: string): Saving<Body, Result> {
  const queries = useQueryClient();
  const [pending, setPending] = useSessionState<Pending<Body> | null>(`unanswered ${name}`, null);
  const [isSending, setIsSending] = useState(false);
  const inFlight = useRef<Promise<Result | null>>(null);

  async function post(request: Pending<Body>): Promise<Result | null> {
    setPending(request);
    setIsSending(true);
    try {
      const result = await api.post<Result>(path, request);
      answered();
      return result;
    } catch (error) {
      if (error instanceof NoAnswer) return null;
      answered();
      throw error;
    } finally {
      setIsSending(false);
      inFlight.current = null;
    }
  }

  function answered() {
    setPending(null);
    // The stock is different now, or it already was and that is why the server refused.
    void queries.invalidateQueries();
  }

  function start(request: Pending<Body>): Promise<Result | null> {
    // The second click of a double click gets the answer to the first.
    inFlight.current ??= post(request);
    return inFlight.current;
  }

  return {
    state: isSending ? 'sending' : pending ? 'unanswered' : 'idle',
    send: (body) => start(pending ?? { requestKey: newRequestKey(), body }),
    askAgain: () => (pending ? start(pending) : Promise.resolve(null)),
  };
}
