import { existsSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { MongoNetworkError, MongoServerSelectionError } from 'mongodb';
import { ZodError } from 'zod';
import type { Store } from './database.ts';
import { Refusal, notFound } from './refusal.ts';
import { apiRoutes } from './routes.ts';
import type { ErrorBody } from './types.ts';

const WEB_FILES = fileURLToPath(new URL('../../web/dist', import.meta.url));

export interface AppOptions {
  timeZone: string;
  clock?: () => Date;
}

export function createApp(store: Store, { timeZone, clock = () => new Date() }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');

  app.use('/api', refuseOtherSites, express.json({ limit: '1mb' }), apiRoutes(store, timeZone, clock));
  app.use('/api', () => {
    throw notFound('address');
  });
  if (existsSync(WEB_FILES)) serveWebApp(app);
  app.use(answerWithError);
  return app;
}

/**
 * There are no accounts, so without this any page that is open in a browser at the counter could send
 * requests to the shop. Browsers name the page's own address in the Origin header.
 */
function refuseOtherSites(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.get('Origin');
  const isForeign = origin && (!URL.canParse(origin) || new URL(origin).host !== req.get('Host'));
  if (isForeign || isWebsite(req.hostname)) {
    throw new Refusal(403, 'other_site', 'Requests from other websites are not accepted.');
  }
  next();
}

/**
 * A website can point its own name at this server. For the browser, its page then belongs to the shop,
 * and the Origin header fits as well ("DNS rebinding"). That doesn't work with an IP address or with a
 * name from the shop's own network.
 */
function isWebsite(hostname: string): boolean {
  return hostname.includes('.') && !isIPv4(hostname) && !hostname.endsWith('.local');
}

function serveWebApp(app: express.Express): void {
  // The names of these files change with their content, so browsers may keep them.
  app.use('/assets', express.static(`${WEB_FILES}/assets`, { immutable: true, maxAge: '1y' }));
  app.use(express.static(WEB_FILES, { index: false }));
  app.get('/{*page}', (_req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile(`${WEB_FILES}/index.html`);
  });
}

function answerWithError(error: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, ...body } = describeError(error);
  if (status >= 500) console.error(error);
  res.status(status).json({ error: body } satisfies ErrorBody);
}

function describeError(error: unknown): ErrorBody['error'] & { status: number } {
  if (error instanceof Refusal) {
    return { status: error.status, code: error.code, message: error.message, ...error.details };
  }
  if (error instanceof ZodError) {
    return {
      status: 400,
      code: 'invalid_request',
      message: 'Some of the values cannot be used.',
      fields: error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
    };
  }
  if (error instanceof MongoServerSelectionError || error instanceof MongoNetworkError) {
    return { status: 503, code: 'no_database', message: 'The database cannot be reached.' };
  }
  if (isHttpError(error)) {
    return { status: error.status, code: 'invalid_request', message: error.message };
  }
  return { status: 500, code: 'unexpected', message: 'Something went wrong on the server.' };
}

/** What Express throws for a body that is too large or not JSON. */
function isHttpError(error: unknown): error is Error & { status: number } {
  return error instanceof Error && 'expose' in error && error.expose === true && 'status' in error;
}
