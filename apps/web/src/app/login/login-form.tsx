'use client';

import { otpCodeSchema, phoneSchema } from '@way2meal/shared';
import { useSearchParams } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Button, ErrorText, Field } from '@/components/ui';
import { t } from '@/i18n';
import { authPost } from '@/lib/api';

/** Only same-site account pages are allowed as the place to land after signing in. */
function safeNext(next: string | null): string {
  return next && next.startsWith('/app') && !next.startsWith('//') ? next : '/app';
}

export function LoginForm() {
  const next = safeNext(useSearchParams().get('next'));
  const [phone, setPhone] = useState('');
  const [normalized, setNormalized] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const sendCode = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const parsed = phoneSchema.safeParse(phone);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);
      await authPost('/otp/request', { phone: parsed.data });
      setNormalized(parsed.data);
      setBusy(false);
    });
  };

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!normalized || !otpCodeSchema.safeParse(code).success)
        throw new Error(t('login.invalidCode'));
      await authPost('/otp/verify', { phone: normalized, code });
      // Full navigation so the new session cookie applies everywhere.
      window.location.assign(next);
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold">{t('login.title')}</h1>
        <p className="text-ink-soft">{t('login.subtitle')}</p>
      </div>

      {normalized === null ? (
        <form onSubmit={sendCode} className="flex flex-col gap-4">
          <Field
            label={t('login.phone')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            hint={t('web.login.otpHint')}
            required
          />
          <ErrorText error={error} />
          <Button type="submit" loading={busy}>
            {t('login.sendCode')}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-4">
          <p className="text-sm text-ink-soft">{t('login.codeSentTo', { phone: normalized })}</p>
          <Field
            label={t('login.code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            required
          />
          <ErrorText error={error} />
          <Button type="submit" loading={busy}>
            {t('login.verify')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setNormalized(null);
              setCode('');
              setError(null);
            }}
          >
            {t('login.changeNumber')}
          </Button>
        </form>
      )}
    </div>
  );
}
