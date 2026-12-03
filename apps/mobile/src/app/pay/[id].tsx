import { useMutation } from '@tanstack/react-query';
import {
  UPLOAD_CONTENT_TYPES,
  type UploadTicket,
  formatPaise,
  paymentSubmitSchema,
} from '@way2meal/shared';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  ErrorText,
  Field,
  Loading,
  Muted,
  Screen,
} from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { useInvalidateMeals, useSubscription } from '@/lib/queries';
import { colors, space } from '@/lib/theme';

type AllowedType = (typeof UPLOAD_CONTENT_TYPES)[number];

/** Uploads the picked image straight to storage with a presigned POST and returns its key. */
async function uploadScreenshot(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const contentType: AllowedType = (UPLOAD_CONTENT_TYPES as readonly string[]).includes(
    asset.mimeType ?? '',
  )
    ? (asset.mimeType as AllowedType)
    : 'image/jpeg';
  const ticket = await api<UploadTicket>('/uploads', {
    method: 'POST',
    auth: true,
    body: { purpose: 'PAYMENT_SCREENSHOT', contentType },
  });
  const form = new FormData();
  for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value);
  // React Native's FormData accepts { uri, name, type } for files.
  form.append('file', {
    uri: asset.uri,
    name: 'payment.jpg',
    type: contentType,
  } as unknown as Blob);
  const res = await fetch(ticket.url, { method: 'POST', body: form });
  if (!res.ok) throw new Error(t('pay.uploadFailed'));
  return ticket.key;
}

export default function PayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sub = useSubscription(id);
  const invalidate = useInvalidateMeals();
  const [utr, setUtr] = useState('');
  const [screenshotKey, setScreenshotKey] = useState<string | null>(null);
  const [formError, setFormError] = useState<unknown>(null);

  const attach = useMutation({
    mutationFn: async () => {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.6,
      });
      if (picked.canceled || !picked.assets[0]) return null;
      return uploadScreenshot(picked.assets[0]);
    },
    onSuccess: (key) => key && setScreenshotKey(key),
  });

  const submit = useMutation({
    mutationFn: (paymentId: string) =>
      api(`/payments/${paymentId}/submit`, {
        method: 'POST',
        auth: true,
        body: { utr: utr.trim(), screenshotKey },
      }),
    onSuccess: () => invalidate(),
  });

  const cancel = useMutation({
    mutationFn: () => api(`/subscriptions/${id}/cancel`, { method: 'POST', auth: true }),
    onSuccess: async () => {
      await invalidate();
      router.back();
    },
  });

  if (sub.isPending) return <Loading />;
  if (sub.error) {
    return (
      <Screen>
        <ErrorState error={sub.error} onRetry={() => void sub.refetch()} />
      </Screen>
    );
  }

  const plan = sub.data;
  const payment = plan.openPayment;
  const instructions = plan.paymentInstructions;

  if (plan.status !== 'PENDING_PAYMENT' || !payment) {
    // Paid already (or cancelled): send them to the plan.
    return (
      <Screen>
        <Card>
          <Badge tone="brand">{t('myplan.active')}</Badge>
          <Button
            label={t('myplan.calendar')}
            onPress={() => router.replace({ pathname: '/subscription/[id]', params: { id } })}
          />
        </Card>
      </Screen>
    );
  }

  if (payment.status === 'SUBMITTED') {
    return (
      <Screen>
        <Card>
          <Badge tone="amber">{t('myplan.checking')}</Badge>
          <Muted>{t('pay.submitted')}</Muted>
          <Text style={{ color: colors.text }}>UTR {payment.utr}</Text>
        </Card>
      </Screen>
    );
  }

  const onSubmit = () => {
    setFormError(null);
    const parsed = paymentSubmitSchema.safeParse({ utr, screenshotKey });
    if (!parsed.success) return setFormError(new Error(parsed.error.issues[0]?.message));
    submit.mutate(payment.id);
  };

  return (
    <Screen>
      {payment.status === 'REJECTED' && payment.rejectionReason && (
        <Card>
          <Badge tone="red">{t('pay.rejected', { reason: payment.rejectionReason })}</Badge>
        </Card>
      )}

      <Card>
        <Muted>{t('pay.amount')}</Muted>
        <Text style={{ fontSize: 28, fontWeight: '800', color: colors.brand }}>
          {formatPaise(payment.amountPaise)}
        </Text>
        <Text style={{ color: colors.text }}>{plan.plan.name}</Text>
      </Card>

      {instructions ? (
        <Card>
          <Muted>{t('pay.upiId')}</Muted>
          <Text selectable style={{ fontSize: 18, fontWeight: '600', color: colors.text }}>
            {instructions.vpa}
          </Text>
          {instructions.qrImageUrl && (
            <Image
              source={instructions.qrImageUrl}
              style={{ width: 200, height: 200, alignSelf: 'center' }}
              contentFit="contain"
            />
          )}
          <Button
            label={t('pay.openUpi')}
            onPress={() => void Linking.openURL(instructions.upiUri)}
          />
        </Card>
      ) : (
        <Card>
          <Muted>{t('pay.noUpi')}</Muted>
        </Card>
      )}

      {instructions && (
        <View style={{ gap: space.md }}>
          <Field
            label={t('pay.utr')}
            placeholder="612345678901"
            autoCapitalize="characters"
            keyboardType="default"
            value={utr}
            onChangeText={setUtr}
          />
          <Muted>{t('pay.utrHint')}</Muted>
          <Button
            label={screenshotKey ? t('pay.screenshotAttached') : t('pay.screenshot')}
            variant="secondary"
            loading={attach.isPending}
            onPress={() => attach.mutate()}
          />
          <ErrorText error={attach.error} />
          <ErrorText error={formError ?? submit.error} />
          <Button label={t('pay.submit')} loading={submit.isPending} onPress={onSubmit} />
        </View>
      )}

      <ErrorText error={cancel.error} />
      <Button
        label={t('pay.cancelPlan')}
        variant="secondary"
        loading={cancel.isPending}
        onPress={() => cancel.mutate()}
      />
    </Screen>
  );
}
