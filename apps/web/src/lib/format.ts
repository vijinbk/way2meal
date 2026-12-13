import { type IsoDate, type ResolvedMenu, isoDateToDbDate } from '@way2meal/shared';

const day = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** "Mon, 16 Nov" for an IST calendar date. */
export function dayLabel(date: IsoDate): string {
  return day.format(isoDateToDbDate(date));
}

const longDay = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** "Monday, 16 Nov" */
export function longDayLabel(date: IsoDate): string {
  return longDay.format(isoDateToDbDate(date));
}

export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** "35 g+ protein", "350–450 kcal" parts of a meal, or null when not set. */
export function nutrition(m: Pick<ResolvedMenu, 'proteinG' | 'kcalMin' | 'kcalMax'>) {
  const kcal =
    m.kcalMin != null && m.kcalMax != null && m.kcalMax !== m.kcalMin
      ? `${m.kcalMin}–${m.kcalMax}`
      : m.kcalMin != null || m.kcalMax != null
        ? String(m.kcalMin ?? m.kcalMax)
        : null;
  return {
    protein: m.proteinG != null ? `${m.proteinG} g+` : null,
    kcal: kcal ? `${kcal} kcal` : null,
  };
}

/** "10:00 AM" from an "HH:mm" cutoff. */
export function clockLabel(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
}
