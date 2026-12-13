'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type AddressView, addressCreateSchema } from '@way2meal/shared';
import { type FormEvent, useState } from 'react';
import { Button, Card, ErrorText, Field } from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';

const empty = { label: 'Home', line1: '', line2: '', landmark: '', area: '', pincode: '' };

/** New delivery address. Used on the addresses page and inline at checkout and booking. */
export function AddressForm({
  onSaved,
  onCancel,
}: {
  onSaved?: (address: AddressView) => void;
  onCancel?: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState(empty);
  const [formError, setFormError] = useState<unknown>(null);
  const create = useMutation({
    mutationFn: (body: unknown) => api<AddressView>('/me/addresses', { method: 'POST', body }),
    onSuccess: async (address) => {
      await qc.invalidateQueries({ queryKey: ['addresses'] });
      setForm(empty);
      onSaved?.(address);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = addressCreateSchema.safeParse({
      label: form.label,
      line1: form.line1,
      line2: form.line2.trim() || null,
      landmark: form.landmark.trim() || null,
      area: form.area,
      pincode: form.pincode.trim(),
    });
    if (!parsed.success)
      return setFormError(new Error(parsed.error.issues.map((i) => i.message).join('; ')));
    create.mutate(parsed.data);
  };

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value });

  return (
    <form onSubmit={submit}>
      <Card className="gap-4">
        <Field label={t('addresses.label')} value={form.label} onChange={set('label')} required />
        <Field
          label={t('addresses.line1')}
          autoComplete="address-line1"
          value={form.line1}
          onChange={set('line1')}
          required
        />
        <Field
          label={t('addresses.line2')}
          autoComplete="address-line2"
          value={form.line2}
          onChange={set('line2')}
        />
        <Field label={t('addresses.landmark')} value={form.landmark} onChange={set('landmark')} />
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <Field
            label={t('addresses.area')}
            autoComplete="address-level3"
            value={form.area}
            onChange={set('area')}
            required
          />
          <Field
            label={t('addresses.pincode')}
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            value={form.pincode}
            onChange={set('pincode')}
            required
          />
        </div>
        <ErrorText error={formError ?? create.error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={create.isPending}>
            {t('common.save')}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
          )}
        </div>
      </Card>
    </form>
  );
}

/** Address choice with an inline "add" form, for checkout and booking. */
export function AddressPicker({
  addresses,
  selectedId,
  onSelect,
}: {
  addresses: AddressView[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [adding, setAdding] = useState(addresses.length === 0);
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-label={t('checkout.address')}>
      {addresses.map((a) => (
        <OptionRowLite
          key={a.id}
          address={a}
          selected={a.id === selectedId}
          onSelect={() => onSelect(a.id)}
        />
      ))}
      {adding ? (
        <AddressForm
          onSaved={(a) => {
            onSelect(a.id);
            setAdding(false);
          }}
          onCancel={addresses.length > 0 ? () => setAdding(false) : undefined}
        />
      ) : (
        <Button variant="secondary" className="w-fit" onClick={() => setAdding(true)}>
          {t('checkout.addAddress')}
        </Button>
      )}
    </div>
  );
}

function OptionRowLite({
  address: a,
  selected,
  onSelect,
}: {
  address: AddressView;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex w-full items-start gap-3 rounded-xl border-2 bg-white px-4 py-3 text-left transition ${selected ? 'border-ink' : 'border-line hover:border-ink/50'}`}
    >
      <span
        aria-hidden
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${selected ? 'border-ink bg-sun' : 'border-ink-faint'}`}
      >
        {selected && <span className="size-2 rounded-full bg-ink" />}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{a.label}</span>
        <span className="text-sm text-ink-soft">
          {[a.line1, a.area, a.pincode].filter(Boolean).join(', ')}
        </span>
      </span>
    </button>
  );
}
