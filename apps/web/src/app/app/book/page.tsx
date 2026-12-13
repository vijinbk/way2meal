'use client';

import { useMutation } from '@tanstack/react-query';
import {
  type OrderView,
  SLOTS,
  type Slot,
  addDays,
  formatPaise,
  istDateOf,
} from '@way2meal/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { AddressPicker } from '@/components/address-form';
import { MealCard, Stepper } from '@/components/portal';
import {
  Button,
  Card,
  Chip,
  ChipRow,
  ErrorState,
  ErrorText,
  Loading,
  Muted,
  OptionRow,
  PageTitle,
  SectionTitle,
  TotalRow,
} from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { openDates } from '@/lib/calendar';
import { dayLabel } from '@/lib/format';
import {
  useAddOnOptions,
  useAddresses,
  useConfig,
  useFlavours,
  useInvalidateMeals,
  useMenu,
  useOrders,
  usePlans,
} from '@/lib/queries';
import { useNow } from '@/lib/use-now';

/** Trial or daily meal for one date, with extras. */
export default function BookPage() {
  const params = useSearchParams();
  const router = useRouter();
  const now = useNow(60_000);
  const today = istDateOf(now);
  const config = useConfig();
  const plans = usePlans();
  const addOns = useAddOnOptions();
  const addresses = useAddresses();
  const flavours = useFlavours();
  const orders = useOrders();
  const menu = useMenu(today, addDays(today, config.data?.bookingDaysAhead ?? 7));
  const invalidate = useInvalidateMeals();

  const [slot, setSlot] = useState<Slot>(params.get('slot') === 'DINNER' ? 'DINNER' : 'LUNCH');
  const [date, setDate] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(params.get('plan'));
  const [qty, setQty] = useState<Record<string, number>>({});
  const [addressId, setAddressId] = useState<string | null>(null);
  const [flavourId, setFlavourId] = useState<string | null>(null);

  const dates = useMemo(
    () => (config.data && menu.data ? openDates(now, slot, config.data, menu.data) : []),
    [config.data, menu.data, now, slot],
  );

  // A trial is offered until the customer has an active or past (non-cancelled) one for that plan.
  const usedPlans = new Set(
    (orders.data ?? []).filter((o) => o.status !== 'CANCELLED' && o.plan).map((o) => o.plan!.id),
  );
  const options = (plans.data ?? []).filter(
    (p) => p.slot === slot && (p.kind === 'DAILY' || (p.kind === 'TRIAL' && !usedPlans.has(p.id))),
  );
  const extras = (addOns.data ?? []).filter((a) => a.slots.includes(slot));

  const chosenDate = date && dates.includes(date) ? date : (dates[0] ?? null);
  const chosenPlan = options.find((p) => p.id === planId) ?? options[0] ?? null;
  const chosenAddress =
    addressId ?? addresses.data?.find((a) => a.isDefault)?.id ?? addresses.data?.[0]?.id ?? null;
  const lines = extras
    .filter((a) => (qty[a.id] ?? 0) > 0)
    .map((a) => ({ addOnId: a.id, qty: qty[a.id]! }));
  const total =
    (chosenPlan?.pricePaise ?? 0) +
    lines.reduce(
      (sum, l) => sum + l.qty * (extras.find((a) => a.id === l.addOnId)?.pricePaise ?? 0),
      0,
    );
  const dayMenu = menu.data?.find((m) => m.date === chosenDate && m.slot === slot);

  const book = useMutation({
    mutationFn: () =>
      api<OrderView>('/orders', {
        method: 'POST',
        body: {
          planId: chosenPlan!.id,
          date: chosenDate,
          addressId: chosenAddress,
          addOns: lines,
          ...(slot === 'DINNER' ? { flavourId } : {}),
        },
      }),
    onSuccess: async (order) => {
      await invalidate();
      router.replace(`/app/pay/${order.openPayment!.id}`);
    },
  });

  if (config.isPending || plans.isPending || menu.isPending || addresses.isPending)
    return <Loading />;
  const error = config.error ?? plans.error ?? menu.error ?? addresses.error;
  if (error) {
    return (
      <ErrorState
        error={error}
        onRetry={() => void Promise.all([config.refetch(), plans.refetch(), menu.refetch()])}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageTitle>{t('book.title')}</PageTitle>

      <section className="flex flex-col gap-2">
        <SectionTitle>{t('book.slot')}</SectionTitle>
        <ChipRow label={t('book.slot')}>
          {SLOTS.map((s) => (
            <Chip key={s} selected={s === slot} onClick={() => setSlot(s)}>
              {t(`slot.${s}`)}
            </Chip>
          ))}
        </ChipRow>
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>{t('book.date')}</SectionTitle>
        <ChipRow label={t('book.date')}>
          {dates.map((d) => (
            <Chip key={d} selected={d === chosenDate} onClick={() => setDate(d)}>
              {dayLabel(d)}
            </Chip>
          ))}
        </ChipRow>
      </section>

      {dayMenu && (
        <MealCard meal={dayMenu} title={`${t(`slot.${slot}`)} · ${dayLabel(dayMenu.date)}`} />
      )}

      {options.length === 0 ? (
        <Muted>{t('book.noOptions')}</Muted>
      ) : (
        <section className="flex flex-col gap-2" role="radiogroup" aria-label={t('book.option')}>
          <SectionTitle>{t('book.option')}</SectionTitle>
          {options.map((p) => (
            <OptionRow
              key={p.id}
              title={`${p.name} · ${formatPaise(p.pricePaise)}`}
              subtitle={p.kind === 'TRIAL' ? t('book.trialNote') : undefined}
              selected={p.id === chosenPlan?.id}
              onSelect={() => setPlanId(p.id)}
            />
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <SectionTitle>{t('book.extras')}</SectionTitle>
        {extras.length === 0 && <Muted>{t('book.noExtras')}</Muted>}
        {extras.map((a) => (
          <Card key={a.id} className="flex-row items-center justify-between gap-4">
            <div className="flex min-w-0 flex-col">
              <span className="font-semibold">{a.name}</span>
              {a.description && <span className="text-sm text-ink-soft">{a.description}</span>}
              <span className="text-sm font-semibold">{formatPaise(a.pricePaise)}</span>
            </div>
            <Stepper
              label={a.name}
              value={qty[a.id] ?? 0}
              onChange={(v) => setQty({ ...qty, [a.id]: v })}
            />
          </Card>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>{t('checkout.address')}</SectionTitle>
        <AddressPicker
          addresses={addresses.data ?? []}
          selectedId={chosenAddress}
          onSelect={setAddressId}
        />
      </section>

      {slot === 'DINNER' && (
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('checkout.flavour')}</SectionTitle>
          <ChipRow label={t('checkout.flavour')}>
            <Chip selected={flavourId === null} onClick={() => setFlavourId(null)}>
              {t('checkout.kitchensChoice')}
            </Chip>
            {flavours.data?.map((f) => (
              <Chip key={f.id} selected={flavourId === f.id} onClick={() => setFlavourId(f.id)}>
                {f.name}
              </Chip>
            ))}
          </ChipRow>
        </section>
      )}

      <TotalRow label={t('checkout.total')} value={formatPaise(total)} />
      {!chosenAddress && <Muted>{t('checkout.needAddress')}</Muted>}
      <ErrorText error={book.error} />
      <Button
        disabled={!chosenPlan || !chosenDate || !chosenAddress}
        loading={book.isPending}
        onClick={() => book.mutate()}
      >
        {t('book.submit')}
      </Button>
    </div>
  );
}
