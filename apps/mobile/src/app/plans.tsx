import { SLOTS, formatPaise } from '@way2meal/shared';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Card, ErrorState, Loading, Muted, Screen, SectionTitle } from '@/components/ui';
import { t } from '@/i18n';
import { usePlans } from '@/lib/queries';
import { colors, space } from '@/lib/theme';

/** Weekly and monthly plans per slot. Trial and daily bookings arrive in M4. */
export default function PlansScreen() {
  const plans = usePlans();
  if (plans.isPending) return <Loading />;
  if (plans.error) {
    return (
      <Screen>
        <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />
      </Screen>
    );
  }
  const subscribable = plans.data.filter((p) => p.kind === 'WEEKLY' || p.kind === 'MONTHLY');

  return (
    <Screen>
      {subscribable.length === 0 && <Muted>{t('plans.none')}</Muted>}
      {SLOTS.map((slot) => {
        const forSlot = subscribable.filter((p) => p.slot === slot);
        if (forSlot.length === 0) return null;
        return (
          <View key={slot} style={{ gap: space.md }}>
            <SectionTitle>{t(`slot.${slot}`)}</SectionTitle>
            {forSlot.map((plan) => (
              <Card key={plan.id}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                  }}
                >
                  <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>
                    {plan.name}
                  </Text>
                  <Text style={{ fontSize: 17, fontWeight: '700', color: colors.brand }}>
                    {formatPaise(plan.pricePaise)}
                  </Text>
                </View>
                <Muted>{t('plans.meals', { count: plan.mealCount })}</Muted>
                {plan.maxSkips > 0 && <Muted>{t('plans.skips', { count: plan.maxSkips })}</Muted>}
                <Button
                  label={t('plans.choose')}
                  onPress={() =>
                    router.push({ pathname: '/checkout', params: { planId: plan.id } })
                  }
                />
              </Card>
            ))}
          </View>
        );
      })}
    </Screen>
  );
}
