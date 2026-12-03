import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { NotificationView } from '@way2meal/shared';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, ErrorState, Loading, Muted, Screen } from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { useNotifications } from '@/lib/queries';
import { colors, space } from '@/lib/theme';

const when = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

/** Where tapping a notification goes, based on what it is about. */
function open(n: NotificationView) {
  const data = (n.data ?? {}) as { subscriptionId?: string; orderId?: string; paymentId?: string };
  if (data.paymentId) router.push({ pathname: '/pay/[id]', params: { id: data.paymentId } });
  else if (data.subscriptionId)
    router.push({ pathname: '/subscription/[id]', params: { id: data.subscriptionId } });
  else if (data.orderId) router.push('/orders');
}

export default function NotificationsScreen() {
  const qc = useQueryClient();
  const inbox = useNotifications();
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const read = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST', auth: true }),
    onSuccess: refresh,
  });
  const readAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST', auth: true }),
    onSuccess: refresh,
  });

  if (inbox.isPending) return <Loading />;
  if (inbox.error) {
    return (
      <Screen>
        <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen>
      {inbox.data.unread > 0 && (
        <Button label={t('inbox.markAll')} variant="secondary" onPress={() => readAll.mutate()} />
      )}
      {inbox.data.items.length === 0 && <Muted>{t('inbox.empty')}</Muted>}
      {inbox.data.items.map((n) => (
        <Pressable
          key={n.id}
          accessibilityRole="button"
          onPress={() => {
            if (!n.readAt) read.mutate(n.id);
            open(n);
          }}
        >
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {!n.readAt && (
                <View
                  style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }}
                />
              )}
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: n.readAt ? '500' : '700',
                  color: colors.text,
                  flex: 1,
                }}
              >
                {n.title}
              </Text>
            </View>
            <Text style={{ fontSize: 14, color: colors.text }}>{n.body}</Text>
            <Muted>{when.format(new Date(n.createdAt))}</Muted>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
