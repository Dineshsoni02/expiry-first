import { api } from './api.ts';
import type { DeliveryCheck, DeliveryRow } from './shared.ts';

/** Says what is wrong with each row. Saves nothing. */
export const checkRows = (rows: DeliveryRow[]) =>
  api.post<DeliveryCheck>('/deliveries/check', { body: { rows } });

export const checkCsv = (csv: string) => api.post<DeliveryCheck>('/deliveries/check', { body: { csv } });

export const LABELS: Record<keyof DeliveryRow, string> = {
  medicine: 'Medicine',
  batchNumber: 'Batch number',
  expiry: 'Expiry',
  quantity: 'Packs',
  purchasePrice: 'Purchase price',
  mrp: 'MRP',
  supplier: 'Supplier',
};
