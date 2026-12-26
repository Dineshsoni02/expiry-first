import { z } from 'zod';
import { isTimeZone } from './calendar.ts';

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

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = settings.safeParse(env);
  if (!result.success) throw new Error(`Wrong setting. ${z.prettifyError(result.error)}`);
  const { MONGODB_URL, HOST, PORT, SHOP_TIME_ZONE } = result.data;
  return { mongoUrl: MONGODB_URL, host: HOST, port: PORT, timeZone: SHOP_TIME_ZONE };
}
