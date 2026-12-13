'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { profileUpdateSchema } from '@way2meal/shared';
import { type FormEvent, useState } from 'react';
import { Button, Card, ErrorText, Field, PageTitle } from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';

/** Collects the name (required) and optional details. Addresses are added at checkout. */
export default function WelcomePage() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [diet, setDiet] = useState('');
  const [formError, setFormError] = useState<unknown>(null);

  const save = useMutation({
    mutationFn: (body: unknown) => api('/me', { method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) return setFormError(new Error(t('onboarding.nameRequired')));
    const parsed = profileUpdateSchema.safeParse({
      name: name.trim(),
      email: email.trim() || null,
      dietaryNote: diet.trim() || null,
    });
    if (!parsed.success) return setFormError(new Error(parsed.error.issues[0]?.message));
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <PageTitle>{t('onboarding.title')}</PageTitle>
      <Card className="gap-4">
        <Field
          label={t('onboarding.name')}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Field
          label={t('onboarding.email')}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label={t('onboarding.diet')}
          placeholder={t('onboarding.dietPlaceholder')}
          value={diet}
          onChange={(e) => setDiet(e.target.value)}
        />
        <ErrorText error={formError ?? save.error} />
        <Button type="submit" loading={save.isPending}>
          {t('onboarding.save')}
        </Button>
      </Card>
    </form>
  );
}
