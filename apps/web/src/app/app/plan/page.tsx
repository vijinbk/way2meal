'use client';

import type { SubscriptionView } from '@way2meal/shared';
import { Badge, ButtonLink, Card, ErrorState, Loading, Muted, PageTitle } from '@/components/ui';
import { t } from '@/i18n';
import { dayLabel } from '@/lib/format';
import { useSubscriptions } from '@/lib/queries';

function PlanCard({ sub }: { sub: SubscriptionView }) {
  const pending = sub.status === 'PENDING_PAYMENT';
  const checking = sub.openPayment?.status === 'SUBMITTED';
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{sub.plan.name}</h2>
        {pending ? (
          <Badge tone="amber">
            {checking ? t('myplan.checking') : t('myplan.awaitingPayment')}
          </Badge>
        ) : (
          <Badge tone="leaf">{t('myplan.active')}</Badge>
        )}
      </div>
      {pending ? (
        sub.openPayment?.status === 'REJECTED' &&
        sub.openPayment.rejectionReason && (
          <p className="text-sm text-tomato">
            {t('pay.rejected', { reason: sub.openPayment.rejectionReason })}
          </p>
        )
      ) : (
        <div className="flex flex-col gap-1">
          <p className="font-display text-3xl font-extrabold">
            {t('myplan.remaining', { count: sub.mealsRemaining })}
          </p>
          <Muted>{t('myplan.skips', { used: sub.skipsUsed, max: sub.maxSkips })}</Muted>
          {sub.endDate && <Muted>{t('myplan.ends', { date: dayLabel(sub.endDate) })}</Muted>}
        </div>
      )}
      <ButtonLink
        href={pending ? `/app/pay/${sub.openPayment?.id ?? ''}` : `/app/plan/${sub.id}`}
        variant={pending && !checking ? 'primary' : 'secondary'}
        className="w-fit"
      >
        {pending && !checking ? t('myplan.payNow') : t('myplan.calendar')}
      </ButtonLink>
    </Card>
  );
}

export default function MyPlansPage() {
  const subs = useSubscriptions();
  const live = (subs.data ?? []).filter(
    (s) => s.status === 'ACTIVE' || s.status === 'PENDING_PAYMENT' || s.status === 'PAUSED',
  );

  return (
    <div className="flex flex-col gap-5">
      <PageTitle>{t('tabs.plan')}</PageTitle>
      {subs.isPending ? (
        <Loading />
      ) : subs.error ? (
        <ErrorState error={subs.error} onRetry={() => void subs.refetch()} />
      ) : live.length === 0 ? (
        <Card className="items-start">
          <Muted>{t('myplan.empty')}</Muted>
          <ButtonLink href="/app/plans">{t('myplan.browse')}</ButtonLink>
        </Card>
      ) : (
        <>
          {live.map((s) => (
            <PlanCard key={s.id} sub={s} />
          ))}
          <ButtonLink href="/app/plans" variant="secondary" className="w-fit">
            {t('myplan.buyAnother')}
          </ButtonLink>
        </>
      )}
    </div>
  );
}
