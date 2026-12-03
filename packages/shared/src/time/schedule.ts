import type { Slot } from '../enums';
import { type IsoDate, addDays } from './ist';
import { type ServiceCalendar, firstServiceDayOnOrAfter } from './service-calendar';

/**
 * Pure scheduling rules for subscriptions. "Free" means a service day on which
 * the customer has no other meal in the same slot (e.g. from an overlapping
 * renewal), so two plans never deliver twice on one day.
 */

/** Guards against misconfiguration looping forever (≈ 10 years). */
const MAX_SCAN = 3660;

/** First free service day on or after `from`. */
export function firstFreeServiceDayOnOrAfter(
  from: IsoDate,
  slot: Slot,
  calendar: ServiceCalendar,
  occupied: ReadonlySet<IsoDate>,
): IsoDate {
  let date = firstServiceDayOnOrAfter(from, slot, calendar);
  for (let i = 0; i < MAX_SCAN; i++) {
    if (!occupied.has(date)) return date;
    date = firstServiceDayOnOrAfter(addDays(date, 1), slot, calendar);
  }
  throw new Error(`No free service day within ${MAX_SCAN} days of ${from}`);
}

/** Where a carried-forward meal goes: the first free service day after the plan's current last meal. */
export function nextFreeServiceDayAfter(
  date: IsoDate,
  slot: Slot,
  calendar: ServiceCalendar,
  occupied: ReadonlySet<IsoDate>,
): IsoDate {
  return firstFreeServiceDayOnOrAfter(addDays(date, 1), slot, calendar, occupied);
}

/** Dates for `count` meals on consecutive free service days starting on or after `start`. */
export function scheduleDates(
  start: IsoDate,
  count: number,
  slot: Slot,
  calendar: ServiceCalendar,
  occupied: ReadonlySet<IsoDate> = new Set(),
): IsoDate[] {
  const dates: IsoDate[] = [];
  let date = start;
  while (dates.length < count) {
    date = firstFreeServiceDayOnOrAfter(date, slot, calendar, occupied);
    dates.push(date);
    date = addDays(date, 1);
  }
  return dates;
}

/** Last date a plan's meals may be delivered on: validity counts calendar days from the start date. */
export function validUntil(startDate: IsoDate, validityDays: number): IsoDate {
  return addDays(startDate, validityDays - 1);
}
