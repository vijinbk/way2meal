'use client';

import { useMutation } from '@tanstack/react-query';
import { type DeliveryView, type SubscriptionDetail, formatPaise } from '@way2meal/shared';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { STATUS_TONE } from '@/components/portal';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Chip,
  ChipRow,
  ErrorState,
  ErrorText,
  Loading,
  Muted,
  OptionRow,
  SectionTitle,
  cx,
} from '@/components/ui';
import { type MessageKey, t } from '@/i18n';
import { api } from '@/lib/api';
import { dayLabel } from '@/lib/format';
import {
  useAddOnOptions,
  useAddresses,
  useFlavours,
  useInvalidateMeals,
  useSubscription,
} from '@/lib/queries';

function Stats({ sub }: { sub: SubscriptionDetail }) {
  return (
    <div className="flex flex-col gap-2 rounded-3xl border-2 border-ink bg-sun p-5 shadow-sticker">
      <h1 className="text-xl font-bold">{sub.plan.name}</h1>
      <p className="font-display text-4xl font-extrabold">
        {t('myplan.remaining', { count: sub.mealsRemaining })}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>{t('myplan.skips', { used: sub.skipsUsed, max: sub.maxSkips })}</span>
        {sub.endDate && <span>{t('myplan.ends', { date: dayLabel(sub.endDate) })}</span>}
        <span>{t('myplan.validUntil', { date: dayLabel(sub.validUntil) })}</span>
      </div>
    </div>
  );
}

/** Extras on one scheduled day: remove existing ones, add more, then pay the kitchen. */
function Extras({ d, onDone }: { d: DeliveryView; onDone: () => Promise<unknown> }) {
  const options = useAddOnOptions();
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: (addOnId: string) =>
      api<{ paymentId: string }>(`/deliveries/${d.id}/addons`, {
        method: 'POST',
        body: { addOns: [{ addOnId, qty: 1 }] },
      }),
    onSuccess: async (res) => {
      setPaymentId(res.paymentId);
      await onDone();
    },
  });
  const remove = useMutation({
    mutationFn: (lineId: string) =>
      api(`/deliveries/${d.id}/addons/${lineId}`, { method: 'DELETE' }),
    onSuccess: onDone,
  });
  const available = (options.data ?? []).filter((a) => a.slots.includes(d.slot));
  if (available.length === 0 && d.addOns.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <SectionTitle>{t('extras.title')}</SectionTitle>
      {d.addOns.map((line) => (
        <div key={line.id} className="flex items-center justify-between gap-2">
          <span>
            {line.name} × {line.qty} · {formatPaise(line.qty * line.pricePaise)}
          </span>
          <Chip selected={false} onClick={() => remove.mutate(line.id)}>
            {t('extras.remove')}
          </Chip>
        </div>
      ))}
      <ChipRow label={t('extras.title')}>
        {available.map((a) => (
          <Chip
            key={a.id}
            selected={false}
            disabled={add.isPending}
            onClick={() => add.mutate(a.id)}
          >
            + {a.name} · {formatPaise(a.pricePaise)}
          </Chip>
        ))}
      </ChipRow>
      {paymentId && (
        <div className="flex flex-col gap-2 rounded-xl bg-sun-soft p-3">
          <Muted>{t('extras.added')}</Muted>
          <ButtonLink href={`/app/pay/${paymentId}`} className="w-fit">
            {t('extras.payNow')}
          </ButtonLink>
        </div>
      )}
      <ErrorText error={add.error ?? remove.error} />
    </div>
  );
}

/** Actions for one selected day: skip/undo, flavour and address, extras. */
function DayActions({
  sub,
  d,
  onDone,
}: {
  sub: SubscriptionDetail;
  d: DeliveryView;
  onDone: () => Promise<unknown>;
}) {
  const flavours = useFlavours();
  const addresses = useAddresses();
  const skip = useMutation({
    mutationFn: () => api(`/deliveries/${d.id}/skip`, { method: 'POST' }),
    onSuccess: onDone,
  });
  const unskip = useMutation({
    mutationFn: () => api(`/deliveries/${d.id}/unskip`, { method: 'POST' }),
    onSuccess: onDone,
  });
  const update = useMutation({
    mutationFn: (body: object) => api(`/deliveries/${d.id}`, { method: 'PATCH', body }),
    onSuccess: onDone,
  });

  if (!d.editable) return <Muted>{t('myplan.locked')}</Muted>;
  const skipsLeft = sub.maxSkips - sub.skipsUsed;

  return (
    <div className="flex flex-col gap-4 border-t border-line pt-4">
      {d.status === 'SCHEDULED' &&
        (skipsLeft > 0 ? (
          <Button
            variant="secondary"
            className="w-fit"
            loading={skip.isPending}
            onClick={() => skip.mutate()}
          >
            {t('myplan.skip')}
          </Button>
        ) : (
          // The disabled state explains itself instead of failing on tap.
          <Muted>
            {sub.maxSkips === 0
              ? t('myplan.noSkips')
              : t('myplan.skipsUsedUp', { max: sub.maxSkips })}
          </Muted>
        ))}
      {d.status === 'SKIPPED' && (
        <Button
          variant="secondary"
          className="w-fit"
          loading={unskip.isPending}
          onClick={() => unskip.mutate()}
        >
          {t('myplan.unskip')}
        </Button>
      )}

      {d.status === 'SCHEDULED' && d.slot === 'DINNER' && (
        <div className="flex flex-col gap-2">
          <SectionTitle>{t('myplan.flavourFor')}</SectionTitle>
          <ChipRow label={t('myplan.flavourFor')}>
            <Chip
              selected={d.flavourId === null}
              onClick={() => update.mutate({ flavourId: null })}
            >
              {t('checkout.kitchensChoice')}
            </Chip>
            {flavours.data?.map((f) => (
              <Chip
                key={f.id}
                selected={d.flavourId === f.id}
                onClick={() => update.mutate({ flavourId: f.id })}
              >
                {f.name}
              </Chip>
            ))}
          </ChipRow>
        </div>
      )}
      {d.status === 'SCHEDULED' && (addresses.data?.length ?? 0) > 1 && (
        <div className="flex flex-col gap-2" role="radiogroup" aria-label={t('myplan.addressFor')}>
          <SectionTitle>{t('myplan.addressFor')}</SectionTitle>
          {addresses.data?.map((a) => (
            <OptionRow
              key={a.id}
              title={a.label}
              subtitle={a.line1}
              selected={d.addressId === a.id}
              onSelect={() => update.mutate({ addressId: a.id })}
            />
          ))}
        </div>
      )}
      {d.status === 'SCHEDULED' && <Extras d={d} onDone={onDone} />}
      <ErrorText error={skip.error ?? unskip.error ?? update.error} />
    </div>
  );
}

