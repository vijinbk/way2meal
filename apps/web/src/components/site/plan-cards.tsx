import { SLOTS, type Slot, formatPaise } from '@way2meal/shared';
import { Badge, ButtonLink, cx } from '@/components/ui';
import type { AddOnOption, PlanOption } from '@/lib/types';

const ORDER = { TRIAL: 0, DAILY: 1, WEEKLY: 2, MONTHLY: 3 } as const;

function blurb(p: PlanOption): string {
  switch (p.kind) {
    case 'TRIAL':
      return 'Try one meal on a day you choose. Once per customer.';
    case 'DAILY':
      return 'Book a single meal for any open day.';
    case 'WEEKLY':
      return `${p.mealCount} meals, Monday to Saturday.`;
    case 'MONTHLY':
      return `${p.mealCount} meals. Our best value for steady results.`;
  }
}

/** Where the "choose" button goes: plans go to checkout, single meals to booking. */
function orderHref(p: PlanOption): string {
  return p.kind === 'WEEKLY' || p.kind === 'MONTHLY'
    ? `/app/checkout?plan=${p.id}`
    : `/app/book?slot=${p.slot}&plan=${p.id}`;
}

function PlanCard({ plan, featured }: { plan: PlanOption; featured: boolean }) {
  // Whole rupees: "₹160 / meal", not "₹159.96 / meal".
  const perMeal =
    plan.mealCount > 1 ? Math.round(plan.pricePaise / plan.mealCount / 100) * 100 : null;
  return (
    <li
      className={cx(
        'relative flex flex-col gap-4 rounded-3xl border-2 border-ink p-5',
        featured ? 'bg-sun shadow-sticker' : 'bg-paper',
      )}
    >
      {featured && (
        <span className="absolute -top-3 right-5 rounded-full border-2 border-ink bg-ink px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-sun">
          Best value
        </span>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-bold">{plan.name}</h3>
        <p className={cx('text-sm', featured ? 'text-ink' : 'text-ink-soft')}>{blurb(plan)}</p>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="font-display text-4xl font-extrabold">{formatPaise(plan.pricePaise)}</span>
        {perMeal && (
          <span className={cx('text-sm', featured ? 'text-ink' : 'text-ink-soft')}>
            {formatPaise(perMeal)} / meal
          </span>
        )}
      </div>
      <ul className="flex flex-col gap-1.5 text-sm">
        <li>✓ 35 g+ protein in every meal</li>
        {plan.maxSkips > 0 && <li>✓ Skip up to {plan.maxSkips} days, carried forward</li>}
        {plan.kind === 'TRIAL' && <li>✓ Same menu as our subscribers</li>}
      </ul>
      <ButtonLink
        href={orderHref(plan)}
        prefetch={false}
        variant={featured ? 'dark' : 'primary'}
        className="mt-auto"
      >
        {plan.kind === 'TRIAL'
          ? 'Book a trial'
          : plan.kind === 'DAILY'
            ? 'Book a meal'
            : 'Choose plan'}
      </ButtonLink>
    </li>
  );
}

/** Plans for each slot (lunch, dinner), cheapest commitment first. */
export function PlanCards({
  plans,
  slots = SLOTS,
}: {
  plans: PlanOption[];
  slots?: readonly Slot[];
}) {
  return (
    <div className="flex flex-col gap-12">
      {slots.map((slot) => {
        const forSlot = plans
          .filter((p) => p.slot === slot)
          .sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.pricePaise - b.pricePaise);
        if (forSlot.length === 0) return null;
        const best = forSlot.find((p) => p.kind === 'MONTHLY')?.id;
        return (
          <section key={slot} aria-labelledby={`plans-${slot}`} className="flex flex-col gap-5">
            <h3 id={`plans-${slot}`} className="flex items-center gap-3 text-2xl font-bold">
              {slot === 'LUNCH' ? 'Lunch plans' : 'Dinner plans'}
              <Badge tone="leaf">
                {slot === 'LUNCH' ? 'Delivered for lunch' : 'Delivered for dinner'}
              </Badge>
            </h3>
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {forSlot.map((p) => (
                <PlanCard key={p.id} plan={p} featured={p.id === best} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function ExtrasList({ addOns }: { addOns: AddOnOption[] }) {
  if (addOns.length === 0) return null;
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {addOns.map((a) => (
        <li
          key={a.id}
          className="flex items-start justify-between gap-4 rounded-2xl border border-line bg-paper p-4"
        >
          <div className="flex flex-col gap-1">
            <span className="font-semibold">{a.name}</span>
            {a.description && <span className="text-sm text-ink-soft">{a.description}</span>}
            <span className="text-xs text-ink-faint">
              {a.slots.length === 2
                ? 'Lunch or dinner'
                : a.slots[0] === 'LUNCH'
                  ? 'With lunch'
                  : 'With dinner'}
            </span>
          </div>
          <span className="font-display text-lg font-bold">{formatPaise(a.pricePaise)}</span>
        </li>
      ))}
    </ul>
  );
}
