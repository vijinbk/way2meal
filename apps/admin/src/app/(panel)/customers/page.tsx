'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Card, ErrorText, Input, Loading, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';

interface CustomerRow {
  id: string;
  name: string | null;
  phone: string;
  joinedAt: string;
  activePlans: string[];
}

export default function CustomersPage() {
  const [q, setQ] = useState('');
  const list = useQuery({
    queryKey: ['/admin/customers', q],
    queryFn: () => api<CustomerRow[]>(`/admin/customers?q=${encodeURIComponent(q)}`),
    placeholderData: (prev) => prev,
  });
  return (
    <>
      <PageHeader title="Customers" description="Search by name or phone number." />
      <Input
        className="mb-4 max-w-md"
        placeholder="Search…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
      />
      {list.isPending ? (
        <Loading />
      ) : list.error ? (
        <ErrorText error={list.error} />
      ) : (
        <Card>
          {list.data.length === 0 ? (
            <p className="text-sm text-zinc-500">No customers found.</p>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {list.data.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/customers/${c.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-zinc-50"
                  >
                    <span>
                      <span className="font-medium">{c.name ?? 'Unnamed'}</span>{' '}
                      <span className="text-zinc-500">{c.phone}</span>
                    </span>
                    <span className="flex gap-1">
                      {c.activePlans.map((p) => (
                        <Badge key={p} tone="green">
                          {p}
                        </Badge>
                      ))}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
