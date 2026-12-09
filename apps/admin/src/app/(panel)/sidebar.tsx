'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { authPost } from '@/lib/api';
import { useMe } from '@/lib/me';

type StaffRole = 'ADMIN' | 'KITCHEN' | 'DELIVERY';
const A: StaffRole[] = ['ADMIN'];
const NAV: { href: string; label: string; roles: StaffRole[] }[] = [
  { href: '/', label: 'Dashboard', roles: A },
  { href: '/prep-sheet', label: 'Prep sheet', roles: ['ADMIN', 'KITCHEN'] },
  { href: '/deliveries', label: 'Deliveries', roles: ['ADMIN', 'KITCHEN', 'DELIVERY'] },
  { href: '/payments', label: 'Payments', roles: A },
  { href: '/refunds', label: 'Refund log', roles: A },
  { href: '/customers', label: 'Customers', roles: A },
  { href: '/menu', label: 'Weekly menu', roles: A },
  { href: '/overrides', label: 'Date specials', roles: A },
  { href: '/menu-items', label: 'Menu items', roles: A },
  { href: '/plans', label: 'Plans & pricing', roles: A },
  { href: '/addons', label: 'Add-ons', roles: A },
  { href: '/flavours', label: 'Flavours', roles: A },
  { href: '/holidays', label: 'Holidays', roles: A },
  { href: '/settings', label: 'Settings', roles: A },
  { href: '/staff', label: 'Staff & broadcast', roles: A },
  { href: '/import', label: 'Import customers', roles: A },
  { href: '/otps', label: 'Login codes', roles: A },
];

export function Sidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const me = useMe();
  const role = me.data?.role as StaffRole | undefined;
  const nav = NAV.filter((item) => role && item.roles.includes(role));

  const logout = async () => {
    await authPost('/logout', {}).catch(() => undefined);
    // Full reload on purpose: drops every cached query from the ended session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/login');
  };

  return (
    <aside className="border-b border-zinc-200 bg-white md:sticky md:top-0 md:h-screen md:w-56 md:shrink-0 md:border-b-0 md:border-r">
      <div className="flex items-center justify-between px-4 py-3 md:py-5">
        <Link href="/" aria-label="Way2meal home">
          <Image src="/logo.png" alt="Way2meal" width={128} height={52} priority />
        </Link>
        <button
          className="rounded-md px-2 py-1 text-sm md:hidden"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? 'Close' : 'Menu'}
        </button>
      </div>
      <nav className={`${open ? 'block' : 'hidden'} px-2 pb-3 md:block`}>
        {nav.map((item) => {
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={`block rounded-md px-3 py-2 text-sm ${active ? 'bg-emerald-50 font-medium text-emerald-800' : 'text-zinc-700 hover:bg-zinc-100'}`}
            >
              {item.label}
            </Link>
          );
        })}
        <button
          onClick={logout}
          className="mt-2 block w-full rounded-md px-3 py-2 text-left text-sm text-zinc-500 hover:bg-zinc-100"
        >
          Sign out
        </button>
      </nav>
    </aside>
  );
}
