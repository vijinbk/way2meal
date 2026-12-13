import {
  type HolidayEntry,
  type IsoDate,
  type PublicConfig,
  type ResolvedMenu,
  type Slot,
  addDays,
  compareDates,
  earliestStartDate,
  isServiceDay,
  istDateOf,
} from '@way2meal/shared';

/**
 * Dates the API will accept for a new plan start or booking in a slot: open
 * service days from the earliest allowed date, within the booking window.
 * Same rule as the Android app's checkout and booking screens.
 */
export function openDates(
  now: Date,
  slot: Slot,
  config: PublicConfig,
  menu: ResolvedMenu[],
): IsoDate[] {
  const today = istDateOf(now);
  const holidays: HolidayEntry[] = menu
    .filter((m) => m.holiday)
    .map((m) => ({ date: m.date, slot: m.slot }));
  const calendar = { serviceWeekdays: config.serviceWeekdays, holidays };
  const earliest = earliestStartDate(now, slot, config.cutoffs, calendar);
  return Array.from({ length: config.bookingDaysAhead + 1 }, (_, i) => addDays(today, i)).filter(
    (d) => compareDates(d, earliest) >= 0 && isServiceDay(d, slot, calendar),
  );
}
