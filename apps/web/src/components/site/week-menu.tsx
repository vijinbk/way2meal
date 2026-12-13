import { type ResolvedMenu, SLOTS } from '@way2meal/shared';
import { Badge, cx } from '@/components/ui';
import { dayLabel, WEEKDAYS } from '@/lib/format';
import type { WeekMenu } from '@/lib/server/public-data';
import { MealItems, NutritionPills } from './meal';

/** Mon–Sat (plus any day the kitchen opens) with lunch and dinner side by side. */
export function WeekMenuGrid({
  week,
  withDescriptions = false,
}: {
  week: WeekMenu;
  withDescriptions?: boolean;
}) {
  const dates = [...new Set(week.days.map((d) => d.date))].filter((date) =>
    week.days.some((d) => d.date === date && (d.isServiceDay || d.holiday)),
  );
  const find = (date: string, slot: string) =>
    week.days.find((d) => d.date === date && d.slot === slot) as ResolvedMenu | undefined;

  return (
    <div className="overflow-hidden rounded-3xl border-2 border-ink bg-paper shadow-sticker">
      <div className="hidden grid-cols-[10rem_1fr_1fr] border-b-2 border-ink bg-sun md:grid">
        <div className="px-5 py-3 font-display font-bold">Day</div>
        {SLOTS.map((s) => (
          <div key={s} className="border-l-2 border-ink px-5 py-3 font-display font-bold">
            {s === 'LUNCH' ? 'Lunch' : 'Dinner'}
          </div>
        ))}
      </div>
      <ol>
        {dates.map((date, i) => {
          const first = find(date, 'LUNCH') ?? find(date, 'DINNER');
          const isToday = date === week.today;
          return (
            <li
              key={date}
              className={cx(
                'grid gap-4 px-5 py-5 md:grid-cols-[10rem_1fr_1fr] md:gap-0 md:p-0',
                i > 0 && 'border-t border-line',
                isToday && 'bg-sun-soft/60',
              )}
            >
              <div className="flex items-center gap-2 md:flex-col md:items-start md:justify-center md:px-5 md:py-5">
                <span className="font-display text-lg font-bold">
                  {WEEKDAYS[(first?.weekday ?? 1) - 1]}
                </span>
                <span className="text-sm text-ink-soft">{dayLabel(date).split(', ')[1]}</span>
                {isToday && <Badge tone="brand">Today</Badge>}
              </div>
              {SLOTS.map((slot) => {
                const meal = find(date, slot);
                return (
                  <div
                    key={slot}
                    className="flex flex-col gap-2 md:border-l md:border-line md:px-5 md:py-5"
                  >
                    <span className="text-xs font-bold uppercase tracking-wider text-ink-faint md:hidden">
                      {slot === 'LUNCH' ? 'Lunch' : 'Dinner'}
                    </span>
                    {meal ? (
                      <>
                        {meal.source === 'OVERRIDE' && (
                          <Badge tone="amber">{meal.note ?? 'Special'}</Badge>
                        )}
                        <MealItems meal={meal} withDescriptions={withDescriptions} />
                        {meal.isServiceDay && <NutritionPills meal={meal} />}
                      </>
                    ) : (
                      <p className="text-sm text-ink-soft">—</p>
                    )}
                  </div>
                );
              })}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
