'use client';

import { useMutation } from '@tanstack/react-query';
import {
  UPLOAD_CONTENT_TYPES,
  type UploadTicket,
  formatPaise,
  paymentSubmitSchema,
} from '@way2meal/shared';
import { useParams, useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  ErrorState,
  ErrorText,
  Field,
  Loading,
  Muted,
  buttonClass,
} from '@/components/ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { useInvalidateMeals, usePayment } from '@/lib/queries';

type AllowedType = (typeof UPLOAD_CONTENT_TYPES)[number];

/** Uploads the chosen image straight to storage with a presigned POST and returns its key. */
async function uploadScreenshot(file: File): Promise<string> {
  const contentType: AllowedType = (UPLOAD_CONTENT_TYPES as readonly string[]).includes(file.type)
    ? (file.type as AllowedType)
    : 'image/jpeg';
  const ticket = await api<UploadTicket>('/uploads', {
    method: 'POST',
    body: { purpose: 'PAYMENT_SCREENSHOT', contentType },
  });
  if (file.size > ticket.maxBytes)
    throw new Error('That image is too large. Please choose a smaller one.');
  const form = new FormData();
  for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value);
  form.append('file', file);
  const res = await fetch(ticket.url, { method: 'POST', body: form }).catch(() => null);
  if (!res?.ok) throw new Error(t('pay.uploadFailed'));
  return ticket.key;
}

/** QR code for the UPI link (amount and note filled in), drawn in the browser. */
function UpiQr({ uri, fallbackUrl }: { uri: string; fallbackUrl: string | null }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(uri, { margin: 1, width: 440, color: { dark: '#2b2110', light: '#ffffff' } })
      .then((url) => live && setSrc(url))
      .catch(() => live && setSrc(fallbackUrl));
    return () => {
      live = false;
    };
  }, [uri, fallbackUrl]);
  if (!src) return <div className="mx-auto size-52 animate-pulse rounded-2xl bg-line" />;
  // A data: URL drawn in the browser, so next/image has nothing to optimise.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={t('web.pay.qrAlt')}
      className="mx-auto size-52 rounded-2xl border-2 border-ink"
    />
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      className="min-h-9 px-3 py-1 text-sm"
      onClick={() =>
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        })
      }
    >
      {copied ? 'Copied ✓' : 'Copy'}
    </Button>
  );
}

