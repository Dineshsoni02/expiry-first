import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { isTimeZone } from './calendar.ts';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));

const settings = z.object({
  MONGODB_URL: z.string().default('mongodb://127.0.0.1:27100/expiry_first?replicaSet=rs0'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  SHOP_TIME_ZONE: z
    .string()
    .default('Asia/Kolkata')
    .refine(isTimeZone, 'is not a time zone name such as Asia/Kolkata'),
});

export interface Config {
  mongoUrl: string;
  host: string;
  port: number;
  timeZone: string;
}

/** Reads the settings from the environment, then from the file .env, then from the defaults. */
export function readConfig(): Config {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const result = settings.safeParse(process.env);
  if (!result.success) throw new Error(`Wrong setting. ${z.prettifyError(result.error)}`);
  const { MONGODB_URL, HOST, PORT, SHOP_TIME_ZONE } = result.data;
  return { mongoUrl: MONGODB_URL, host: HOST, port: PORT, timeZone: SHOP_TIME_ZONE };
}
