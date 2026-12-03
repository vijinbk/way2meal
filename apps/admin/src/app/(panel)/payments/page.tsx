'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatPaise, rupeesToPaise } from '@way2meal/shared';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  ConfirmButton,
  ErrorText,
  Input,
  Loading,
  PageHeader,
} from '@/components/ui';
import { api } from '@/lib/api';

interface AdminPayment {
  id: string;
  subscriptionId: string | null;
  orderId: string | null;
  amountPaise: number;
  method: 'UPI_MANUAL' | 'CASH' | 'RAZORPAY';
  status: 'PENDING' | 'SUBMITTED' | 'PAID' | 'REJECTED' | 'REFUNDED';
  utr: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  customer: { id: string; name: string | null; phone: string };
  title: string;
  plan: { name: string; slot: string } | null;
  subscriptionStatus: string | null;
  order: { kind: string; status: string; date: string | null; slot: string | null } | null;
  refundDuePaise: number;
  screenshotUrl: string | null;
  notes: string | null;
}

const FILTERS = [
  { value: 'OPEN', label: 'To review' },
  { value: 'PAID', label: 'Paid' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'REFUND_DUE', label: 'Refund due' },
] as const;

const SLOT_WORD: Record<string, string> = { LUNCH: 'lunch', DINNER: 'dinner' };

const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const STATUS_TONE = {
  PENDING: 'neutral',
  SUBMITTED: 'amber',
  PAID: 'green',
  REJECTED: 'red',
  REFUNDED: 'neutral',
} as const;
const STATUS_LABEL = {
  PENDING: 'Not paid yet',
  SUBMITTED: 'UTR submitted',
  PAID: 'Paid',
  REJECTED: 'Rejected',
  REFUNDED: 'Refunded',
};

/** Records a refund paid back outside the app (Phase 1). */
function RefundForm({ p }: { p: AdminPayment }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(p.refundDuePaise > 0);
  const [amount, setAmount] = useState(
    p.refundDuePaise > 0 ? (p.refundDuePaise / 100).toString() : '',
  );
  const [reason, setReason] = useState(p.refundDuePaise > 0 ? 'Order cancelled' : '');
  const [formError, setFormError] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: (amountPaise: number) =>
      api('/admin/refunds', { method: 'POST', body: { paymentId: p.id, amountPaise, reason } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['/admin/payments'] });
      setOpen(false);
    },
  });
  if (!open) {
    return (
      <div className="mt-3 border-t border-zinc-100 pt-3">
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Record a refund…
        </Button>
      </div>
    );
  }
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        setFormError(null);
        try {
          save.mutate(rupeesToPaise(amount));
        } catch {
          setFormError(new Error('Enter the amount in rupees, e.g. 189 or 41.50'));
        }
      }}
    >
      <Input
        className="w-28"
        inputMode="decimal"
        placeholder="₹"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Input
        className="max-w-xs flex-1"
        placeholder="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button type="submit" size="sm" disabled={!amount || !reason.trim() || save.isPending}>
        Record refund
      </Button>
      <p className="w-full text-xs text-zinc-500">
        Pay the customer back by UPI or cash first; this only records it.
      </p>
      <ErrorText error={formError ?? save.error} />
    </form>
  );
}

