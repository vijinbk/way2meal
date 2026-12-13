'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { NotificationView } from '@way2meal/shared';
import { useRouter } from 'next/navigation';
import { Button, Card, ErrorState, Loading, Muted, PageTitle, cx } from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { useNotifications } from '@/lib/queries';

const when = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

/** Where opening a notification goes, based on what it is about. */
function target(n: NotificationView): string | null {
  const data = (n.data ?? {}) as { subscriptionId?: string; orderId?: string; paymentId?: string };
  if (data.paymentId) return `/app/pay/${data.paymentId}`;
  if (data.subscriptionId) return `/app/plan/${data.subscriptionId}`;
  if (data.orderId) return '/app/orders';
  return null;
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const inbox = useNotifications();
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const read = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const readAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST' }),
    onSuccess: refresh,
  });

  if (inbox.isPending) return <Loading />;
  if (inbox.error) return <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle>{t('inbox.title')}</PageTitle>
        {inbox.data.unread > 0 && (
          <Button variant="secondary" loading={readAll.isPending} onClick={() => readAll.mutate()}>
            {t('inbox.markAll')}
          </Button>
        )}
      </div>
      {inbox.data.items.length === 0 && (
        <Card>
          <Muted>{t('inbox.empty')}</Muted>
        </Card>
      )}
      <ul className="flex flex-col gap-3">
        {inbox.data.items.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => {
                if (!n.readAt) read.mutate(n.id);
                const href = target(n);
                if (href) router.push(href);
              }}
              className={cx(
                'flex w-full flex-col gap-1 rounded-2xl border bg-paper p-4 text-left transition hover:border-ink',
                n.readAt ? 'border-line' : 'border-ink',
              )}
            >
              <span className="flex items-center gap-2">
                {!n.readAt && (
                  <span
                    aria-label="Unread"
                    className="size-2.5 shrink-0 rounded-full bg-sun-deep"
                  />
                )}
                <span className={cx('flex-1', n.readAt ? 'font-medium' : 'font-bold')}>
                  {n.title}
                </span>
              </span>
              <span className="text-sm">{n.body}</span>
              <span className="text-xs text-ink-faint">{when.format(new Date(n.createdAt))}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
