'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { broadcastSchema, staffUpsertSchema } from '@way2meal/shared';
import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  ConfirmButton,
  ErrorText,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui';
import { api } from '@/lib/api';

interface StaffMember {
  id: string;
  name: string | null;
  phone: string;
  role: 'ADMIN' | 'KITCHEN' | 'DELIVERY';
}
const ROLE_LABEL = { ADMIN: 'Admin', KITCHEN: 'Kitchen', DELIVERY: 'Delivery' } as const;

function StaffSection() {
  const qc = useQueryClient();
  const staff = useQuery({
    queryKey: ['/admin/staff'],
    queryFn: () => api<StaffMember[]>('/admin/staff'),
  });
  const [form, setForm] = useState({ phone: '', name: '', role: 'KITCHEN' });
  const [formError, setFormError] = useState<unknown>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['/admin/staff'] });
  const save = useMutation({
    mutationFn: (body: unknown) => api('/admin/staff', { method: 'PUT', body }),
    onSuccess: () => {
      setForm({ phone: '', name: '', role: 'KITCHEN' });
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/staff/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  return (
    <Card title="Staff">
      {staff.isPending ? (
        <Loading />
      ) : staff.error ? (
        <ErrorText error={staff.error} />
      ) : (
        <ul className="mb-4 divide-y divide-zinc-100">
          {staff.data.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <span>
                <span className="font-medium">{s.name ?? 'Unnamed'}</span>{' '}
                <span className="text-zinc-500">{s.phone}</span> <Badge>{ROLE_LABEL[s.role]}</Badge>
              </span>
              <ConfirmButton disabled={remove.isPending} onConfirm={() => remove.mutate(s.id)}>
                Remove access
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <ErrorText error={remove.error} />
      <form
        className="grid gap-3 sm:grid-cols-4 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setFormError(null);
          const parsed = staffUpsertSchema.safeParse(form);
          if (!parsed.success)
            return setFormError(new Error(parsed.error.issues.map((i) => i.message).join('; ')));
          save.mutate(parsed.data);
        }}
      >
        <Field label="Phone">
          <Input
            inputMode="tel"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </Field>
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Role">
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="KITCHEN">Kitchen (prep sheet, deliveries)</option>
            <option value="DELIVERY">Delivery (own deliveries)</option>
            <option value="ADMIN">Admin (everything)</option>
          </Select>
        </Field>
        <Button type="submit" disabled={save.isPending}>
          Add / update
        </Button>
      </form>
      <p className="mt-2 text-xs text-zinc-500">
        Staff sign in to this panel with their phone and a login code. A role change ends their
        current sessions.
      </p>
      <ErrorText error={formError ?? save.error} />
    </Card>
  );
}

function BroadcastSection() {
  const [form, setForm] = useState({ title: '', body: '', audience: 'ACTIVE_SUBSCRIBERS' });
  const [formError, setFormError] = useState<unknown>(null);
  const send = useMutation({
    mutationFn: (body: unknown) =>
      api<{ recipients: number }>('/admin/broadcast', { method: 'POST', body }),
    onSuccess: () => setForm({ title: '', body: '', audience: form.audience }),
  });
  return (
    <Card title="Send a notice to customers">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setFormError(null);
          const parsed = broadcastSchema.safeParse(form);
          if (!parsed.success)
            return setFormError(
              new Error(
                parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
              ),
            );
          send.mutate(parsed.data);
        }}
      >
        <Field label="Title">
          <Input
            maxLength={80}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <Field label="Message">
          <Textarea
            maxLength={500}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
        </Field>
        <Field label="Send to">
          <Select
            value={form.audience}
            onChange={(e) => setForm({ ...form, audience: e.target.value })}
          >
            <option value="ACTIVE_SUBSCRIBERS">Active subscribers</option>
            <option value="ALL">All customers</option>
          </Select>
        </Field>
        <ErrorText error={formError ?? send.error} />
        {send.data && (
          <p className="text-sm text-emerald-800">Sent to {send.data.recipients} customers.</p>
        )}
        <div>
          <Button type="submit" disabled={send.isPending}>
            Send
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default function StaffPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Staff & broadcast" />
      <StaffSection />
      <BroadcastSection />
    </div>
  );
}
