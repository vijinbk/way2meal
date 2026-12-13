'use client';

import { SLOTS, formatPaise } from '@way2meal/shared';
import {
  ButtonLink,
  Card,
  ErrorState,
  Loading,
  Muted,
  PageTitle,
  SectionTitle,
} from '@/components/ui';
import { t } from '@/i18n';
import { usePlans } from '@/lib/queries';

/** Weekly and monthly plans per slot. Single meals are booked from /app/book. */
export default function ChoosePlanPage() {
  const plans = usePlans();
  if (plans.isPending) return <Loading />;
  if (plans.error) return <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />;
  const subscribable = plans.data.filter((p) => p.kind === 'WEEKLY' || p.kind === 'MONTHLY');

  return (
    <div className="flex flex-col gap-6">
      <PageTitle>{t('plans.title')}</PageTitle>
      {subscribable.length === 0 && <Muted>{t('plans.none')}</Muted>}
      {SLOTS.map((slot) => {
        const forSlot = subscribable.filter((p) => p.slot === slot);
        if (forSlot.length === 0) return null;
        return (
          <section key={slot} className="flex flex-col gap-3">
            <SectionTitle>{t(`slot.${slot}`)}</SectionTitle>
            {forSlot.map((plan) => (
              <Card key={plan.id}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold">{plan.name}</h3>
                  <span className="font-display text-2xl font-extrabold">
                    {formatPaise(plan.pricePaise)}
                  </span>
                </div>
                <Muted>{t('plans.meals', { count: plan.mealCount })}</Muted>
                {plan.maxSkips > 0 && <Muted>{t('plans.skips', { count: plan.maxSkips })}</Muted>}
                <ButtonLink href={`/app/checkout?plan=${plan.id}`} className="w-fit">
                  {t('plans.choose')}
                </ButtonLink>
              </Card>
            ))}
          </section>
        );
      })}
      <Card className="items-start">
        <Muted>{t('book.title')}</Muted>
        <ButtonLink href="/app/book" variant="secondary">
          {t('book.cta')}
        </ButtonLink>
      </Card>
    </div>
  );
}
