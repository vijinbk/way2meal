import { type IsoDate, isoDateToDbDate } from '@way2meal/shared';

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
