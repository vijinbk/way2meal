'use client';

import { useMutation } from '@tanstack/react-query';
import { type OrderView, formatPaise } from '@way2meal/shared';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  ErrorState,
  ErrorText,
  Loading,
  Muted,
  PageTitle,
} from '@/components/ui';
import { type MessageKey, t } from '@/i18n';
import { api } from '@/lib/api';
import { dayLabel } from '@/lib/format';
import { useInvalidateMeals, useOrders } from '@/lib/queries';

const TONE = {
  PENDING_PAYMENT: 'amber',
  CONFIRMED: 'leaf',
  CANCELLED: 'neutral',
  COMPLETED: 'leaf',
} as const;

function OrderCard({ order }: { order: OrderView }) {
  const invalidate = useInvalidateMeals();
  const cancel = useMutation({
    mutationFn: () => api(`/orders/${order.id}/cancel`, { method: 'POST' }),
    onSuccess: invalidate,
  });
  const payment = order.openPayment;
  const canPay = payment && (payment.status === 'PENDING' || payment.status === 'REJECTED');
  const activeExtras = order.addOns.filter((l) => l.status === 'ACTIVE');

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">
          {order.plan?.name ?? t(`orders.kind.${order.kind}` as MessageKey)}
        </h2>
        <Badge tone={payment?.status === 'SUBMITTED' ? 'amber' : TONE[order.status]}>
          {payment?.status === 'SUBMITTED'
            ? t('orders.checking')
            : t(`orders.status.${order.status}` as MessageKey)}
        </Badge>
      </div>
      <Muted>
        {t(`slot.${order.slot}`)} · {dayLabel(order.date)} · {formatPaise(order.totalPaise)}
      </Muted>
      {activeExtras.length > 0 && (
        <Muted>{activeExtras.map((l) => `${l.name} × ${l.qty}`).join(', ')}</Muted>
      )}
      {(canPay || order.cancellable) && (
        <div className="flex flex-wrap gap-2">
          {canPay && <ButtonLink href={`/app/pay/${payment.id}`}>{t('orders.pay')}</ButtonLink>}
          {order.cancellable && (
            <Button variant="secondary" loading={cancel.isPending} onClick={() => cancel.mutate()}>
              {t('orders.cancel')}
            </Button>
          )}
        </div>
      )}
      <ErrorText error={cancel.error} />
    </Card>
  );
}

export default function OrdersPage() {
  const orders = useOrders();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle>{t('tabs.orders')}</PageTitle>
        <ButtonLink href="/app/book">{t('book.cta')}</ButtonLink>
      </div>
      {orders.isPending ? (
        <Loading />
      ) : orders.error ? (
        <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
      ) : orders.data.length === 0 ? (
        <Card>
          <Muted>{t('orders.empty')}</Muted>
        </Card>
      ) : (
        orders.data.map((o) => <OrderCard key={o.id} order={o} />)
      )}
    </div>
  );
}