function PaymentCard({ p }: { p: AdminPayment }) {
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['/admin/payments'] });
    setRejecting(false);
  };
  const approve = useMutation({
    mutationFn: () => api(`/admin/payments/${p.id}/approve`, { method: 'POST' }),
    onSuccess: done,
  });
  const reject = useMutation({
    mutationFn: () => api(`/admin/payments/${p.id}/reject`, { method: 'POST', body: { reason } }),
    onSuccess: done,
  });
  const cash = useMutation({
    mutationFn: () =>
      api('/admin/payments/cash', {
        method: 'POST',
        body: p.subscriptionId ? { subscriptionId: p.subscriptionId } : { orderId: p.orderId },
      }),
    onSuccess: done,
  });
  const busy = approve.isPending || reject.isPending || cash.isPending;
  const open = p.status === 'PENDING' || p.status === 'SUBMITTED';

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="font-semibold">
            {p.customer.name ?? 'Unnamed customer'}{' '}
            <span className="font-normal text-zinc-500">{p.customer.phone}</span>
          </p>
          <p className="text-sm text-zinc-700">
            {p.title}
            {p.order?.date &&
              ` for ${SLOT_WORD[p.order.slot ?? ''] ?? ''} on ${p.order.date}`} ·{' '}
            <span className="font-medium">{formatPaise(p.amountPaise)}</span>
            {p.method === 'CASH' && ' · cash'}
          </p>
          {p.order?.status === 'CANCELLED' && (
            <Badge tone="red">Customer cancelled this order</Badge>
          )}
          {p.refundDuePaise > 0 && (
            <p className="text-sm font-medium text-red-700">
              Refund due: {formatPaise(p.refundDuePaise)}. Pay it back and record it (refund log
              arrives in M5).
            </p>
          )}
          {p.utr && (
            <p className="text-sm">
              UTR <span className="font-mono tracking-wide">{p.utr}</span>
              {p.submittedAt && (
                <span className="text-zinc-500">
                  {' '}
                  · submitted {time.format(new Date(p.submittedAt))}
                </span>
              )}
            </p>
          )}
          {!p.utr && open && (
            <p className="text-sm text-zinc-500">
              Created {time.format(new Date(p.createdAt))} · customer hasn&apos;t submitted a UTR
            </p>
          )}
          {p.rejectionReason && (
            <p className="text-sm text-red-700">Rejected: {p.rejectionReason}</p>
          )}
          {p.notes && <p className="text-sm text-zinc-600">Note: {p.notes}</p>}
          {p.screenshotUrl && (
            <a
              href={p.screenshotUrl}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium text-emerald-700 underline"
            >
              View screenshot
            </a>
          )}
        </div>
        <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
      </div>

      {open && (
        <div className="mt-4 flex flex-col gap-3 border-t border-zinc-100 pt-3">
          {p.subscriptionStatus === 'CANCELLED' && (
            <Badge tone="red">Customer cancelled this plan</Badge>
          )}
          {rejecting ? (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (reason.trim()) reject.mutate();
              }}
            >
              <Input
                className="max-w-sm flex-1"
                autoFocus
                placeholder="Reason shown to the customer"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button type="submit" variant="danger" disabled={!reason.trim() || busy}>
                Reject
              </Button>
              <Button type="button" variant="secondary" onClick={() => setRejecting(false)}>
                Cancel
              </Button>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              {p.status === 'SUBMITTED' && (
                <ConfirmButton disabled={busy} onConfirm={() => approve.mutate()}>
                  {p.subscriptionId ? 'Approve & activate plan' : 'Approve & confirm order'}
                </ConfirmButton>
              )}
              {(p.subscriptionId || p.order?.status === 'PENDING_PAYMENT') && (
                <ConfirmButton disabled={busy} onConfirm={() => cash.mutate()}>
                  Received in cash
                </ConfirmButton>
              )}
              {p.status === 'SUBMITTED' && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setRejecting(true)}
                >
                  Reject…
                </Button>
              )}
            </div>
          )}
          <p className="text-xs text-zinc-500">
            Check the amount and UTR in your bank or UPI app before approving. Approval schedules
            the customer&apos;s meals.
          </p>
          <ErrorText error={approve.error ?? reject.error ?? cash.error} />
        </div>
      )}
      {p.status === 'PAID' && p.amountPaise > 0 && <RefundForm p={p} />}
    </Card>
  );
}

export default function PaymentsPage() {
  const params = useSearchParams();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>(
    FILTERS.find((f) => f.value === params.get('filter'))?.value ?? 'OPEN',
  );
  const payments = useQuery({
    queryKey: ['/admin/payments', filter],
    queryFn: () => api<AdminPayment[]>(`/admin/payments?status=${filter}`),
    refetchInterval: filter === 'OPEN' ? 30_000 : false,
  });

  return (
    <>
      <PageHeader
        title="Payments"
        description="Customers pay by UPI or cash outside the app. Verify each payment, then approve it to activate the plan."
      />
      <div className="mb-4 flex gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.value}
            size="sm"
            variant={filter === f.value ? 'primary' : 'secondary'}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </Button>
        ))}
      </div>
      {payments.isPending ? (
        <Loading />
      ) : payments.error ? (
        <ErrorText error={payments.error} />
      ) : payments.data.length === 0 ? (
        <Card>
          <p className="text-sm text-zinc-500">
            {filter === 'OPEN' ? 'Nothing to review.' : 'No payments here yet.'}
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {payments.data.map((p) => (
            <PaymentCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </>
  );
}
