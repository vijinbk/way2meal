'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type DeliveryView,
  type PaymentView,
  type SubscriptionView,
  formatPaise,
} from '@way2meal/shared';
import { useParams } from 'next/navigation';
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
  TableWrap,
  Textarea,
  td,
  th,
} from '@/components/ui';
import { api } from '@/lib/api';
import { SLOT_LABEL } from '@/lib/types';

interface CustomerDetail {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
  dietaryNote: string | null;
  notes: string | null;
  joinedAt: string;
  addresses: {
    id: string;
    label: string;
    line1: string;
    area: string;
    pincode: string;
    isDefault: boolean;
  }[];
  subscriptions: SubscriptionView[];
  orders: {
    id: string;
    kind: string;
    status: string;
    plan: string | null;
    totalPaise: number;
    createdAt: string;
  }[];
  payments: (PaymentView & { refundedPaise: number })[];
  deliveries: DeliveryView[];
}

/** A small "reason + number" action form (grant credits, extend days). */
function PlanAction({
  label,
  unit,
  path,
  field,
  onDone,
}: {
  label: string;
  unit: string;
  path: string;
  field: 'credits' | 'days';
  onDone: () => void;
}) {
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const run = useMutation({
    mutationFn: () => api(path, { method: 'POST', body: { [field]: Number(value), reason } }),
    onSuccess: () => {
      setValue('');
      setReason('');
      onDone();
    },
  });
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run.mutate();
      }}
    >
      <Input
        className="w-20"
        inputMode="numeric"
        placeholder={unit}
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
      />
      <Input
        className="max-w-xs flex-1"
        placeholder="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        disabled={!value || !reason.trim() || run.isPending}
      >
        {label}
      </Button>
      <ErrorText error={run.error} />
    </form>
  );
}

