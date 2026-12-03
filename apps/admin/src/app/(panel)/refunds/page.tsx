'use client';

import { useQuery } from '@tanstack/react-query';
import { formatPaise } from '@way2meal/shared';
import { Card, ErrorText, Loading, PageHeader, TableWrap, td, th } from '@/components/ui';
import { api } from '@/lib/api';

interface RefundRow {
  id: string;
  amountPaise: number;
  reason: string;
  recordedBy: string | null;
  customer: { name: string | null; phone: string };
  createdAt: string;
}
const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});

export default function RefundsPage() {
  const refunds = useQuery({
    queryKey: ['/admin/refunds'],
    queryFn: () => api<RefundRow[]>('/admin/refunds'),
  });
  return (
    <>
      <PageHeader
        title="Refund log"
        description="Refunds paid back outside the app, as recorded on the Payments page."
      />
      <Card>
        {refunds.isPending ? (
          <Loading />
        ) : refunds.error ? (
          <ErrorText error={refunds.error} />
        ) : refunds.data.length === 0 ? (
          <p className="text-sm text-zinc-500">No refunds recorded.</p>
        ) : (
          <TableWrap>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>When (IST)</th>
                  <th className={th}>Customer</th>
                  <th className={th}>Amount</th>
                  <th className={th}>Reason</th>
                  <th className={th}>Recorded by</th>
                </tr>
              </thead>
              <tbody>
                {refunds.data.map((r) => (
                  <tr key={r.id}>
                    <td className={td}>{time.format(new Date(r.createdAt))}</td>
                    <td className={td}>
                      {r.customer.name ?? 'Unnamed'}{' '}
                      <span className="text-zinc-500">{r.customer.phone}</span>
                    </td>
                    <td className={td}>{formatPaise(r.amountPaise)}</td>
                    <td className={td}>{r.reason}</td>
                    <td className={td}>{r.recordedBy ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </>
  );
}
