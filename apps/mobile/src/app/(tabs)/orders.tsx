import { useMutation } from '@tanstack/react-query';
import { type OrderView, formatPaise } from '@way2meal/shared';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Card, ErrorState, ErrorText, Loading, Muted, Title } from '@/components/ui';
import { type MessageKey, t } from '@/i18n';
import { api } from '@/lib/api';
import { dayLabel } from '@/lib/format';
import { useInvalidateMeals, useOrders } from '@/lib/queries';
import { colors, space } from '@/lib/theme';

const TONE = {
  PENDING_PAYMENT: 'amber',
  CONFIRMED: 'brand',
  CANCELLED: 'neutral',
  COMPLETED: 'brand',
} as const;

function OrderCard({ order }: { order: OrderView }) {
  const invalidate = useInvalidateMeals();
  const cancel = useMutation({
    mutationFn: () => api(`/orders/${order.id}/cancel`, { method: 'POST', auth: true }),
    onSuccess: invalidate,
  });
  const payment = order.openPayment;
  const canPay = payment && (payment.status === 'PENDING' || payment.status === 'REJECTED');
  const activeExtras = order.addOns.filter((l) => l.status === 'ACTIVE');

  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>
          {order.plan?.name ?? t(`orders.kind.${order.kind}` as MessageKey)}
        </Text>
        <Badge tone={payment?.status === 'SUBMITTED' ? 'amber' : TONE[order.status]}>
          {payment?.status === 'SUBMITTED'
            ? t('orders.checking')
            : t(`orders.status.${order.status}` as MessageKey)}
        </Badge>
      </View>
      <Muted>
        {t(`slot.${order.slot}`)} · {dayLabel(order.date)} · {formatPaise(order.totalPaise)}
      </Muted>
      {activeExtras.length > 0 && (
        <Muted>{activeExtras.map((l) => `${l.name} × ${l.qty}`).join(', ')}</Muted>
      )}
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        {canPay && (
          <Button
            label={t('orders.pay')}
            onPress={() => router.push({ pathname: '/pay/[id]', params: { id: payment.id } })}
          />
        )}
        {order.cancellable && (
          <Button
            label={t('orders.cancel')}
            variant="secondary"
            loading={cancel.isPending}
            onPress={() => cancel.mutate()}
          />
        )}
      </View>
      <ErrorText error={cancel.error} />
    </Card>
  );
}

export default function OrdersScreen() {
  const orders = useOrders();
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={orders.isRefetching}
            onRefresh={() => void orders.refetch()}
          />
        }
      >
        <Title>{t('tabs.orders')}</Title>
        <Button label={t('book.cta')} onPress={() => router.push('/book')} />
        {orders.isPending ? (
          <Loading />
        ) : orders.error ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : orders.data.length === 0 ? (
          <Muted>{t('orders.empty')}</Muted>
        ) : (
          orders.data.map((o) => <OrderCard key={o.id} order={o} />)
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
  title: { fontSize: 16, fontWeight: '700', color: colors.text, flexShrink: 1 },
});
