import type { SubscriptionView } from '@way2meal/shared';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Card, ErrorState, Loading, Muted, Title } from '@/components/ui';
import { t } from '@/i18n';
import { dayLabel } from '@/lib/format';
import { useSubscriptions } from '@/lib/queries';
import { colors, space } from '@/lib/theme';

function PlanCard({ sub }: { sub: SubscriptionView }) {
  const pending = sub.status === 'PENDING_PAYMENT';
  const checking = sub.openPayment?.status === 'SUBMITTED';
  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.name}>{sub.plan.name}</Text>
        {pending ? (
          <Badge tone="amber">
            {checking ? t('myplan.checking') : t('myplan.awaitingPayment')}
          </Badge>
        ) : (
          <Badge tone="brand">{t('myplan.active')}</Badge>
        )}
      </View>
      {pending ? (
        sub.openPayment?.status === 'REJECTED' &&
        sub.openPayment.rejectionReason && (
          <Text style={{ color: colors.red }}>
            {t('pay.rejected', { reason: sub.openPayment.rejectionReason })}
          </Text>
        )
      ) : (
        <>
          <Text style={styles.big}>{t('myplan.remaining', { count: sub.mealsRemaining })}</Text>
          <Muted>{t('myplan.skips', { used: sub.skipsUsed, max: sub.maxSkips })}</Muted>
          {sub.endDate && <Muted>{t('myplan.ends', { date: dayLabel(sub.endDate) })}</Muted>}
        </>
      )}
      <Button
        label={pending && !checking ? t('myplan.payNow') : t('myplan.calendar')}
        variant={pending && !checking ? 'primary' : 'secondary'}
        onPress={() =>
          pending
            ? router.push({ pathname: '/pay/[id]', params: { id: sub.openPayment?.id ?? '' } })
            : router.push({ pathname: '/subscription/[id]', params: { id: sub.id } })
        }
      />
    </Card>
  );
}

export default function PlanScreen() {
  const subs = useSubscriptions();
  const live = (subs.data ?? []).filter(
    (s) => s.status === 'ACTIVE' || s.status === 'PENDING_PAYMENT' || s.status === 'PAUSED',
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={subs.isRefetching} onRefresh={() => void subs.refetch()} />
        }
      >
        <Title>{t('tabs.plan')}</Title>
        {subs.isPending ? (
          <Loading />
        ) : subs.error ? (
          <ErrorState error={subs.error} onRetry={() => void subs.refetch()} />
        ) : live.length === 0 ? (
          <Card>
            <Muted>{t('myplan.empty')}</Muted>
            <Button label={t('myplan.browse')} onPress={() => router.push('/plans')} />
          </Card>
        ) : (
          <>
            {live.map((s) => (
              <PlanCard key={s.id} sub={s} />
            ))}
            <Button
              label={t('myplan.buyAnother')}
              variant="secondary"
              onPress={() => router.push('/plans')}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xl * 2 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.sm,
  },
  name: { fontSize: 17, fontWeight: '700', color: colors.text, flexShrink: 1 },
  big: { fontSize: 16, fontWeight: '600', color: colors.text },
});