/** Pay one payment: for a plan, a booking or extras. The route param is the payment id. */
export default function PayPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const detail = usePayment(id);
  const invalidate = useInvalidateMeals();
  const fileInput = useRef<HTMLInputElement>(null);
  const [utr, setUtr] = useState('');
  const [screenshotKey, setScreenshotKey] = useState<string | null>(null);
  const [formError, setFormError] = useState<unknown>(null);

  const attach = useMutation({
    mutationFn: (file: File) => uploadScreenshot(file),
    onSuccess: (key) => setScreenshotKey(key),
  });
  const submit = useMutation({
    mutationFn: () =>
      api(`/payments/${id}/submit`, { method: 'POST', body: { utr: utr.trim(), screenshotKey } }),
    onSuccess: () => invalidate(),
  });
  const cancel = useMutation({
    mutationFn: () => {
      const purpose = detail.data!.purpose;
      return purpose.type === 'SUBSCRIPTION'
        ? api(`/subscriptions/${purpose.id}/cancel`, { method: 'POST' })
        : api(`/orders/${purpose.id}/cancel`, { method: 'POST' });
    },
    onSuccess: async () => {
      await invalidate();
      router.push(detail.data?.purpose.type === 'SUBSCRIPTION' ? '/app/plan' : '/app/orders');
    },
  });

  if (detail.isPending) return <Loading />;
  if (detail.error)
    return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;

  const { payment, instructions, purpose } = detail.data;
  const header = (
    <div className="flex flex-col gap-1 rounded-3xl border-2 border-ink bg-sun p-5 shadow-sticker">
      <span className="text-sm font-semibold">{t('pay.amount')}</span>
      <span className="font-display text-5xl font-extrabold">
        {formatPaise(payment.amountPaise)}
      </span>
      <span className="font-medium">{purpose.title}</span>
    </div>
  );
  const after = purpose.type === 'SUBSCRIPTION' ? '/app/plan' : '/app/orders';

  if (payment.status === 'PAID') {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <Card className="items-start">
          <Badge tone="leaf">{t('orders.status.CONFIRMED')}</Badge>
          <ButtonLink href={after} variant="secondary">
            {purpose.type === 'SUBSCRIPTION' ? t('tabs.plan') : t('tabs.orders')}
          </ButtonLink>
        </Card>
      </div>
    );
  }
  if (payment.status === 'SUBMITTED') {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <Card className="items-start">
          <Badge tone="amber">{t('myplan.checking')}</Badge>
          <p>{t('pay.submitted')}</p>
          <Muted>UTR {payment.utr}</Muted>
          <ButtonLink href={after} variant="secondary">
            {purpose.type === 'SUBSCRIPTION' ? t('tabs.plan') : t('tabs.orders')}
          </ButtonLink>
        </Card>
      </div>
    );
  }

  const cancelled = purpose.status === 'CANCELLED';
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = paymentSubmitSchema.safeParse({ utr, screenshotKey });
    if (!parsed.success) return setFormError(new Error(parsed.error.issues[0]?.message));
    submit.mutate();
  };

  return (
    <div className="flex flex-col gap-5">
      {payment.status === 'REJECTED' && payment.rejectionReason && !cancelled && (
        <ErrorText error={new Error(t('pay.rejected', { reason: payment.rejectionReason }))} />
      )}
      {header}

      {cancelled ? (
        <Card>
          <Badge>{t('orders.status.CANCELLED')}</Badge>
        </Card>
      ) : (
        <>
          {instructions ? (
            <Card className="gap-4">
              <div className="flex flex-col gap-1">
                <span className="text-sm text-ink-soft">{t('pay.upiId')}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="select-all break-all font-display text-xl font-bold">
                    {instructions.vpa}
                  </span>
                  <CopyButton value={instructions.vpa} />
                </div>
                <span className="text-sm text-ink-soft">{instructions.payeeName}</span>
              </div>
              <UpiQr uri={instructions.upiUri} fallbackUrl={instructions.qrImageUrl} />
              <a href={instructions.upiUri} className={buttonClass('primary', 'w-full')}>
                {t('pay.openUpi')}
              </a>
              <Muted className="text-center">{t('web.pay.mobileOnly')}</Muted>
            </Card>
          ) : (
            <Card>
              <Muted>{t('pay.noUpi')}</Muted>
            </Card>
          )}

          {instructions && (
            <form onSubmit={onSubmit} className="flex flex-col gap-4">
              <Field
                label={t('pay.utr')}
                hint={t('pay.utrHint')}
                placeholder="612345678901"
                inputMode="numeric"
                autoComplete="off"
                value={utr}
                onChange={(e) => setUtr(e.target.value)}
                required
              />
              <input
                ref={fileInput}
                type="file"
                accept={UPLOAD_CONTENT_TYPES.join(',')}
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) attach.mutate(file);
                  e.target.value = '';
                }}
              />
              <Button
                variant="secondary"
                className="w-fit"
                loading={attach.isPending}
                onClick={() => fileInput.current?.click()}
              >
                {screenshotKey ? t('pay.screenshotAttached') : t('pay.screenshot')}
              </Button>
              <ErrorText error={attach.error} />
              <ErrorText error={formError ?? submit.error} />
              <Button type="submit" loading={submit.isPending}>
                {t('pay.submit')}
              </Button>
            </form>
          )}

          <ErrorText error={cancel.error} />
          <Button
            variant="ghost"
            className="w-fit"
            loading={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {purpose.type === 'SUBSCRIPTION' ? t('pay.cancelPlan') : t('orders.cancelBooking')}
          </Button>
        </>
      )}
    </div>
  );
}
