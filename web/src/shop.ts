import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';
import type { ShopInfo } from './shared.ts';

const INDIA = 'Asia/Kolkata';

export function useShopInfo(): ShopInfo | undefined {
  return useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopInfo>('/shop') }).data;
}

export function useTimeZone(): string {
  return useShopInfo()?.timeZone ?? INDIA;
}
