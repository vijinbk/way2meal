import { cacheLife } from 'next/cache';
import Image from 'next/image';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/server/public-data';
import { SITE, whatsappLink } from '@/lib/site';

const NAV = [
  { href: '/menu', label: 'Menu' },
  { href: '/plans', label: 'Plans & prices' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

export function Logo({ className = 'h-10 w-auto' }: { className?: string }) {
  return (
    <Image
      src="/logo.png"
      alt="Way2meal"
      width={1164}
      height={472}
      priority
      className={className}
    />
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-cream/90 backdrop-blur supports-[backdrop-filter]:bg-cream/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="Way2meal home" className="shrink-0">
          <Logo className="h-9 w-auto sm:h-10" />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-full px-3 py-2 text-[15px] font-medium text-ink-soft transition hover:bg-sun-soft hover:text-ink"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <ButtonLink href="/app" variant="ghost" prefetch={false}>
            My account
          </ButtonLink>
          <ButtonLink href="/plans">Order now</ButtonLink>
        </div>

        {/* Mobile menu without JavaScript. */}
        <details className="group relative md:hidden">
          <summary
            aria-label="Open menu"
            className="grid size-11 cursor-pointer list-none place-items-center rounded-full border-2 border-ink bg-paper"
          >
            <svg viewBox="0 0 24 24" className="size-5 group-open:hidden" aria-hidden>
              <path
                d="M4 7h16M4 12h16M4 17h16"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
            <svg viewBox="0 0 24 24" className="hidden size-5 group-open:block" aria-hidden>
              <path
                d="M6 6l12 12M18 6L6 18"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </summary>
          <nav
            aria-label="Main"
            className="absolute right-0 top-14 flex w-64 flex-col gap-1 rounded-2xl border-2 border-ink bg-paper p-3 shadow-sticker"
          >
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-xl px-3 py-3 font-medium hover:bg-sun-soft"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/app"
              prefetch={false}
              className="rounded-xl px-3 py-3 font-medium hover:bg-sun-soft"
            >
              My account
            </Link>
            <ButtonLink href="/plans" className="mt-1">
              Order now
            </ButtonLink>
          </nav>
        </details>
      </div>
    </header>
  );
}

async function CopyrightYear() {
  'use cache';
  cacheLife('days');
  return <>{new Date().getFullYear()}</>;
}

export async function SiteFooter() {
  const config = await getConfig();
  const wa = whatsappLink(config?.whatsappNumber);
  return (
    <footer className="mt-24 bg-ink text-cream">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="flex flex-col gap-4">
          <div className="w-fit rounded-2xl bg-cream p-3">
            <Logo className="h-10 w-auto" />
          </div>
          <p className="max-w-sm text-cream/80">
            High-protein, portion-controlled meals cooked fresh every day in our cloud kitchen in
            Calicut. {SITE.tagline}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-sun">
            Explore
          </h2>
          {[
            ...NAV,
            { href: '/app', label: 'My account' },
            { href: '/privacy', label: 'Privacy' },
            { href: '/terms', label: 'Terms' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className="w-fit text-cream/85 hover:text-sun"
            >
              {item.label}
            </Link>
          ))}
        </div>
        <address className="flex flex-col gap-2 not-italic">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-sun">
            Get in touch
          </h2>
          <a
            href={`tel:${SITE.phone.replace(/\s/g, '')}`}
            className="w-fit text-cream/85 hover:text-sun"
          >
            {SITE.phone}
          </a>
          <a href={wa} className="w-fit text-cream/85 hover:text-sun">
            WhatsApp us
          </a>
          <a href={`mailto:${SITE.email}`} className="w-fit text-cream/85 hover:text-sun">
            {SITE.email}
          </a>
          <span className="text-cream/70">
            {SITE.address.locality}, {SITE.address.city} {SITE.address.postalCode}
          </span>
        </address>
      </div>
      <div className="border-t border-cream/15">
        <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-cream/60 sm:px-6">
          © <CopyrightYear /> Way2meal. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
