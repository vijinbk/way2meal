'use client';

import { useMutation } from '@tanstack/react-query';
import { type DeliveryView, cutoffInstant, formatDuration, istDateOf } from '@way2meal/shared';
import Link from 'next/link';
import { MealCard } from '@/components/portal';
import {
  Badge,
  Button,
  ButtonLink,
  ErrorState,
  ErrorText,
  Loading,
  PageTitle,
} from '@/components/ui';
import { type MessageKey, t } from '@/i18n';
import { api } from '@/lib/api';
import { longDayLabel } from '@/lib/format';
import { useConfig, useInvalidateMeals, useMenu, useMyDeliveries, useProfile } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

/** Today's status for the customer's own meal in a slot, with a quick skip/undo. */
function MyMeal({ delivery, slot }: { delivery: DeliveryView | undefined; slot: string }) {
  const invalidate = useInvalidateMeals();
  const skip = useMutation({
    mutationFn: (id: string) => api(`/deliveries/${id}/skip`, { method: 'POST' }),
    onSuccess: invalidate,
  });
  const unskip = useMutation({
    mutationFn: (id: string) => api(`/deliveries/${id}/unskip`, { method: 'POST' }),
    onSuccess: invalidate,
  });

  if (!delivery) {
    return (
      <div className="flex flex-wrap gap-2">
        <ButtonLink href="/app/plans" variant="secondary">
          {t('home.noPlan')}
        </ButtonLink>
        <ButtonLink href={`/app/book?slot=${slot}`} variant="ghost">
          {t('book.cta')}
        </ButtonLink>
      </div>
    );
  }
  const canChange = delivery.editable && delivery.subscriptionId;
  return (
    <div className="flex flex-col gap-3">
      <Badge tone={delivery.status === 'SKIPPED' ? 'neutral' : 'leaf'}>
        {t('home.yourMeal', { status: t(`status.${delivery.status}` as MessageKey) })}
      </Badge>
      <div className="flex flex-wrap gap-2">
        {canChange && delivery.status === 'SCHEDULED' && (
          <Button
            variant="secondary"
            loading={skip.isPending}
            onClick={() => skip.mutate(delivery.id)}
          >
            {t('home.skipToday')}
          </Button>
        )}
        {canChange && delivery.status === 'SKIPPED' && (
          <Button
            variant="secondary"
            loading={unskip.isPending}
            onClick={() => unskip.mutate(delivery.id)}
          >
            {t('home.undoSkip')}
          </Button>
        )}
      </div>
      <ErrorText error={skip.error ?? unskip.error} />
    </div>
  );
}

export default function TodayPage() {
  const now = useNow();
  const today = istDateOf(now);
  const profile = useProfile();
  const config = useConfig();
  const menu = useMenu(today, today);
  const mine = useMyDeliveries(today, today);

  return (
    <div className="flex flex-col gap-5">
      <PageTitle sub={`${t('home.today')} · ${longDayLabel(today)}`}>
        {t('home.greeting', { name: profile.data?.name?.split(' ')[0] ?? '' })}
      </PageTitle>

      {menu.isPending || config.isPending ? (
        <Loading />
      ) : menu.error || config.error ? (
        <ErrorState
          error={menu.error ?? config.error}
          onRetry={() => void Promise.all([menu.refetch(), config.refetch()])}
        />
      ) : (
        menu.data.map((meal) => {
          const left =
            cutoffInstant(meal.date, meal.slot, config.data.cutoffs).getTime() - now.getTime();
          const delivery = mine.data?.find((d) => d.slot === meal.slot);
          return (
            <MealCard
              key={meal.slot}
              meal={meal}
              footer={
                meal.isServiceDay && (
                  <div className="flex flex-col gap-3 border-t border-line pt-3">
                    <Badge tone={left > 0 ? 'amber' : 'neutral'}>
                      {left > 0
                        ? t('home.cutoffIn', { time: formatDuration(left) })
                        : t('home.cutoffPassed')}
                    </Badge>
                    <MyMeal delivery={delivery} slot={meal.slot} />
                  </div>
                )
              }
            />
          );
        })
      )}

      <p className="text-center text-sm text-ink-soft">
        <Link href="/app/menu" className="font-semibold text-ink underline underline-offset-4">
          {t('menu.title')}
        </Link>
      </p>
    </div>
  );
}
