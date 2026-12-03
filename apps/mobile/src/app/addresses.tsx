import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addressCreateSchema } from '@way2meal/shared';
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
import { useAddresses } from '@/lib/queries';
import { colors, space } from '@/lib/theme';

const empty = { label: 'Home', line1: '', line2: '', landmark: '', area: '', pincode: '' };

export default function AddressesScreen() {
  const qc = useQueryClient();
  const addresses = useAddresses();
  const [form, setForm] = useState(empty);
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<unknown>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['addresses'] });

  const create = useMutation({
    mutationFn: (body: unknown) => api('/me/addresses', { method: 'POST', auth: true, body }),
    onSuccess: async () => {
      await refresh();
      setForm(empty);
      setAdding(false);
    },
  });
  const makeDefault = useMutation({
    mutationFn: (id: string) =>
      api(`/me/addresses/${id}`, { method: 'PATCH', auth: true, body: { isDefault: true } }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/me/addresses/${id}`, { method: 'DELETE', auth: true }),
    onSuccess: refresh,
  });

  const submit = () => {
    setFormError(null);
    const body = {
      label: form.label,
      line1: form.line1,
      line2: form.line2.trim() || null,
      landmark: form.landmark.trim() || null,
      area: form.area,
      pincode: form.pincode.trim(),
    };
    const parsed = addressCreateSchema.safeParse(body);
    if (!parsed.success)
      return setFormError(new Error(parsed.error.issues.map((i) => i.message).join('; ')));
    create.mutate(parsed.data);
  };

  if (addresses.isPending) return <Loading />;
  if (addresses.error) {
    return (
      <Screen>
        <ErrorState error={addresses.error} onRetry={() => void addresses.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen>
      {addresses.data.map((a) => (
        <Card key={a.id}>
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{a.label}</Text>
            {a.isDefault && <Badge tone="brand">{t('addresses.default')}</Badge>}
          </View>
          <Muted>
            {[a.line1, a.line2, a.landmark, a.area, a.pincode].filter(Boolean).join(', ')}
          </Muted>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {!a.isDefault && (
              <Button
                label={t('addresses.makeDefault')}
                variant="secondary"
                onPress={() => makeDefault.mutate(a.id)}
              />
            )}
            <Button
              label={t('addresses.remove')}
              variant="secondary"
              onPress={() => remove.mutate(a.id)}
            />
          </View>
        </Card>
      ))}
      <ErrorText error={makeDefault.error ?? remove.error} />

      {adding ? (
        <Card>
          <Field
            label={t('addresses.label')}
            value={form.label}
            onChangeText={(v) => setForm({ ...form, label: v })}
          />
          <Field
            label={t('addresses.line1')}
            value={form.line1}
            onChangeText={(v) => setForm({ ...form, line1: v })}
          />
          <Field
            label={t('addresses.line2')}
            value={form.line2}
            onChangeText={(v) => setForm({ ...form, line2: v })}
          />
          <Field
            label={t('addresses.landmark')}
            value={form.landmark}
            onChangeText={(v) => setForm({ ...form, landmark: v })}
          />
          <Field
            label={t('addresses.area')}
            value={form.area}
            onChangeText={(v) => setForm({ ...form, area: v })}
          />
          <Field
            label={t('addresses.pincode')}
            keyboardType="number-pad"
            maxLength={6}
            value={form.pincode}
            onChangeText={(v) => setForm({ ...form, pincode: v })}
          />
          <ErrorText error={formError ?? create.error} />
          <Button label={t('common.save')} loading={create.isPending} onPress={submit} />
          <Button label={t('common.cancel')} variant="secondary" onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button label={t('addresses.add')} onPress={() => setAdding(true)} />
      )}
    </Screen>
  );
}
