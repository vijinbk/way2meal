'use client';

import { useMutation } from '@tanstack/react-query';
import { type SubscriptionDetail, addDays, istDateOf } from '@way2meal/shared';
import { formatPaise } from '@way2meal/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { AddressPicker } from '@/components/address-form';
import {
  Button,
  ButtonLink,
  Card,
  Chip,
  ChipRow,
  ErrorState,
  ErrorText,
  Loading,
  Muted,
  SectionTitle,
  TotalRow,
} from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { openDates } from '@/lib/calendar';
import { dayLabel } from '@/lib/format';
import {
  useAddresses,
  useConfig,
  useFlavours,
  useInvalidateMeals,
  useMenu,
  usePlans,
} from '@/lib/queries';
import { useNow } from '@/lib/use-now';

export default function CheckoutPage() {
  const planId = useSearchParams().get('plan') ?? '';
  const router = useRouter();
  const now = useNow(60_000);
  const today = istDateOf(now);
  const plans = usePlans();
  const config = useConfig();
  const addresses = useAddresses();
  const flavours = useFlavours();
  const menu = useMenu(today, addDays(today, config.data?.bookingDaysAhead ?? 7));
  const invalidate = useInvalidateMeals();

  const plan = plans.data?.find((p) => p.id === planId);
  const [startDate, setStartDate] = useState<string | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [flavourId, setFlavourId] = useState<string | null>(null);

  const startDates = useMemo(
    () =>
      plan && config.data && menu.data ? openDates(now, plan.slot, config.data, menu.data) : [],
    [plan, config.data, menu.data, now],
  );
  const chosenStart =
    startDate && startDates.includes(startDate) ? startDate : (startDates[0] ?? null);
  const chosenAddress =
    addressId ?? addresses.data?.find((a) => a.isDefault)?.id ?? addresses.data?.[0]?.id ?? null;

  const buy = useMutation({
    mutationFn: () =>
      api<SubscriptionDetail>('/subscriptions', {
        method: 'POST',
        body: {
          planId,
          startDate: chosenStart,
          addressId: chosenAddress,
          ...(plan?.slot === 'DINNER' ? { flavourId } : {}),
        },
      }),
    onSuccess: async (sub) => {
      await invalidate();
      router.replace(`/app/pay/${sub.openPayment!.id}`);
    },
  });

  if (plans.isPending || config.isPending || addresses.isPending || menu.isPending)
    return <Loading />;
  const error = plans.error ?? config.error ?? addresses.error ?? menu.error;
  if (error) return <ErrorState error={error} onRetry={() => void plans.refetch()} />;
  if (!plan) {
    return (
      <Card className="items-start">
        <Muted>{t('plans.none')}</Muted>
        <ButtonLink href="/app/plans">{t('myplan.browse')}</ButtonLink>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold uppercase tracking-wider text-ink-soft">
          {t('checkout.title')}
        </p>
        <h1 className="text-2xl font-bold sm:text-3xl">{plan.name}</h1>
        <Muted>
          {t('plans.meals', { count: plan.mealCount })}
          {plan.maxSkips > 0 && ` · ${t('plans.skips', { count: plan.maxSkips })}`}
        </Muted>
      </div>

      <section className="flex flex-col gap-2">
        <SectionTitle>{t('checkout.startDate')}</SectionTitle>
        <ChipRow label={t('checkout.startDate')}>
          {startDates.map((d) => (
            <Chip key={d} selected={d === chosenStart} onClick={() => setStartDate(d)}>
              {dayLabel(d)}
            </Chip>
          ))}
        </ChipRow>
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>{t('checkout.address')}</SectionTitle>
        <AddressPicker
          addresses={addresses.data ?? []}
          selectedId={chosenAddress}
          onSelect={setAddressId}
        />
      </section>

      {plan.slot === 'DINNER' && (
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

      <TotalRow label={t('checkout.total')} value={formatPaise(plan.pricePaise)} />
      {!chosenAddress && <Muted>{t('checkout.needAddress')}</Muted>}
      <ErrorText error={buy.error} />
      <Button
        disabled={!chosenStart || !chosenAddress}
        loading={buy.isPending}
        onClick={() => buy.mutate()}
      >
        {t('checkout.continue')}
      </Button>
    </div>
  );
}
