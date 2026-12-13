'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { ErrorState, Loading, cx } from '@/components/ui';
import { type MessageKey, t } from '@/i18n';
import { ApiError } from '@/lib/api';
import { useNotifications, useProfile } from '@/lib/queries';

const icon = {
  home: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  menu: 'M7 3v8a2 2 0 0 0 2 2v8M11 3v8M7 7h4M17 3c-1.7 1.2-2.5 3.5-2.5 6.5V13H17v8',
  plan: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 2v4M16 2v4',
  orders: 'M6 2h12l1 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6zM5 6h14M9 10a3 3 0 0 0 6 0',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10.3 21a2 2 0 0 0 3.4 0',
};

function Icon({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cx('size-6', className)} fill="none">
      <path
        d={d}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const TABS: {
  href: string;
  label: MessageKey;
  icon: keyof typeof icon;
  match: (p: string) => boolean;
}[] = [
  { href: '/app', label: 'web.nav.today', icon: 'home', match: (p) => p === '/app' },
  { href: '/app/menu', label: 'tabs.menu', icon: 'menu', match: (p) => p.startsWith('/app/menu') },
  {
    href: '/app/plan',
    label: 'tabs.plan',
    icon: 'plan',
    match: (p) =>
      p === '/app/plan' ||
      p.startsWith('/app/plan/') ||
      p.startsWith('/app/plans') ||
      p.startsWith('/app/checkout'),
  },
  {
    href: '/app/orders',
    label: 'tabs.orders',
    icon: 'orders',
    match: (p) =>
      p.startsWith('/app/orders') || p.startsWith('/app/book') || p.startsWith('/app/pay'),
  },
  {
    href: '/app/profile',
    label: 'tabs.profile',
    icon: 'profile',
    match: (p) => p.startsWith('/app/profile') || p.startsWith('/app/addresses'),
  },
];

/**
 * Loads the profile once for every account page and steers first-time
 * customers to /app/welcome until they've saved a name (like the app's onboarding).
 */
export function PortalShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const profile = useProfile();
  const inbox = useNotifications();
  const onWelcome = pathname === '/app/welcome';
  const complete = Boolean(profile.data?.name);

  useEffect(() => {
    if (!profile.data) return;
    if (!complete && !onWelcome) router.replace('/app/welcome');
    if (complete && onWelcome) router.replace('/app');
  }, [profile.data, complete, onWelcome, router]);

  let content: ReactNode = children;
  if (profile.isPending || (profile.data && complete === onWelcome)) content = <Loading />;
  else if (profile.isError && !(profile.error instanceof ApiError && profile.error.status === 401))
    content = <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />;

  const unread = inbox.data?.unread ?? 0;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-cream/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4">
          <Link href="/" aria-label={t('web.backToSite')} className="shrink-0">
            <Image
              src="/logo.png"
              alt="Way2meal"
              width={1164}
              height={472}
              priority
              className="h-9 w-auto"
            />
          </Link>
          {!onWelcome && (
            <nav aria-label="Account" className="hidden items-center gap-1 md:flex">
              {TABS.map((tab) => (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={tab.match(pathname) ? 'page' : undefined}
                  className={cx(
                    'rounded-full px-3.5 py-2 text-[15px] font-medium transition',
                    tab.match(pathname)
                      ? 'bg-ink text-cream'
                      : 'text-ink-soft hover:bg-sun-soft hover:text-ink',
                  )}
                >
                  {t(tab.label)}
                </Link>
              ))}
            </nav>
          )}
          {!onWelcome && (
            <Link
              href="/app/notifications"
              aria-label={unread ? t('inbox.openUnread', { count: unread }) : t('inbox.open')}
              className="relative grid size-11 place-items-center rounded-full border-2 border-ink bg-paper hover:bg-sun-soft"
            >
              <Icon d={icon.bell} className="size-5" />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full border-2 border-ink bg-sun px-1 text-[11px] font-bold">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6 md:pb-16">
        {content}
      </main>

      {!onWelcome && (
        <nav
          aria-label="Account"
          className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-paper pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <ul className="grid grid-cols-5">
            {TABS.map((tab) => {
              const active = tab.match(pathname);
              return (
                <li key={tab.href}>
                  <Link
                    href={tab.href}
                    aria-current={active ? 'page' : undefined}
                    className="flex flex-col items-center gap-0.5 px-1 pb-2 pt-2.5 text-[11px] font-semibold"
                  >
                    <span
                      className={cx(
                        'grid h-8 w-14 place-items-center rounded-full transition',
                        active ? 'bg-sun text-ink' : 'text-ink-soft',
                      )}
                    >
                      <Icon d={icon[tab.icon]} />
                    </span>
                    <span className={active ? 'text-ink' : 'text-ink-soft'}>{t(tab.label)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
