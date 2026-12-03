import { useMutation } from '@tanstack/react-query';
import { type DeliveryView, cutoffInstant, formatDuration, istDateOf } from '@way2meal/shared';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MealCard } from '@/components/meal-card';
import { Badge, Button, ErrorState, ErrorText, Loading, Muted, Title } from '@/components/ui';
import { type MessageKey, t } from '@/i18n';
import { api } from '@/lib/api';
import {
  useConfig,
  useInvalidateMeals,
  useMenu,
  useMyDeliveries,
  useNotifications,
  useProfile,
} from '@/lib/queries';
import { colors, space } from '@/lib/theme';
import { useNow } from '@/lib/use-now';

/** Today's status for the customer's own meal in a slot, with a quick skip/undo. */
function MyMeal({ delivery }: { delivery: DeliveryView | undefined }) {
  const invalidate = useInvalidateMeals();
  const skip = useMutation({
    mutationFn: (id: string) => api(`/deliveries/${id}/skip`, { method: 'POST', auth: true }),
    onSuccess: invalidate,
  });
  const unskip = useMutation({
    mutationFn: (id: string) => api(`/deliveries/${id}/unskip`, { method: 'POST', auth: true }),
    onSuccess: invalidate,
  });

  if (!delivery) {
    return (
      <View style={{ gap: space.xs }}>
        <Text style={styles.hint} onPress={() => router.push('/plans')}>
          {t('home.noPlan')}
        </Text>
        <Text style={styles.hint} onPress={() => router.push('/book')}>
          {t('book.cta')}
        </Text>
      </View>
    );
  }
  const canChange = delivery.editable && delivery.subscriptionId;
  return (
    <View style={{ gap: space.sm }}>
      <Badge tone={delivery.status === 'SKIPPED' ? 'neutral' : 'brand'}>
        {t('home.yourMeal', { status: t(`status.${delivery.status}` as MessageKey) })}
      </Badge>
      {canChange && delivery.status === 'SCHEDULED' && (
        <Button
          label={t('home.skipToday')}
          variant="secondary"
          loading={skip.isPending}
          onPress={() => skip.mutate(delivery.id)}
        />
      )}
      {canChange && delivery.status === 'SKIPPED' && (
        <Button
          label={t('home.undoSkip')}
          variant="secondary"
          loading={unskip.isPending}
          onPress={() => unskip.mutate(delivery.id)}
        />
      )}
      <ErrorText error={skip.error ?? unskip.error} />
    </View>
  );
}

export default function HomeScreen() {
  const now = useNow();
  const today = istDateOf(now);
  const profile = useProfile();
  const config = useConfig();
  const menu = useMenu(today, today);
  const mine = useMyDeliveries(today, today);
  const inbox = useNotifications();

  const refreshing = menu.isRefetching || config.isRefetching || mine.isRefetching;
  const refresh = () => {
    void menu.refetch();
    void config.refetch();
    void mine.refetch();
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        <View style={{ gap: space.xs }}>
          <Title>{t('home.greeting', { name: profile.data?.name ?? '' })}</Title>
          <Muted>{t('home.today')}</Muted>
          <Text style={styles.hint} onPress={() => router.push('/notifications')}>
            {inbox.data?.unread
              ? t('inbox.openUnread', { count: inbox.data.unread })
              : t('inbox.open')}
          </Text>
        </View>

        {menu.isPending || config.isPending ? (
          <Loading />
        ) : menu.error || config.error ? (
          <ErrorState error={menu.error ?? config.error} onRetry={refresh} />
        ) : (
          menu.data.map((meal) => {
            const left =
              cutoffInstant(meal.date, meal.slot, config.data.cutoffs).getTime() - now.getTime();
            const delivery = mine.data?.find((d) => d.slot === meal.slot);
            return (
              <MealCard
                key={meal.slot}
                meal={meal}
                footer={
                  meal.isServiceDay && (
                    <View style={{ gap: space.sm }}>
                      <Badge tone={left > 0 ? 'amber' : 'neutral'}>
                        {left > 0
                          ? t('home.cutoffIn', { time: formatDuration(left) })
                          : t('home.cutoffPassed')}
                      </Badge>
                      <MyMeal delivery={delivery} />
                    </View>
                  )
                }
              />
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xl * 2 },
  hint: { fontSize: 13, color: colors.brand, textDecorationLine: 'underline' },
});
