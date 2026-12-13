import { SLOTS, type Slot, formatPaise } from '@way2meal/shared';
import { ButtonLink, cx } from '@/components/ui';
import type { AddOnOption, PlanOption } from '@/lib/types';

const ORDER = { TRIAL: 0, DAILY: 1, WEEKLY: 2, MONTHLY: 3 } as const;

/** Where the "choose" button goes: plans go to checkout, single meals to booking. */
function orderHref(p: PlanOption): string {
  return p.kind === 'WEEKLY' || p.kind === 'MONTHLY'
    ? `/app/checkout?plan=${p.id}`
    : `/app/book?slot=${p.slot}&plan=${p.id}`;
}

/** Whole rupees per meal: "₹160", not "₹159.96". */
const perMeal = (p: PlanOption) => Math.round(p.pricePaise / p.mealCount / 100) * 100;

function PlanCard({ plan, featured }: { plan: PlanOption; featured: boolean }) {
  return (
    <li
      className={cx(
        'relative flex flex-col gap-5 overflow-hidden rounded-lg border bg-night-2 p-7',
        featured ? 'border-sun' : 'border-night-line',
      )}
    >
      {featured && (
        <span className="-mx-7 -mt-7 mb-1 bg-sun py-1.5 text-center font-display text-xs font-extrabold uppercase tracking-[0.2em] text-night">
          Most popular · best value
        </span>
      )}
      <span className="font-display text-sm font-bold uppercase tracking-[0.2em] text-sun">
        {plan.kind === 'DAILY' ? 'Single meal' : plan.name}
      </span>
      <div>
        <p className="font-display text-6xl font-black leading-none">
          {formatPaise(plan.mealCount > 1 ? perMeal(plan) : plan.pricePaise)}
        </p>
        <p className="mt-1 text-sm text-smoke">per meal</p>
      </div>
      <dl className="flex flex-col gap-2 border-y border-night-line py-4 text-sm">
        <div className="flex justify-between">
          <dt className="text-smoke">Meals</dt>
          <dd className="font-semibold">{plan.mealCount}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-smoke">Total</dt>
          <dd className="font-semibold">{formatPaise(plan.pricePaise)}</dd>
        </div>
        {plan.maxSkips > 0 && (
          <div className="flex justify-between">
            <dt className="text-smoke">Skip & carry forward</dt>
            <dd className="font-semibold">Up to {plan.maxSkips} days</dd>
          </div>
        )}
      </dl>
      <ButtonLink
        href={orderHref(plan)}
        prefetch={false}
        variant={featured ? 'primary' : 'outline'}
        className="mt-auto"
      >
        {plan.kind === 'DAILY' ? 'Book a meal' : 'Choose plan'}
      </ButtonLink>
    </li>
  );
}

/** Yellow band offering the one-day trial for each slot. */
function TrialBanner({ trials }: { trials: PlanOption[] }) {
  if (trials.length === 0) return null;
  const price = Math.min(...trials.map((t) => t.pricePaise));
  return (
    <div className="flex flex-col items-start gap-5 rounded-lg bg-sun p-7 text-night md:flex-row md:items-center md:justify-between">
      <div>
        <p className="font-display text-3xl font-black uppercase leading-tight">
          Start with a 1-day trial · {formatPaise(price)}
        </p>
        <p className="font-medium">
          Try Way2meal for a day before you commit. One trial per customer.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {trials.map((t) => (
          <ButtonLink key={t.id} href={orderHref(t)} prefetch={false} variant="dark">
            Try {t.slot === 'LUNCH' ? 'lunch' : 'dinner'}
          </ButtonLink>
        ))}
      </div>
    </div>
  );
}

/** Trial banner, then the plans for each slot (lunch, dinner). */
export function PlanCards({
  plans,
  slots = SLOTS,
}: {
  plans: PlanOption[];
  slots?: readonly Slot[];
}) {
  const trials = plans.filter((p) => p.kind === 'TRIAL');
  return (
    <div className="flex flex-col gap-14">
      <TrialBanner trials={trials} />
      {slots.map((slot) => {
        const forSlot = plans
          .filter((p) => p.slot === slot && p.kind !== 'TRIAL')
          .sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.pricePaise - b.pricePaise);
        if (forSlot.length === 0) return null;
        const best = forSlot.find((p) => p.kind === 'MONTHLY')?.id;
        return (
          <section key={slot} aria-labelledby={`plans-${slot}`} className="flex flex-col gap-6">
            <h3
              id={`plans-${slot}`}
              className="font-display text-3xl font-black uppercase tracking-wide"
            >
              {slot === 'LUNCH' ? 'Lunch' : 'Dinner'} <span className="text-sun">plans</span>
            </h3>
            <ul
              className={cx(
                'grid items-stretch gap-5 md:grid-cols-2',
                forSlot.length >= 3 ? 'lg:grid-cols-3' : 'max-w-4xl',
              )}
            >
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
          className="flex items-start justify-between gap-4 rounded-lg border border-night-line bg-night-2 p-5"
        >
          <div className="flex flex-col gap-1">
            <span className="font-display text-xl font-extrabold uppercase">{a.name}</span>
            {a.description && <span className="text-sm text-smoke">{a.description}</span>}
            <span className="text-xs uppercase tracking-[0.15em] text-white/50">
              {a.slots.length === 2
                ? 'Lunch or dinner'
                : a.slots[0] === 'LUNCH'
                  ? 'With lunch'
                  : 'With dinner'}
            </span>
          </div>
          <span className="font-display text-2xl font-black text-sun">
            {formatPaise(a.pricePaise)}
          </span>
        </li>
      ))}
    </ul>
  );
}
