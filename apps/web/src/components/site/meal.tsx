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
