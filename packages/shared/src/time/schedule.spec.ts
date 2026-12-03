import { isoWeekday } from './ist';
import {
  firstFreeServiceDayOnOrAfter,
  nextFreeServiceDayAfter,
  scheduleDates,
  validUntil,
} from './schedule';
import type { ServiceCalendar } from './service-calendar';

const monSat: ServiceCalendar = { serviceWeekdays: [1, 2, 3, 4, 5, 6], holidays: [] };

describe('scheduling rules', () => {
  it('a monthly plan starting Tue 10 Nov 2026 gets 26 Mon–Sat dates, skipping a holiday', () => {
    const calendar: ServiceCalendar = { ...monSat, holidays: [{ date: '2026-11-19', slot: null }] };
    const dates = scheduleDates('2026-11-10', 26, 'LUNCH', calendar);
    expect(dates).toHaveLength(26);
    expect(new Set(dates).size).toBe(26);
    expect(dates.every((d) => isoWeekday(d) <= 6)).toBe(true);
    expect(dates).not.toContain('2026-11-19');
    expect(dates[0]).toBe('2026-11-10');
    expect(dates.at(-1)).toBe('2026-12-10');
  });

  it('avoids days already taken by another plan in the same slot', () => {
    const occupied = new Set(['2026-11-10', '2026-11-11']);
    expect(scheduleDates('2026-11-09', 3, 'LUNCH', monSat, occupied)).toEqual([
      '2026-11-09',
      '2026-11-12',
      '2026-11-13',
    ]);
  });

  it('carry-forward goes to the next free service day after the last meal', () => {
    // Last meal Sat 14 Nov → Sunday is off → Mon 16 Nov.
    expect(nextFreeServiceDayAfter('2026-11-14', 'LUNCH', monSat, new Set())).toBe('2026-11-16');
    // …unless Monday is taken by a renewal.
    expect(nextFreeServiceDayAfter('2026-11-14', 'LUNCH', monSat, new Set(['2026-11-16']))).toBe(
      '2026-11-17',
    );
  });

  it('respects slot-specific holidays', () => {
    const dinnerOff: ServiceCalendar = {
      ...monSat,
      holidays: [{ date: '2026-11-16', slot: 'DINNER' }],
    };
    expect(firstFreeServiceDayOnOrAfter('2026-11-16', 'LUNCH', dinnerOff, new Set())).toBe(
      '2026-11-16',
    );
    expect(firstFreeServiceDayOnOrAfter('2026-11-16', 'DINNER', dinnerOff, new Set())).toBe(
      '2026-11-17',
    );
  });

  it('validity counts calendar days from the start', () => {
    expect(validUntil('2026-11-09', 14)).toBe('2026-11-22');
    expect(validUntil('2026-11-09', 1)).toBe('2026-11-09');
  });
});
