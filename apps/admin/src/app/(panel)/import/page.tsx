'use client';

import { useMutation } from '@tanstack/react-query';
import type { ImportReport } from '@way2meal/shared';
import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  ErrorText,
  PageHeader,
  TableWrap,
  Textarea,
  td,
  th,
} from '@/components/ui';
import { api } from '@/lib/api';

const SAMPLE =
  'name,phone,address,area,pincode,plan,meals_remaining,start_date,landmark,flavour\nAsha K,9876543210,"12 MG Road, Flat 4",Kakkanad,682030,Lunch Monthly,14,,Near TCS,';

export default function ImportPage() {
  const [csv, setCsv] = useState('');
  const run = useMutation({
    mutationFn: (dryRun: boolean) =>
      api<ImportReport>('/admin/import/customers', { method: 'POST', body: { csv, dryRun } }),
  });
  const report = run.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Import customers"
        description="Bring existing WhatsApp subscribers into the app with their remaining meals. Check first; nothing is saved until you import."
      />
      <Card>
        <div className="flex flex-col gap-3">
          <input
            type="file"
            accept=".csv,text/csv"
            className="text-sm"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) setCsv(await file.text());
            }}
          />
          <Textarea
            rows={8}
            className="font-mono text-xs"
            placeholder={SAMPLE}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
          />
          <p className="text-xs text-zinc-500">
            Columns: name, phone, address, area, pincode, plan (e.g. &quot;Lunch Monthly&quot;),
            meals_remaining. Optional: start_date (YYYY-MM-DD, default the earliest open day),
            landmark, flavour (dinner). Imported plans are recorded as already paid.
          </p>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={!csv.trim() || run.isPending}
              onClick={() => run.mutate(true)}
            >
              Check file
            </Button>
            <Button
              disabled={!report?.dryRun || report.ok === 0 || run.isPending}
              onClick={() => run.mutate(false)}
            >
              Import {report?.dryRun ? report.ok : ''} customers
            </Button>
          </div>
          <ErrorText error={run.error} />
        </div>
      </Card>
      {report && (
        <Card
          title={report.dryRun ? 'Check result' : 'Import result'}
          actions={
            <div className="flex gap-2">
              <Badge tone="green">{report.ok} ok</Badge>
              <Badge tone="red">{report.errors} errors</Badge>
              <Badge>{report.skipped} skipped</Badge>
            </div>
          }
        >
          <TableWrap>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Row</th>
                  <th className={th}>Phone</th>
                  <th className={th}>Result</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.row}>
                    <td className={td}>{r.row}</td>
                    <td className={td}>{r.phone ?? '—'}</td>
                    <td className={td}>
                      <Badge
                        tone={
                          r.status === 'OK' ? 'green' : r.status === 'ERROR' ? 'red' : 'neutral'
                        }
                      >
                        {r.status}
                      </Badge>{' '}
                      {r.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Card>
      )}
    </div>
  );
}
