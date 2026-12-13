import 'server-only';
import {
  type IsoDate,
  type PublicConfig,
  type ResolvedMenu,
  addDays,
  isoWeekday,
  istDateOf,
} from '@way2meal/shared';
import { cacheLife, cacheTag } from 'next/cache';
import type { AddOnOption, PlanOption } from '@/lib/types';
import { API_URL } from './session';

/**
 * Public data for the marketing pages, fetched on the server and cached.
 * Every getter returns null instead of throwing, so a sleeping or unreachable
 * API (e.g. during a CI build) gives a page with fallbacks, cached only briefly,
 * rather than a failed build or an error page.
 */
async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(15_000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export interface WeekMenu {
  /** IST date the week was computed on */
  today: IsoDate;
  monday: IsoDate;
  days: ResolvedMenu[];
}

/** This week's menu (next week's from Sunday), both slots. Refreshed hourly. */
export async function getWeekMenu(): Promise<WeekMenu | null> {
  'use cache';
  cacheTag('menu');
  const today = istDateOf(new Date());
  // On Sunday (kitchen closed) show the week that starts tomorrow.
  const monday = addDays(today, isoWeekday(today) === 7 ? 1 : 1 - isoWeekday(today));
  const days = await getJson<ResolvedMenu[]>(`/menu?from=${monday}&to=${addDays(monday, 6)}`);
  if (!days) {
    cacheLife('minutes');
    return null;
  }
  cacheLife('hours');
  return { today, monday, days };
}

export async function getPlans(): Promise<PlanOption[] | null> {
  'use cache';
  cacheTag('plans');
  const plans = await getJson<PlanOption[]>('/plans');
  if (plans) cacheLife('hours');
  else cacheLife('minutes');
  return plans;
}

export async function getAddOns(): Promise<AddOnOption[] | null> {
  'use cache';
  cacheTag('addons');
  const addOns = await getJson<AddOnOption[]>('/addons');
  if (addOns) cacheLife('hours');
  else cacheLife('minutes');
  return addOns;
}

export async function getConfig(): Promise<PublicConfig | null> {
  'use cache';
  cacheTag('config');
  const config = await getJson<PublicConfig>('/config');
  if (config) cacheLife('hours');
  else cacheLife('minutes');
  return config;
}
