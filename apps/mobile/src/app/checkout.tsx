import { useMutation } from '@tanstack/react-query';
import {
  type HolidayEntry,
  type SubscriptionDetail,
  addDays,
  compareDates,
  earliestStartDate,
  formatPaise,
  isServiceDay,
  istDateOf,
} from '@way2meal/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import {
  Button,
  Card,
  Chip,
  ErrorState,
  ErrorText,
  Loading,
  Muted,
  OptionRow,
  Row,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { dayLabel } from '@/lib/format';
import {
  useAddresses,
  useConfig,
  useFlavours,
  useInvalidateMeals,
  useMenu,
  usePlans,
} from '@/lib/queries';
import { colors, space } from '@/lib/theme';
import { useNow } from '@/lib/use-now';

export default function CheckoutScreen() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const now = useNow(60_000);
  const today = istDateOf(now);
  const plans = usePlans();
  const config = useConfig();
  const addresses = useAddresses();
  const flavours = useFlavours();
  const daysAhead = config.data?.bookingDaysAhead ?? 7;
  const menu = useMenu(today, addDays(today, daysAhead));
  const invalidate = useInvalidateMeals();

  const plan = plans.data?.find((p) => p.id === planId);
  const [startDate, setStartDate] = useState<string | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [flavourId, setFlavourId] = useState<string | null>(null);

  /** Start dates the API will accept: open service days from the earliest allowed date, within the booking window. */
  const startDates = useMemo(() => {
    if (!plan || !config.data || !menu.data) return [];
    const holidays: HolidayEntry[] = menu.data
      .filter((m) => m.holiday)
      .map((m) => ({ date: m.date, slot: m.slot }));
    const calendar = { serviceWeekdays: config.data.serviceWeekdays, holidays };
    const earliest = earliestStartDate(now, plan.slot, config.data.cutoffs, calendar);
    return Array.from({ length: daysAhead + 1 }, (_, i) => addDays(today, i)).filter(
      (d) => compareDates(d, earliest) >= 0 && isServiceDay(d, plan.slot, calendar),
    );
  }, [plan, config.data, menu.data, now, today, daysAhead]);

  const chosenStart = startDate ?? startDates[0] ?? null;
  const chosenAddress =
    addressId ?? addresses.data?.find((a) => a.isDefault)?.id ?? addresses.data?.[0]?.id ?? null;

  const buy = useMutation({
    mutationFn: () =>
      api<SubscriptionDetail>('/subscriptions', {
        method: 'POST',
        auth: true,
        body: {
          planId,
          startDate: chosenStart,
          addressId: chosenAddress,
          ...(plan?.slot === 'DINNER' ? { flavourId } : {}),
        },
      }),
    onSuccess: async (sub) => {
      await invalidate();
      router.replace({ pathname: '/pay/[id]', params: { id: sub.openPayment!.id } });
    },
  });

  const loading = plans.isPending || config.isPending || addresses.isPending || menu.isPending;
  if (loading) return <Loading />;
  const error = plans.error ?? config.error ?? addresses.error ?? menu.error;
  if (error || !plan) {
    return (
      <Screen>
        <ErrorState error={error ?? new Error(t('plans.none'))} onRetry={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>{plan.name}</Text>
        <Muted>{t('plans.meals', { count: plan.mealCount })}</Muted>
      </Card>

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('checkout.startDate')}</SectionTitle>
        <Row>
          {startDates.map((d) => (
            <Chip
              key={d}
              label={dayLabel(d)}
              selected={d === chosenStart}
              onPress={() => setStartDate(d)}
            />
          ))}
        </Row>
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('checkout.address')}</SectionTitle>
        {addresses.data?.map((a) => (
          <OptionRow
            key={a.id}
            title={a.label}
            subtitle={[a.line1, a.area, a.pincode].filter(Boolean).join(', ')}
            selected={a.id === chosenAddress}
            onPress={() => setAddressId(a.id)}
          />
        ))}
        <Button
          label={t('checkout.addAddress')}
          variant="secondary"
          onPress={() => router.push('/addresses')}
        />
      </View>

      {plan.slot === 'DINNER' && (
        <View style={{ gap: space.sm }}>
          <SectionTitle>{t('checkout.flavour')}</SectionTitle>
          <Row>
            <Chip
              label={t('checkout.kitchensChoice')}
              selected={flavourId === null}
              onPress={() => setFlavourId(null)}
            />
            {flavours.data?.map((f) => (
              <Chip
                key={f.id}
                label={f.name}
                selected={flavourId === f.id}
                onPress={() => setFlavourId(f.id)}
              />
            ))}
          </Row>
        </View>
      )}

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 16, color: colors.text }}>{t('checkout.total')}</Text>
          <Text style={{ fontSize: 18, fontWeight: '700', color: colors.brand }}>
            {formatPaise(plan.pricePaise)}
          </Text>
        </View>
      </Card>
      {!chosenAddress && <Muted>{t('checkout.needAddress')}</Muted>}
      <ErrorText error={buy.error} />
      <Button
        label={t('checkout.continue')}
        loading={buy.isPending}
        disabled={!chosenStart || !chosenAddress}
        onPress={() => buy.mutate()}
      />
    </Screen>
  );
}
