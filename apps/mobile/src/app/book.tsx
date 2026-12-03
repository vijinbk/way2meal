import { useMutation } from '@tanstack/react-query';
import {
  type HolidayEntry,
  type OrderView,
  SLOTS,
  type Slot,
  addDays,
  compareDates,
  earliestStartDate,
  formatPaise,
  isServiceDay,
  istDateOf,
} from '@way2meal/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MealCard } from '@/components/meal-card';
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
  useAddOnOptions,
  useAddresses,
  useConfig,
  useFlavours,
  useInvalidateMeals,
  useMenu,
  useOrders,
  usePlans,
} from '@/lib/queries';
import { colors, space } from '@/lib/theme';
import { useNow } from '@/lib/use-now';

/** − qty + control for one extra. */
function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const button = (label: string, next: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === '+' ? 'More' : 'Fewer'}
      disabled={disabled}
      onPress={() => onChange(next)}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text style={{ fontSize: 18, color: colors.brand }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      {button('−', value - 1, value === 0)}
      <Text style={{ minWidth: 16, textAlign: 'center', fontSize: 16, color: colors.text }}>
        {value}
      </Text>
      {button('+', value + 1, value >= 5)}
    </View>
  );
}

/** Trial or daily meal for one date, with extras. */
export default function BookScreen() {
  const params = useLocalSearchParams<{ slot?: Slot }>();
  const now = useNow(60_000);
  const today = istDateOf(now);
  const config = useConfig();
  const plans = usePlans();
  const addOns = useAddOnOptions();
  const addresses = useAddresses();
  const flavours = useFlavours();
  const orders = useOrders();
  const daysAhead = config.data?.bookingDaysAhead ?? 7;
  const menu = useMenu(today, addDays(today, daysAhead));
  const invalidate = useInvalidateMeals();

  const [slot, setSlot] = useState<Slot>(params.slot === 'DINNER' ? 'DINNER' : 'LUNCH');
  const [date, setDate] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [addressId, setAddressId] = useState<string | null>(null);
  const [flavourId, setFlavourId] = useState<string | null>(null);

  const dates = useMemo(() => {
    if (!config.data || !menu.data) return [];
    const holidays: HolidayEntry[] = menu.data
      .filter((m) => m.holiday)
      .map((m) => ({ date: m.date, slot: m.slot }));
    const calendar = { serviceWeekdays: config.data.serviceWeekdays, holidays };
    const earliest = earliestStartDate(now, slot, config.data.cutoffs, calendar);
    return Array.from({ length: daysAhead + 1 }, (_, i) => addDays(today, i)).filter(
      (d) => compareDates(d, earliest) >= 0 && isServiceDay(d, slot, calendar),
    );
  }, [config.data, menu.data, now, slot, today, daysAhead]);

  // Trial is offered until the customer has an active or past (non-cancelled) trial for that plan.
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
        auth: true,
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
      router.replace({ pathname: '/pay/[id]', params: { id: order.openPayment!.id } });
    },
  });

  if (config.isPending || plans.isPending || menu.isPending || addresses.isPending)
    return <Loading />;
  const error = config.error ?? plans.error ?? menu.error ?? addresses.error;
  if (error) {
    return (
      <Screen>
        <ErrorState
          error={error}
          onRetry={() => void Promise.all([config.refetch(), plans.refetch(), menu.refetch()])}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('book.slot')}</SectionTitle>
        <Row>
          {SLOTS.map((s) => (
            <Chip key={s} label={t(`slot.${s}`)} selected={s === slot} onPress={() => setSlot(s)} />
          ))}
        </Row>
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('book.date')}</SectionTitle>
        <Row>
          {dates.map((d) => (
            <Chip
              key={d}
              label={dayLabel(d)}
              selected={d === chosenDate}
              onPress={() => setDate(d)}
            />
          ))}
        </Row>
      </View>

      {dayMenu && <MealCard meal={dayMenu} />}

      {options.length === 0 ? (
        <Muted>{t('book.noOptions')}</Muted>
      ) : (
        <View style={{ gap: space.sm }}>
          <SectionTitle>{t('book.option')}</SectionTitle>
          {options.map((p) => (
            <OptionRow
              key={p.id}
              title={`${p.name} · ${formatPaise(p.pricePaise)}`}
              subtitle={p.kind === 'TRIAL' ? t('book.trialNote') : undefined}
              selected={p.id === chosenPlan?.id}
              onPress={() => setPlanId(p.id)}
            />
          ))}
        </View>
      )}

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('book.extras')}</SectionTitle>
        {extras.length === 0 && <Muted>{t('book.noExtras')}</Muted>}
        {extras.map((a) => (
          <Card key={a.id}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: space.md,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>
                  {a.name}
                </Text>
                <Muted>{formatPaise(a.pricePaise)}</Muted>
              </View>
              <Stepper value={qty[a.id] ?? 0} onChange={(v) => setQty({ ...qty, [a.id]: v })} />
            </View>
          </Card>
        ))}
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('checkout.address')}</SectionTitle>
        {addresses.data?.map((a) => (
          <OptionRow
            key={a.id}
            title={a.label}
            subtitle={[a.line1, a.area].join(', ')}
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

      {slot === 'DINNER' && (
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
            {formatPaise(total)}
          </Text>
        </View>
      </Card>
      {!chosenAddress && <Muted>{t('checkout.needAddress')}</Muted>}
      <ErrorText error={book.error} />
      <Button
        label={t('book.submit')}
        loading={book.isPending}
        disabled={!chosenPlan || !chosenDate || !chosenAddress}
        onPress={() => book.mutate()}
      />
    </Screen>
  );
}
