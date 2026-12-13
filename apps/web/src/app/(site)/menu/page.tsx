import type { Metadata } from 'next';
import { PageHero } from '@/components/site/sections';
import { WeekMenuGrid } from '@/components/site/week-menu';
import { ButtonLink } from '@/components/ui';
import { dayLabel } from '@/lib/format';
import { getWeekMenu } from '@/lib/server/public-data';

export const metadata: Metadata = {
  title: 'This week’s menu',
  description:
    'The Way2meal lunch and dinner menu for this week: a fixed high-protein meal for each weekday, 35 g+ protein and 350–450 kcal.',
  alternates: { canonical: '/menu' },
};

export default async function MenuPage() {
  const week = await getWeekMenu();
  return (
    <>
      <PageHero
        eyebrow="Menu"
        title="This week’s lunch and dinner"
        intro={
          week
            ? `Week of ${dayLabel(week.monday)}. Every meal is built around chicken breast, with 35 g+ protein and 350–450 kcal.`
            : 'Every meal is built around chicken breast, with 35 g+ protein and 350–450 kcal.'
        }
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 pt-12 sm:px-6">
        {week ? (
          <WeekMenuGrid week={week} withDescriptions />
        ) : (
          <p className="rounded-2xl border border-line bg-paper p-5 text-ink-soft">
            This week’s menu isn’t available right now. Please check back shortly.
          </p>
        )}
        <div className="flex flex-col gap-4 rounded-3xl border-2 border-ink bg-paper p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-ink-soft">
            Subscribers get this menu delivered automatically. Not ready to subscribe? Book a single
            meal for any open day.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/plans">See plans</ButtonLink>
            <ButtonLink href="/app/book" variant="secondary" prefetch={false}>
              Book one meal
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}
