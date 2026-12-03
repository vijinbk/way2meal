import { useMutation } from '@tanstack/react-query';
import { type DeliveryView, type SubscriptionDetail, formatPaise } from '@way2meal/shared';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  Badge,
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
import { colors, space } from '@/lib/theme';

const STATUS_TONE: Record<DeliveryView['status'], 'brand' | 'amber' | 'red' | 'neutral'> = {
  SCHEDULED: 'brand',
  SKIPPED: 'neutral',
  PREPARING: 'amber',
  OUT_FOR_DELIVERY: 'amber',
  DELIVERED: 'brand',
  MISSED: 'red',
  CANCELLED: 'neutral',
};

function Stats({ sub }: { sub: SubscriptionDetail }) {
  return (
    <Card>
      <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>{sub.plan.name}</Text>
      <Text style={{ fontSize: 15, color: colors.text }}>
        {t('myplan.remaining', { count: sub.mealsRemaining })}
      </Text>
      <Muted>{t('myplan.skips', { used: sub.skipsUsed, max: sub.maxSkips })}</Muted>
      {sub.endDate && <Muted>{t('myplan.ends', { date: dayLabel(sub.endDate) })}</Muted>}
      <Muted>{t('myplan.validUntil', { date: dayLabel(sub.validUntil) })}</Muted>
    </Card>
  );
}

/** Actions for one selected day: skip/undo, plus flavour and address for dinner/any slot. */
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
    mutationFn: () => api(`/deliveries/${d.id}/skip`, { method: 'POST', auth: true }),
    onSuccess: onDone,
  });
  const unskip = useMutation({
    mutationFn: () => api(`/deliveries/${d.id}/unskip`, { method: 'POST', auth: true }),
    onSuccess: onDone,
  });
  const update = useMutation({
    mutationFn: (body: object) => api(`/deliveries/${d.id}`, { method: 'PATCH', auth: true, body }),
    onSuccess: onDone,
  });

  if (!d.editable) return <Muted>{t('myplan.locked')}</Muted>;
  const skipsLeft = sub.maxSkips - sub.skipsUsed;

  return (
    <View style={{ gap: space.md }}>
      {d.status === 'SCHEDULED' &&
        (skipsLeft > 0 ? (
          <Button
            label={t('myplan.skip')}
            variant="secondary"
            loading={skip.isPending}
            onPress={() => skip.mutate()}
          />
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
          label={t('myplan.unskip')}
          variant="secondary"
          loading={unskip.isPending}
          onPress={() => unskip.mutate()}
        />
      )}

      {d.status === 'SCHEDULED' && d.slot === 'DINNER' && (
        <View style={{ gap: space.sm }}>
          <SectionTitle>{t('myplan.flavourFor')}</SectionTitle>
          <Row>
            <Chip
              label={t('checkout.kitchensChoice')}
              selected={d.flavourId === null}
              onPress={() => update.mutate({ flavourId: null })}
            />
            {flavours.data?.map((f) => (
              <Chip
                key={f.id}
                label={f.name}
                selected={d.flavourId === f.id}
                onPress={() => update.mutate({ flavourId: f.id })}
              />
            ))}
          </Row>
        </View>
      )}
      {d.status === 'SCHEDULED' && (addresses.data?.length ?? 0) > 1 && (
        <View style={{ gap: space.sm }}>
          <SectionTitle>{t('myplan.addressFor')}</SectionTitle>
          {addresses.data?.map((a) => (
            <OptionRow
              key={a.id}
              title={a.label}
              subtitle={a.line1}
              selected={d.addressId === a.id}
              onPress={() => update.mutate({ addressId: a.id })}
            />
          ))}
        </View>
      )}
      {d.status === 'SCHEDULED' && <Extras d={d} onDone={onDone} />}
      <ErrorText error={skip.error ?? unskip.error ?? update.error} />
    </View>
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
        auth: true,
        body: { addOns: [{ addOnId, qty: 1 }] },
      }),
    onSuccess: async (res) => {
      setPaymentId(res.paymentId);
      await onDone();
    },
  });
  const remove = useMutation({
    mutationFn: (lineId: string) =>
      api(`/deliveries/${d.id}/addons/${lineId}`, { method: 'DELETE', auth: true }),
    onSuccess: onDone,
  });
  const available = (options.data ?? []).filter((a) => a.slots.includes(d.slot));
  if (available.length === 0 && d.addOns.length === 0) return null;

  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle>{t('extras.title')}</SectionTitle>
      {d.addOns.map((line) => (
        <View
          key={line.id}
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: space.sm,
          }}
        >
          <Text style={{ color: colors.text, flex: 1 }}>
            {line.name} × {line.qty} · {formatPaise(line.qty * line.pricePaise)}
          </Text>
          <Chip
            label={t('extras.remove')}
            selected={false}
            onPress={() => remove.mutate(line.id)}
          />
        </View>
      ))}
      <Row>
        {available.map((a) => (
          <Chip
            key={a.id}
            label={`+ ${a.name} · ${formatPaise(a.pricePaise)}`}
            selected={false}
            disabled={add.isPending}
            onPress={() => add.mutate(a.id)}
          />
        ))}
      </Row>
      {paymentId && (
        <>
          <Muted>{t('extras.added')}</Muted>
          <Button
            label={t('extras.payNow')}
            onPress={() => router.push({ pathname: '/pay/[id]', params: { id: paymentId } })}
          />
        </>
      )}
      <ErrorText error={add.error ?? remove.error} />
    </View>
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
      api(`/subscriptions/${sub.id}/skip-range`, {
        method: 'POST',
        auth: true,
        body: { from, to },
      }),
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
      <Row>
        {options.map((d) => (
          <Chip key={d} label={dayLabel(d)} selected={d === from} onPress={() => setFrom(d)} />
        ))}
      </Row>
      <Muted>{t('myplan.to')}</Muted>
      <Row>
        {options.map((d) => (
          <Chip
            key={d}
            label={dayLabel(d)}
            selected={d === to}
            disabled={!from || d < from}
            onPress={() => setTo(d)}
          />
        ))}
      </Row>
      <ErrorText error={run.error} />
      <Button
        label={t('myplan.skipRangeConfirm', { count })}
        disabled={count === 0}
        loading={run.isPending}
        onPress={() => run.mutate()}
      />
    </Card>
  );
}

