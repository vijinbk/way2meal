'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AddressForm } from '@/components/address-form';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  ErrorText,
  Loading,
  Muted,
  PageTitle,
} from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { useAddresses } from '@/lib/queries';

export default function AddressesPage() {
  const qc = useQueryClient();
  const addresses = useAddresses();
  const [adding, setAdding] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['addresses'] });

  const makeDefault = useMutation({
    mutationFn: (id: string) =>
      api(`/me/addresses/${id}`, { method: 'PATCH', body: { isDefault: true } }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/me/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  if (addresses.isPending) return <Loading />;
  if (addresses.error)
    return <ErrorState error={addresses.error} onRetry={() => void addresses.refetch()} />;

  return (
    <div className="flex flex-col gap-5">
      <PageTitle>{t('addresses.title')}</PageTitle>
      {addresses.data.map((a) => (
        <Card key={a.id}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">{a.label}</h2>
            {a.isDefault && <Badge tone="brand">{t('addresses.default')}</Badge>}
          </div>
          <Muted>
            {[a.line1, a.line2, a.landmark, a.area, a.pincode].filter(Boolean).join(', ')}
          </Muted>
          <div className="flex flex-wrap gap-2">
            {!a.isDefault && (
              <Button variant="secondary" onClick={() => makeDefault.mutate(a.id)}>
                {t('addresses.makeDefault')}
              </Button>
            )}
            <Button variant="ghost" onClick={() => remove.mutate(a.id)}>
              {t('addresses.remove')}
            </Button>
          </div>
        </Card>
      ))}
      <ErrorText error={makeDefault.error ?? remove.error} />
      {adding ? (
        <AddressForm onSaved={() => setAdding(false)} onCancel={() => setAdding(false)} />
      ) : (
        <Button className="w-fit" onClick={() => setAdding(true)}>
          {t('addresses.add')}
        </Button>
      )}
    </div>
  );
}
