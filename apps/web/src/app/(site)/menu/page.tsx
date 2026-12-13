import type { ResolvedMenu } from '@way2meal/shared';
import type { Metadata } from 'next';
import { MenuShowcase } from '@/components/site/menu-showcase';
import { PageHero } from '@/components/site/sections';
import { ButtonLink } from '@/components/ui';
import { WEEKDAYS, dayLabel, nutrition } from '@/lib/format';
import { getWeekMenu } from '@/lib/server/public-data';

export const metadata: Metadata = {
  title: 'This week’s menu',
  description:
    'The Way2meal lunch and dinner menu for this week: a fixed high-protein meal for each weekday, 35 g+ protein and 350–450 kcal.',
  alternates: { canonical: '/menu' },
};

/** Every item with its description, day by day: the text version of the photo cards. */
function DayByDay({ days }: { days: ResolvedMenu[] }) {
  const dates = [...new Set(days.map((d) => d.date))].filter((date) =>
    days.some((d) => d.date === date && d.isServiceDay),
  );
  return (
    <div className="overflow-hidden rounded-lg border border-night-line">
      {dates.map((date, i) => (
        <div
          key={date}
          className={`grid gap-6 bg-night-2 p-6 md:grid-cols-[10rem_1fr_1fr] ${i > 0 ? 'border-t border-night-line' : ''}`}
        >
          <div>
            <p className="font-display text-2xl font-black uppercase">
              {WEEKDAYS[(days.find((d) => d.date === date)?.weekday ?? 1) - 1]}
            </p>
            <p className="text-sm text-smoke">{dayLabel(date)}</p>
          </div>
          {(['LUNCH', 'DINNER'] as const).map((slot) => {
            const meal = days.find((d) => d.date === date && d.slot === slot);
            const n = meal ? nutrition(meal) : null;
            return (
              <div key={slot} className="flex flex-col gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-[0.2em] text-sun">
                  {slot === 'LUNCH' ? 'Lunch' : 'Dinner'}
                  {meal?.source === 'OVERRIDE' && ` · ${meal.note ?? 'Special'}`}
                </span>
                {meal && meal.items.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {meal.items.map((item) => (
                      <li key={item.id}>
                        <span className="font-semibold">{item.name}</span>
                        {item.description && (
                          <span className="block text-sm text-smoke">{item.description}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-smoke">—</p>
                )}
                {n && (n.protein || n.kcal) && (
                  <p className="text-sm text-white/60">
                    {[n.protein && `${n.protein} protein`, n.kcal].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export default async function MenuPage() {
  const week = await getWeekMenu();
  return (
    <>
      <PageHero
        eyebrow={week ? `Week of ${dayLabel(week.monday)}` : 'Menu'}
        title="This week’s"
        accent="menu."
        intro="Every meal is built around chicken breast, with 35 g+ protein and 350–450 kcal. Same day, same dish, every week."
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-16 px-4 py-16 sm:px-6">
        {week ? (
          <>
            <MenuShowcase days={week.days} today={week.today} />
            <section className="flex flex-col gap-6">
              <h2 className="font-display text-4xl font-black uppercase">
                What’s in <span className="text-sun">each meal</span>
              </h2>
              <DayByDay days={week.days} />
            </section>
          </>
        ) : (
          <p className="text-smoke">
            This week’s menu isn’t available right now. Please check back shortly.
          </p>
        )}
        <div className="flex flex-col gap-5 rounded-lg bg-sun p-7 text-night sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl font-display text-2xl font-black uppercase leading-tight">
            Subscribers get this menu delivered automatically.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/plans" variant="dark">
              See plans
            </ButtonLink>
            <ButtonLink
              href="/app/book"
              prefetch={false}
              className="border-2 border-night bg-transparent hover:bg-night/10"
            >
              Book one meal
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}
