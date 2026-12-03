'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type AdminDeliveryRow, SLOTS, type Slot, addDays } from '@way2meal/shared';
import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Input,
  Loading,
  PageHeader,
  Select,
} from '@/components/ui';
import { api } from '@/lib/api';
import { todayIst } from '@/lib/dates';
import { useMe } from '@/lib/me';
import { SLOT_LABEL } from '@/lib/types';

interface StaffMember {
  id: string;
  name: string | null;
  role: string;
}

const NEXT: Record<string, { status: string; label: string; roles: string[] }[]> = {
  SCHEDULED: [{ status: 'PREPARING', label: 'Preparing', roles: ['ADMIN', 'KITCHEN'] }],
  PREPARING: [
    {
      status: 'OUT_FOR_DELIVERY',
      label: 'Out for delivery',
      roles: ['ADMIN', 'KITCHEN', 'DELIVERY'],
    },
  ],
  OUT_FOR_DELIVERY: [
    { status: 'DELIVERED', label: 'Delivered', roles: ['ADMIN', 'KITCHEN', 'DELIVERY'] },
    { status: 'MISSED', label: 'Missed', roles: ['ADMIN', 'KITCHEN', 'DELIVERY'] },
  ],
};
const TONE: Record<string, 'neutral' | 'green' | 'amber' | 'red'> = {
  SCHEDULED: 'neutral',
  SKIPPED: 'neutral',
  PREPARING: 'amber',
  OUT_FOR_DELIVERY: 'amber',
  DELIVERED: 'green',
  MISSED: 'red',
};

function DeliveryCard({
  d,
  role,
  riders,
  onChange,
}: {
  d: AdminDeliveryRow;
  role: string;
  riders: StaffMember[];
  onChange: () => void;
}) {
  const update = useMutation({
    mutationFn: (body: object) => api(`/admin/deliveries/${d.id}`, { method: 'PATCH', body }),
    onSuccess: onChange,
  });
  const a = d.address;
  const map =
    a.lat != null && a.lng != null
      ? `https://maps.google.com/?q=${a.lat},${a.lng}`
      : `https://maps.google.com/?q=${encodeURIComponent(`${a.line1}, ${a.area} ${a.pincode}`)}`;

  return (
    <Card className={d.status === 'SKIPPED' ? 'opacity-50' : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <p className="font-semibold">
            {d.customer.name ?? 'Unnamed'}{' '}
            <a className="font-normal text-emerald-700 underline" href={`tel:${d.customer.phone}`}>
              {d.customer.phone}
            </a>
          </p>
          <p className="text-sm">
            {[a.line1, a.line2].filter(Boolean).join(', ')}
            {a.landmark && <span className="text-zinc-500"> · near {a.landmark}</span>}
          </p>
          <p className="text-sm text-zinc-600">
            {a.area} {a.pincode} ·{' '}
            <a className="text-emerald-700 underline" href={map} target="_blank" rel="noreferrer">
              Map
            </a>
          </p>
          {d.flavour && <p className="text-sm">Flavour: {d.flavour}</p>}
          {d.addOns.length > 0 && <p className="text-sm">Extras: {d.addOns.join(', ')}</p>}
          {d.note && <p className="text-sm text-amber-800">Note: {d.note}</p>}
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge tone={TONE[d.status] ?? 'neutral'}>
            {d.status.replaceAll('_', ' ').toLowerCase()}
          </Badge>
          <Badge>{d.source === 'PLAN' ? 'Plan' : 'Booking'}</Badge>
          {d.unpaid && <Badge tone="amber">Unpaid</Badge>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3">
        {(NEXT[d.status] ?? [])
          .filter((n) => n.roles.includes(role))
          .map((n) => (
            <Button
              key={n.status}
              size="sm"
              variant={n.status === 'MISSED' ? 'secondary' : 'primary'}
              disabled={update.isPending}
              onClick={() => update.mutate({ status: n.status })}
            >
              {n.label}
            </Button>
          ))}
        {role !== 'DELIVERY' && d.status !== 'SKIPPED' && (
          <Select
            className="ml-auto w-48"
            value={d.assignedTo?.id ?? ''}
            onChange={(e) => update.mutate({ assignedToId: e.target.value || null })}
          >
            <option value="">Unassigned</option>
            {riders.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name ?? r.id}
              </option>
            ))}
          </Select>
        )}
      </div>
      <ErrorText error={update.error} />
    </Card>
  );
}

export default function DeliveriesPage() {
  const qc = useQueryClient();
  const me = useMe();
  const role = me.data?.role ?? 'DELIVERY';
  const [date, setDate] = useState(todayIst);
  const [slot, setSlot] = useState<Slot>('LUNCH');
  const [area, setArea] = useState('');
  const query = `date=${date}&slot=${slot}${area ? `&area=${encodeURIComponent(area)}` : ''}`;
  const list = useQuery({
    queryKey: ['/admin/deliveries', query],
    queryFn: () => api<AdminDeliveryRow[]>(`/admin/deliveries?${query}`),
    refetchInterval: 30_000,
  });
  const staff = useQuery({
    queryKey: ['/admin/staff'],
    queryFn: () => api<StaffMember[]>('/admin/staff'),
    enabled: role !== 'DELIVERY',
  });
  const areas = useQuery({
    queryKey: ['/admin/settings'],
    queryFn: () => api<{ deliveryAreas: { name: string }[] }>('/admin/settings'),
    enabled: role === 'ADMIN',
  });
  const riders = (staff.data ?? []).filter((s) => s.role === 'DELIVERY' || s.role === 'ADMIN');
  const active = (list.data ?? []).filter((d) => d.status !== 'SKIPPED');

  return (
    <>
      <PageHeader
        title={role === 'DELIVERY' ? 'My deliveries' : 'Deliveries'}
        description={
          list.data
            ? `${active.length} to deliver · ${active.filter((d) => d.status === 'DELIVERED').length} delivered`
            : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setDate(addDays(date, -1))}>
              ←
            </Button>
            <Input
              type="date"
              className="w-40"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
            <Button size="sm" variant="secondary" onClick={() => setDate(addDays(date, 1))}>
              →
            </Button>
            {SLOTS.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={s === slot ? 'primary' : 'secondary'}
                onClick={() => setSlot(s)}
              >
                {SLOT_LABEL[s]}
              </Button>
            ))}
            {role === 'ADMIN' && (
              <Select className="w-40" value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">All areas</option>
                {areas.data?.deliveryAreas.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </Select>
            )}
            {role !== 'DELIVERY' && (
              <a
                className="text-sm font-medium text-emerald-700 underline"
                href={`/api/v1/admin/deliveries/export?${query}`}
                download={`deliveries-${date}-${slot.toLowerCase()}.csv`}
              >
                Export CSV
              </a>
            )}
          </div>
        }
      />
      {list.isPending ? (
        <Loading />
      ) : list.error ? (
        <ErrorText error={list.error} />
      ) : list.data.length === 0 ? (
        <Card>
          <p className="text-sm text-zinc-500">No deliveries.</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {list.data.map((d) => (
            <DeliveryCard
              key={d.id}
              d={d}
              role={role}
              riders={riders}
              onChange={() => void qc.invalidateQueries({ queryKey: ['/admin/deliveries'] })}
            />
          ))}
        </div>
      )}
    </>
  );
}