export default function SubscriptionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sub = useSubscription(id);
  const invalidate = useInvalidateMeals();
  const [selected, setSelected] = useState<string | null>(null);

  if (sub.isPending) return <Loading />;
  if (sub.error) {
    return (
      <Screen>
        <ErrorState error={sub.error} onRetry={() => void sub.refetch()} />
      </Screen>
    );
  }
  if (sub.data.status === 'PENDING_PAYMENT') {
    return (
      <Redirect href={{ pathname: '/pay/[id]', params: { id: sub.data.openPayment?.id ?? '' } }} />
    );
  }

  return (
    <Screen>
      <Stats sub={sub.data} />
      <SectionTitle>{t('myplan.calendar')}</SectionTitle>
      {sub.data.deliveries.map((d) => {
        const open = selected === d.id;
        return (
          <Card key={d.id}>
            <Pressable accessibilityRole="button" onPress={() => setSelected(open ? null : d.id)}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: space.sm,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>
                  {dayLabel(d.date)}
                </Text>
                <View style={{ flexDirection: 'row', gap: space.xs }}>
                  {d.isCarryForward && <Badge tone="amber">{t('myplan.carried')}</Badge>}
                  <Badge tone={STATUS_TONE[d.status]}>
                    {t(`status.${d.status}` as MessageKey)}
                  </Badge>
                </View>
              </View>
            </Pressable>
            {open && <DayActions sub={sub.data} d={d} onDone={invalidate} />}
          </Card>
        );
      })}
      <SkipRange sub={sub.data} onDone={invalidate} />
    </Screen>
  );
}