/** Pick a from/to among upcoming changeable meals and skip them in one go. */
function SkipRange({ sub, onDone }: { sub: SubscriptionDetail; onDone: () => Promise<unknown> }) {
  const options = sub.deliveries
    .filter((d) => d.status === 'SCHEDULED' && d.editable)
    .map((d) => d.date);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: () =>
      api(`/subscriptions/${sub.id}/skip-range`, { method: 'POST', body: { from, to } }),
    onSuccess: async () => {
      setFrom(null);
      setTo(null);
      await onDone();
    },
  });
  if (options.length < 2 || sub.skipsUsed >= sub.maxSkips) return null;
  const count = from && to ? options.filter((d) => d >= from && d <= to).length : 0;

  return (
    <Card>
      <SectionTitle>{t('myplan.skipRange')}</SectionTitle>
      <Muted>{t('myplan.from')}</Muted>
      <ChipRow label={t('myplan.from')}>
        {options.map((d) => (
          <Chip key={d} selected={d === from} onClick={() => setFrom(d)}>
            {dayLabel(d)}
          </Chip>
        ))}
      </ChipRow>
      <Muted>{t('myplan.to')}</Muted>
      <ChipRow label={t('myplan.to')}>
        {options.map((d) => (
          <Chip key={d} selected={d === to} disabled={!from || d < from} onClick={() => setTo(d)}>
            {dayLabel(d)}
          </Chip>
        ))}
      </ChipRow>
      <ErrorText error={run.error} />
      <Button
        className="w-fit"
        disabled={count === 0}
        loading={run.isPending}
        onClick={() => run.mutate()}
      >
        {t('myplan.skipRangeConfirm', { count })}
      </Button>
    </Card>
  );
}

export default function SubscriptionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sub = useSubscription(id);
  const invalidate = useInvalidateMeals();
  const [selected, setSelected] = useState<string | null>(null);

  const pendingPaymentId =
    sub.data?.status === 'PENDING_PAYMENT' ? (sub.data.openPayment?.id ?? null) : null;
  useEffect(() => {
    if (pendingPaymentId) router.replace(`/app/pay/${pendingPaymentId}`);
  }, [pendingPaymentId, router]);

  if (sub.isPending || pendingPaymentId) return <Loading />;
  if (sub.error) return <ErrorState error={sub.error} onRetry={() => void sub.refetch()} />;

  return (
    <div className="flex flex-col gap-5">
      <Stats sub={sub.data} />
      <SectionTitle>{t('myplan.calendar')}</SectionTitle>
      <ul className="flex flex-col gap-3">
        {sub.data.deliveries.map((d) => {
          const open = selected === d.id;
          return (
            <li
              key={d.id}
              className={cx('rounded-2xl border bg-paper', open ? 'border-ink' : 'border-line')}
            >
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setSelected(open ? null : d.id)}
                className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left"
              >
                <span className="font-semibold">{dayLabel(d.date)}</span>
                <span className="flex flex-wrap justify-end gap-1.5">
                  {d.isCarryForward && <Badge tone="amber">{t('myplan.carried')}</Badge>}
                  {d.addOns.length > 0 && <Badge tone="brand">+{d.addOns.length}</Badge>}
                  <Badge tone={STATUS_TONE[d.status]}>
                    {t(`status.${d.status}` as MessageKey)}
                  </Badge>
                </span>
              </button>
              {open && (
                <div className="px-4 pb-4">
                  <DayActions sub={sub.data} d={d} onDone={invalidate} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <SkipRange sub={sub.data} onDone={invalidate} />
    </div>
  );
}
