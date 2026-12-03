'use client';

import { useQuery } from '@tanstack/react-query';
import { type DashboardView, SLOTS, addDays } from '@way2meal/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorText, Input, Loading, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { todayIst } from '@/lib/dates';
import { useMe } from '@/lib/me';
import { SLOT_LABEL } from '@/lib/types';

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone?: 'amber' | 'red';
}) {
  return (
    <div className="flex flex-col">
      <span
        className={`text-2xl font-semibold ${tone === 'amber' ? 'text-amber-700' : tone === 'red' ? 'text-red-700' : ''}`}
      >
        {value}
      </span>
      <span className="text-xs text-zinc-500">{label}</span>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const me = useMe();
  const [date, setDate] = useState(todayIst);
  const isAdmin = me.data?.role === 'ADMIN';
  const view = useQuery({
    queryKey: ['/admin/dashboard', date],
    queryFn: () => api<DashboardView>(`/admin/dashboard?date=${date}`),
    enabled: isAdmin,
    refetchInterval: 60_000,
  });

  // Kitchen and delivery staff land on their own page.
  useEffect(() => {
    if (me.data?.role === 'KITCHEN') router.replace('/prep-sheet');
    if (me.data?.role === 'DELIVERY') router.replace('/deliveries');
  }, [me.data?.role, router]);

  if (!isAdmin) return <Loading />;

  return (
    <>
      <PageHeader
        title="Dashboard"
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setDate(addDays(date, -1))}>
              ←
            </Button>
            <Input
              type="date"
              className="w-40"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
            <Button size="sm" variant="secondary" onClick={() => setDate(addDays(date, 1))}>
              →
            </Button>
          </div>
        }
      />
      {view.isPending ? (
        <Loading />
      ) : view.error ? (
        <ErrorText error={view.error} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            {SLOTS.map((slot) => {
              const c = view.data.slots[slot];
              const total = c.subscribed + c.booked;
              return (
                <Card
                  key={slot}
                  title={SLOT_LABEL[slot]}
                  actions={
                    <Link
                      className="text-sm text-emerald-700 underline"
                      href={`/prep-sheet?slot=${slot}&date=${date}`}
                    >
                      Prep sheet
                    </Link>
                  }
                >
                  <div className="grid grid-cols-3 gap-4">
                    <Stat label={c.capacity ? `meals (of ${c.capacity})` : 'meals'} value={total} />
                    <Stat label="from plans" value={c.subscribed} />
                    <Stat label="bookings" value={c.booked} />
                    <Stat label="skipped" value={c.skipped} />
                    <Stat label="extras" value={c.addOns} />
                    <Stat
                      label="unpaid bookings"
                      value={c.unpaidBookings}
                      tone={c.unpaidBookings ? 'amber' : undefined}
                    />
                  </div>
                </Card>
              );
            })}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Money">
              <div className="grid grid-cols-2 gap-4">
                <Link href="/payments">
                  <Stat
                    label="payments to review"
                    value={view.data.paymentsToReview}
                    tone={view.data.paymentsToReview ? 'amber' : undefined}
                  />
                </Link>
                <Link href="/payments?filter=REFUND_DUE">
                  <Stat
                    label="refunds due"
                    value={view.data.refundsDue}
                    tone={view.data.refundsDue ? 'red' : undefined}
                  />
                </Link>
              </div>
            </Card>
            <Card title="Plans ending within 7 days">
              {view.data.expiringThisWeek.length === 0 ? (
                <p className="text-sm text-zinc-500">None.</p>
              ) : (
                <ul className="divide-y divide-zinc-100 text-sm">
                  {view.data.expiringThisWeek.map((e) => (
                    <li key={e.subscriptionId} className="flex justify-between gap-2 py-2">
                      <span>
                        {e.customer} <span className="text-zinc-500">{e.phone}</span>
                        <br />
                        <span className="text-zinc-500">{e.plan}</span>
                      </span>
                      <Badge tone={e.mealsRemaining <= 2 ? 'amber' : 'neutral'}>
                        {e.mealsRemaining} left · ends {e.endDate}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
