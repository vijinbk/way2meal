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
import { useInvalidateMeals, usePayment } from '@/lib/queries';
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

/** Pay one payment — for a plan, a booking or extras. The route param is the payment id. */
export default function PayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = usePayment(id);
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
    mutationFn: () =>
      api(`/payments/${id}/submit`, {
        method: 'POST',
        auth: true,
        body: { utr: utr.trim(), screenshotKey },
      }),
    onSuccess: () => invalidate(),
  });

  const cancel = useMutation({
    mutationFn: () => {
      const purpose = detail.data!.purpose;
      return purpose.type === 'SUBSCRIPTION'
        ? api(`/subscriptions/${purpose.id}/cancel`, { method: 'POST', auth: true })
        : api(`/orders/${purpose.id}/cancel`, { method: 'POST', auth: true });
    },
    onSuccess: async () => {
      await invalidate();
      router.back();
    },
  });

  if (detail.isPending) return <Loading />;
  if (detail.error) {
    return (
      <Screen>
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      </Screen>
    );
  }

  const { payment, instructions, purpose } = detail.data;
  const header = (
    <Card>
      <Muted>{t('pay.amount')}</Muted>
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.brand }}>
        {formatPaise(payment.amountPaise)}
      </Text>
      <Text style={{ color: colors.text }}>{purpose.title}</Text>
    </Card>
  );

  if (payment.status === 'PAID') {
    return (
      <Screen>
        {header}
        <Card>
          <Badge tone="brand">{t('orders.status.CONFIRMED')}</Badge>
        </Card>
      </Screen>
    );
  }
  if (payment.status === 'SUBMITTED') {
    return (
      <Screen>
        {header}
        <Card>
          <Badge tone="amber">{t('myplan.checking')}</Badge>
          <Muted>{t('pay.submitted')}</Muted>
          <Text style={{ color: colors.text }}>UTR {payment.utr}</Text>
        </Card>
      </Screen>
    );
  }

  const cancelled = purpose.status === 'CANCELLED';
  const onSubmit = () => {
    setFormError(null);
    const parsed = paymentSubmitSchema.safeParse({ utr, screenshotKey });
    if (!parsed.success) return setFormError(new Error(parsed.error.issues[0]?.message));
    submit.mutate();
  };

  return (
    <Screen>
      {payment.status === 'REJECTED' && payment.rejectionReason && !cancelled && (
        <Card>
          <Badge tone="red">{t('pay.rejected', { reason: payment.rejectionReason })}</Badge>
        </Card>
      )}
      {header}

      {cancelled ? (
        <Card>
          <Badge>{t('orders.status.CANCELLED')}</Badge>
        </Card>
      ) : (
        <>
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
            label={
              purpose.type === 'SUBSCRIPTION' ? t('pay.cancelPlan') : t('orders.cancelBooking')
            }
            variant="secondary"
            loading={cancel.isPending}
            onPress={() => cancel.mutate()}
          />
        </>
      )}
    </Screen>
  );
}
