import { api } from './api.ts';
import type { MedicineOnShelf } from './shared.ts';

export const findMedicines = (search: string) =>
  api.get<MedicineOnShelf[]>(`/medicines?search=${encodeURIComponent(search)}`);