function PlanCard({ s, onDone }: { s: SubscriptionView; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const cancel = useMutation({
    mutationFn: () =>
      api<{ unusedMeals: number; suggestedRefundPaise: number }>(
        `/admin/subscriptions/${s.id}/cancel`,
        { method: 'POST', body: { reason } },
      ),
    onSuccess: onDone,
  });
  const active = s.status === 'ACTIVE';
  return (
    <Card
      title={
        <span>
          {s.plan.name}{' '}
          <Badge tone={active ? 'green' : 'neutral'}>
            {s.status.replace('_', ' ').toLowerCase()}
          </Badge>
        </span>
      }
    >
      <p className="text-sm text-zinc-700">
        {s.mealsRemaining} meals left · {s.mealsDelivered} delivered · skips {s.skipsUsed}/
        {s.maxSkips} · {s.startDate} → {s.endDate ?? '—'} · valid until {s.validUntil}
        {s.extraCredits > 0 && ` · ${s.extraCredits} extra credits`}
      </p>
      {active && (
        <div className="mt-3 flex flex-col gap-2">
          <PlanAction
            label="Grant meals"
            unit="meals"
            field="credits"
            path={`/admin/subscriptions/${s.id}/grant-credit`}
            onDone={onDone}
          />
          <PlanAction
            label="Extend validity"
            unit="days"
            field="days"
            path={`/admin/subscriptions/${s.id}/extend`}
            onDone={onDone}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="max-w-xs flex-1"
              placeholder="Reason for cancelling"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <ConfirmButton
              disabled={!reason.trim() || cancel.isPending}
              onConfirm={() => cancel.mutate()}
            >
              Cancel plan
            </ConfirmButton>
          </div>
          {cancel.data && (
            <p className="text-sm text-amber-800">
              Cancelled. {cancel.data.unusedMeals} meals unused (about{' '}
              {formatPaise(cancel.data.suggestedRefundPaise)}). Record any refund on the Payments
              page.
            </p>
          )}
          <ErrorText error={cancel.error} />
        </div>
      )}
    </Card>
  );
}

function MealRow({ d, onDone }: { d: DeliveryView; onDone: () => void }) {
  const act = useMutation({
    mutationFn: (action: 'skip' | 'unskip' | 'recredit') =>
      api(`/admin/deliveries/${d.id}/${action}`, {
        method: 'POST',
        body: action === 'recredit' ? { reason: 'Missed delivery' } : undefined,
      }),
    onSuccess: onDone,
  });
  return (
    <tr>
      <td className={td}>{d.date}</td>
      <td className={td}>{SLOT_LABEL[d.slot]}</td>
      <td className={td}>
        <Badge
          tone={d.status === 'MISSED' ? 'red' : d.status === 'DELIVERED' ? 'green' : 'neutral'}
        >
          {d.status.replaceAll('_', ' ').toLowerCase()}
        </Badge>
        {d.isCarryForward && <span className="ml-1 text-xs text-zinc-500">carried</span>}
      </td>
      <td className={td}>{d.subscriptionId ? 'Plan' : 'Booking'}</td>
      <td className={`${td} whitespace-nowrap text-right`}>
        {d.subscriptionId && d.status === 'SCHEDULED' && (
          <Button
            size="sm"
            variant="ghost"
            disabled={act.isPending}
            onClick={() => act.mutate('skip')}
          >
            Skip
          </Button>
        )}
        {d.subscriptionId && d.status === 'SKIPPED' && (
          <Button
            size="sm"
            variant="ghost"
            disabled={act.isPending}
            onClick={() => act.mutate('unskip')}
          >
            Unskip
          </Button>
        )}
        {d.subscriptionId && d.status === 'MISSED' && (
          <ConfirmButton disabled={act.isPending} onConfirm={() => act.mutate('recredit')}>
            Re-credit
          </ConfirmButton>
        )}
        <ErrorText error={act.error} />
      </td>
    </tr>
  );
}

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const customer = useQuery({
    queryKey: ['/admin/customers', id],
    queryFn: () => api<CustomerDetail>(`/admin/customers/${id}`),
  });
  const [notes, setNotes] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['/admin/customers', id] });
  const saveNotes = useMutation({
    mutationFn: () =>
      api(`/admin/customers/${id}`, { method: 'PATCH', body: { notes: notes?.trim() || null } }),
    onSuccess: () => {
      setNotes(null);
      refresh();
    },
  });

  if (customer.isPending) return <Loading />;
  if (customer.error) return <ErrorText error={customer.error} />;
  const c = customer.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={c.name ?? 'Unnamed customer'}
        description={`${c.phone}${c.email ? ` · ${c.email}` : ''} · joined ${c.joinedAt.slice(0, 10)}`}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Addresses">
          {c.addresses.map((a) => (
            <p key={a.id} className="text-sm">
              <span className="font-medium">{a.label}</span> {a.isDefault && <Badge>default</Badge>}{' '}
              — {a.line1}, {a.area} {a.pincode}
            </p>
          ))}
          {c.dietaryNote && <p className="mt-2 text-sm text-amber-800">Diet: {c.dietaryNote}</p>}
        </Card>
        <Card title="Kitchen notes">
          <Textarea
            value={notes ?? c.notes ?? ''}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Private notes for the kitchen"
          />
          <div className="mt-2">
            <Button
              size="sm"
              disabled={notes === null || saveNotes.isPending}
              onClick={() => saveNotes.mutate()}
            >
              Save notes
            </Button>
          </div>
          <ErrorText error={saveNotes.error} />
        </Card>
      </div>

      {c.subscriptions.map((s) => (
        <PlanCard key={s.id} s={s} onDone={refresh} />
      ))}

      <Card title="Meals (last 2 weeks and upcoming)">
        <TableWrap>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Date</th>
                <th className={th}>Meal</th>
                <th className={th}>Status</th>
                <th className={th}>From</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {c.deliveries.map((d) => (
                <MealRow key={d.id} d={d} onDone={refresh} />
              ))}
            </tbody>
          </table>
        </TableWrap>
        <p className="mt-2 text-xs text-zinc-500">
          Admin skips ignore the cutoff but still count towards the plan&apos;s skip limit.
        </p>
      </Card>

      <Card title="Payments">
        <ul className="divide-y divide-zinc-100 text-sm">
          {c.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                {formatPaise(p.amountPaise)} · {p.method === 'CASH' ? 'cash' : 'UPI'}{' '}
                {p.utr && <span className="font-mono">{p.utr}</span>}
                {p.refundedPaise > 0 && (
                  <span className="text-red-700"> · refunded {formatPaise(p.refundedPaise)}</span>
                )}
              </span>
              <Badge
                tone={p.status === 'PAID' ? 'green' : p.status === 'REJECTED' ? 'red' : 'neutral'}
              >
                {p.status.toLowerCase()}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
