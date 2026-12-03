'use client';

import { useQuery } from '@tanstack/react-query';
import { type PrepSheet, SLOTS, type Slot, addDays } from '@way2meal/shared';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Badge, Button, Card, ErrorText, Input, Loading, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { todayIst } from '@/lib/dates';
import { SLOT_LABEL } from '@/lib/types';

function Table({ title, rows }: { title: string; rows: { name: string; count: number }[] }) {
  return (
    <Card title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">None.</p>
      ) : (
        <table className="w-full text-left">
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-b border-zinc-100 last:border-0">
                <td className="py-2 text-base">{r.name}</td>
                <td className="py-2 text-right text-xl font-semibold tabular-nums">{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** What to cook for one date and slot. Printable. */
export default function PrepSheetPage() {
  const params = useSearchParams();
  const [date, setDate] = useState(() => params.get('date') ?? todayIst());
  const [slot, setSlot] = useState<Slot>(params.get('slot') === 'DINNER' ? 'DINNER' : 'LUNCH');
  const sheet = useQuery({
    queryKey: ['/admin/prep-sheet', date, slot],
    queryFn: () => api<PrepSheet>(`/admin/prep-sheet?date=${date}&slot=${slot}`),
    refetchInterval: 60_000,
  });

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Prep sheet"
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
              <Button size="sm" variant="secondary" onClick={() => window.print()}>
                Print
              </Button>
            </div>
          }
        />
      </div>
      <h1 className="mb-4 hidden text-2xl font-bold print:block">
        Way2meal — {SLOT_LABEL[slot]} — {date}
      </h1>
      {sheet.isPending ? (
        <Loading />
      ) : sheet.error ? (
        <ErrorText error={sheet.error} />
      ) : (
        <div className="flex flex-col gap-4">
          <Card>
            <div className="flex flex-wrap items-end gap-6">
              <div>
                <p className="text-5xl font-bold tabular-nums">{sheet.data.totalMeals}</p>
                <p className="text-sm text-zinc-500">meals</p>
              </div>
              <p className="text-sm text-zinc-600">
                {sheet.data.fromPlans} from plans · {sheet.data.fromBookings} bookings
              </p>
              {sheet.data.unpaidBookings > 0 && (
                <Badge tone="amber">
                  {sheet.data.unpaidBookings} bookings not paid yet (cancelled automatically at
                  cutoff)
                </Badge>
              )}
              {sheet.data.menuSource === 'OVERRIDE' && <Badge tone="amber">Date special</Badge>}
              {sheet.data.menuSource === null && <Badge tone="red">No menu set</Badge>}
            </div>
          </Card>
          <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
            <Table title="Items" rows={sheet.data.items} />
            {slot === 'DINNER' && <Table title="Chicken flavours" rows={sheet.data.flavours} />}
            <Table title="Extras" rows={sheet.data.addOns} />
          </div>
        </div>
      )}
    </>
  );
}
