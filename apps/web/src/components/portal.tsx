'use client';

import type { DeliveryView, ResolvedMenu } from '@way2meal/shared';
import type { ReactNode } from 'react';
import { MealItems, NutritionPills } from '@/components/site/meal';
import { Badge, Card, type Tone } from '@/components/ui';
import { t } from '@/i18n';

export const STATUS_TONE: Record<DeliveryView['status'], Tone> = {
  SCHEDULED: 'brand',
  SKIPPED: 'neutral',
  PREPARING: 'amber',
  OUT_FOR_DELIVERY: 'amber',
  DELIVERED: 'leaf',
  MISSED: 'red',
  CANCELLED: 'neutral',
};

/** One slot's meal: items, nutrition, special/holiday flags. `footer` adds per-page actions. */
export function MealCard({
  meal,
  title,
  footer,
  withDescriptions = false,
}: {
  meal: ResolvedMenu;
  title?: string;
  footer?: ReactNode;
  withDescriptions?: boolean;
}) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title ?? t(`slot.${meal.slot}`)}</h2>
        {meal.source === 'OVERRIDE' && <Badge tone="amber">{meal.note ?? t('menu.special')}</Badge>}
      </div>
      {meal.isServiceDay && meal.imageUrl && (
        // Uploaded by the kitchen; served from storage.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={meal.imageUrl} alt="" className="aspect-[16/9] w-full rounded-xl object-cover" />
      )}
      <MealItems meal={meal} withDescriptions={withDescriptions} />
      {meal.isServiceDay && withDescriptions && meal.description && (
        <p className="text-sm text-ink-soft">{meal.description}</p>
      )}
      {meal.isServiceDay && <NutritionPills meal={meal} />}
      {footer}
    </Card>
  );
}

/** − qty + control for one extra. */
export function Stepper({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const btn = (text: string, next: number, disabled: boolean, aria: string) => (
    <button
      type="button"
      aria-label={aria}
      disabled={disabled}
      onClick={() => onChange(next)}
      className="grid size-10 place-items-center rounded-full border-2 border-ink bg-white text-lg font-bold disabled:opacity-30"
    >
      {text}
    </button>
  );
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      {btn('−', value - 1, value === 0, `Fewer ${label}`)}
      <span className="min-w-5 text-center text-base font-semibold" aria-live="polite">
        {value}
      </span>
      {btn('+', value + 1, value >= 5, `More ${label}`)}
    </div>
  );
}

/** A tappable row that looks like a link to another page. */
export function RowLink({ children }: { children: ReactNode }) {
  return (
    <span className="text-sm font-semibold text-ink underline underline-offset-4">{children}</span>
  );
}
