import type { ResolvedMenu } from '@way2meal/shared';
import { Badge, cx } from '@/components/ui';
import { nutrition } from '@/lib/format';

/** Protein and kcal facts as two leaf-green pills. */
export function NutritionPills({ meal }: { meal: ResolvedMenu }) {
  const n = nutrition(meal);
  if (!n.protein && !n.kcal) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {n.protein && <Badge tone="leaf">{n.protein} protein</Badge>}
      {n.kcal && <Badge tone="leaf">{n.kcal}</Badge>}
    </div>
  );
}

/** The items of one meal, or why there's nothing (closed, holiday, not set). */
export function MealItems({
  meal,
  withDescriptions = false,
  className,
}: {
  meal: ResolvedMenu;
  withDescriptions?: boolean;
  className?: string;
}) {
  if (!meal.isServiceDay) {
    return (
      <p className="text-sm text-ink-soft">
        {meal.holiday ? `Holiday · ${meal.holiday.reason}` : 'Kitchen closed'}
      </p>
    );
  }
  if (meal.items.length === 0) return <p className="text-sm text-ink-soft">Menu coming soon</p>;
  return (
    <ul className={cx('flex flex-col gap-1', className)}>
      {meal.items.map((item) => (
        <li key={item.id} className="flex gap-2">
          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-sun-deep" />
          <span>
            <span className="font-medium">{item.name}</span>
            {withDescriptions && item.description && (
              <span className="block text-sm text-ink-soft">{item.description}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A sticker-style card for one meal (used for "today" on the home page). */
export function MealSticker({ meal, label }: { meal: ResolvedMenu; label: string }) {
  return (
    <article className="flex flex-col gap-3 rounded-3xl border-2 border-ink bg-paper p-5 shadow-sticker">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xl font-bold">{label}</h3>
        {meal.source === 'OVERRIDE' && <Badge tone="amber">{meal.note ?? 'Special'}</Badge>}
      </div>
      {meal.imageUrl && (
        // Menu photos are uploaded by the kitchen in the admin panel and served from storage.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={meal.imageUrl}
          alt=""
          className="aspect-[16/9] w-full rounded-2xl border border-line object-cover"
        />
      )}
      <MealItems meal={meal} />
      <NutritionPills meal={meal} />
    </article>
  );
}
