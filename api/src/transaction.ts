import { createHash } from 'node:crypto';
import {
  type ClientSession,
  type Collection,
  type Filter,
  ObjectId,
  type OptionalUnlessRequiredId,
  WriteConcern,
} from 'mongodb';
import type { SavedOnce, Store } from './database.ts';
import { Refusal } from './refusal.ts';

/** A counter with a customer in front of it cannot wait for the two minutes that the driver would retry. */
const RETRY_FOR_MS = 8000;

/**
 * Runs the work so that all of it is saved or nothing. When another request changes the same batch first,
 * MongoDB aborts this one with a write conflict, and the driver runs `work` again from the start on fresh
 * data. So `work` must not keep anything from an earlier attempt.
 */
export async function inTransaction<T>(
  store: Store,
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const giveUpAt = performance.now() + RETRY_FOR_MS;
  return store.client.withSession((session) =>
    session.withTransaction(
      () => {
        if (performance.now() > giveUpAt) {
          throw new Refusal(503, 'busy', 'The stock is busy at another counter. Try again.');
        }
        return work(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: new WriteConcern('majority') },
    ),
  );
}

export interface Request {
  /** Chosen by the browser and sent again unchanged when it repeats a request. */
  key: string;
  body: unknown;
}

export interface Saved<T> {
  document: T;
  /** True when an earlier request with the same key had already saved it. */
  repeated: boolean;
}

/**
 * Saves the document that `work` returns, once per request key. The key is saved in the same transaction
 * as the stock changes, so either both exist or neither does. Two requests with the same key at the same
 * moment collide on its unique index: one of them is run again and then finds the document of the other.
 */
export async function saveOnce<T extends SavedOnce>(
  store: Store,
  collection: Collection<T>,
  request: Request,
  work: (session: ClientSession, id: ObjectId) => Promise<Omit<T, '_id' | 'requestKey' | 'requestHash'>>,
): Promise<Saved<T>> {
  const requestHash = hashOf(request.body);
  return inTransaction(store, async (session) => {
    const earlier = await collection.findOne({ requestKey: request.key } as Filter<T>, { session });
    if (earlier) {
      if (earlier.requestHash !== requestHash) {
        throw new Refusal(422, 'key_reused', 'This request key was already used for something else.');
      }
      return { document: earlier as T, repeated: true };
    }
    const _id = new ObjectId();
    const document = {
      ...(await work(session, _id)),
      _id,
      requestKey: request.key,
      requestHash,
    } as unknown as T;
    await collection.insertOne(document as OptionalUnlessRequiredId<T>, { session });
    return { document, repeated: false };
  });
}

export function hashOf(body: unknown): string {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}
