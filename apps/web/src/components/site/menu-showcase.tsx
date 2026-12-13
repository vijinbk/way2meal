'use client';

import type { ResolvedMenu, Slot } from '@way2meal/shared';
import Image from 'next/image';
import { useState } from 'react';
import { cx } from '@/components/ui';
import { dayLabel, nutrition } from '@/lib/format';

/** Placeholder photo for a weekday's meal until the kitchen uploads one in admin. */
export function mealPhoto(meal: Pick<ResolvedMenu, 'imageUrl' | 'slot' | 'weekday'>): string {
  if (meal.imageUrl) return meal.imageUrl;
  const day = meal.weekday >= 1 && meal.weekday <= 6 ? meal.weekday : 1;
  return `/photos/${meal.slot === 'LUNCH' ? 'lunch' : 'dinner'}-${day}.jpg`;
}

function MealPhotoCard({ meal, today }: { meal: ResolvedMenu; today: string }) {
  const n = nutrition(meal);
  const [main, ...rest] = meal.items;
  const remote = Boolean(meal.imageUrl);
  return (
    <li className="group flex flex-col overflow-hidden rounded-lg border border-night-line bg-night-2 transition hover:border-sun/40">
      <div className="relative aspect-[4/3] overflow-hidden bg-night-3">
        <Image
          src={mealPhoto(meal)}
          alt={main ? main.name : ''}
          fill
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          unoptimized={remote}
          className="object-cover transition duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <span className="rounded bg-night/85 px-2.5 py-1 font-display text-xs font-bold uppercase tracking-[0.15em] text-white">
            {dayLabel(meal.date)}
          </span>
          {meal.date === today ? (
            <span className="rounded bg-sun px-2.5 py-1 font-display text-xs font-extrabold uppercase tracking-[0.15em] text-night">
              Today
            </span>
          ) : meal.source === 'OVERRIDE' ? (
            <span className="rounded bg-sun px-2.5 py-1 font-display text-xs font-extrabold uppercase tracking-[0.15em] text-night">
              {meal.note ?? 'Special'}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <span className="font-display text-xs font-bold uppercase tracking-[0.2em] text-sun">
          {meal.slot === 'LUNCH' ? 'Lunch' : 'Dinner'}
        </span>
        {!meal.isServiceDay ? (
          <p className="text-smoke">
            {meal.holiday ? `Holiday · ${meal.holiday.reason}` : 'Kitchen closed'}
          </p>
        ) : !main ? (
          <p className="text-smoke">Menu coming soon</p>
        ) : (
          <>
            <h3 className="font-display text-2xl font-extrabold uppercase leading-tight">
              {main.name}
            </h3>
            {rest.length > 0 && <p className="text-smoke">{rest.map((i) => i.name).join(' · ')}</p>}
          </>
        )}
        {meal.isServiceDay && (n.protein || n.kcal) && (
          <dl className="mt-auto grid grid-cols-2 border-t border-night-line pt-4">
            {n.protein && (
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50">
                  Protein
                </dt>
                <dd className="font-display text-xl font-extrabold text-sun">{n.protein}</dd>
              </div>
            )}
            {n.kcal && (
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50">
                  Energy
                </dt>
                <dd className="font-display text-xl font-extrabold text-sun">{n.kcal}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </li>
  );
}

/** This week's meals as photo cards, with a Lunch / Dinner switch. */
export function MenuShowcase({
  days,
  today,
  limit,
}: {
  days: ResolvedMenu[];
  today: string;
  /** Show only the next N days (from today) instead of the whole week. */
  limit?: number;
}) {
  const [slot, setSlot] = useState<Slot>('LUNCH');
  let shown = days.filter((d) => d.slot === slot && (d.isServiceDay || d.holiday));
  if (limit) {
    const upcoming = shown.filter((d) => d.date >= today);
    shown = (upcoming.length >= limit ? upcoming : shown).slice(0, limit);
  }

  return (
    <div className="flex flex-col gap-8">
      <div role="tablist" aria-label="Meal" className="flex flex-wrap justify-center gap-3">
        {(['LUNCH', 'DINNER'] as const).map((s) => {
          const active = s === slot;
          return (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSlot(s)}
              className={cx(
                'flex min-h-12 items-center gap-2 rounded-md px-7 font-display text-base font-extrabold uppercase tracking-[0.15em] transition',
                active
                  ? 'bg-sun text-night'
                  : 'border border-white/20 text-white/80 hover:border-sun hover:text-sun',
              )}
            >
              <span
                aria-hidden
                className={cx('size-2 rounded-full', active ? 'bg-night' : 'bg-sun')}
              />
              {s === 'LUNCH' ? 'Lunch' : 'Dinner'}
            </button>
          );
        })}
      </div>
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((meal) => (
          <MealPhotoCard key={`${meal.date}-${meal.slot}`} meal={meal} today={today} />
        ))}
      </ul>
    </div>
  );
}
