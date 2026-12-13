import { cacheLife } from 'next/cache';
import Image from 'next/image';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/server/public-data';
import { SITE, whatsappLink } from '@/lib/site';

const NAV = [
  { href: '/#why', label: 'Why us' },
  { href: '/menu', label: 'Menu' },
  { href: '/plans', label: 'Pricing' },
  { href: '/about', label: 'About' },
  { href: '/#faq', label: 'FAQ' },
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
    <header className="sticky top-0 z-30 border-b border-night-line bg-night/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="Way2meal home" className="shrink-0">
          <Logo className="h-9 w-auto" />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-6 lg:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-white/70 transition hover:text-sun"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <Link
            href="/app"
            prefetch={false}
            className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-white/70 hover:text-sun"
          >
            My account
          </Link>
          <ButtonLink href="/plans" className="min-h-10 px-4 text-sm">
            Get started
          </ButtonLink>
        </div>

        {/* Mobile menu without JavaScript. */}
        <details className="group relative lg:hidden">
          <summary
            aria-label="Open menu"
            className="grid size-11 cursor-pointer list-none place-items-center rounded-md border border-white/20 text-white"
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
            className="absolute right-0 top-14 flex w-64 flex-col gap-1 rounded-lg border border-night-line bg-night-2 p-3 shadow-2xl"
          >
            {[...NAV, { href: '/app', label: 'My account' }].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className="rounded-md px-3 py-3 font-display font-semibold uppercase tracking-[0.12em] text-white/85 hover:bg-night-3 hover:text-sun"
              >
                {item.label}
              </Link>
            ))}
            <ButtonLink href="/plans" className="mt-1">
              Get started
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
  const heading = 'font-display text-sm font-bold uppercase tracking-[0.2em] text-sun';
  const link = 'w-fit text-white/70 hover:text-sun';
  return (
    <footer className="border-t border-night-line bg-[#0c0c0c]">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-4">
          <Logo className="h-11 w-auto" />
          <p className="max-w-xs text-smoke">
            High-protein, portion-controlled meals cooked fresh every day in Calicut.
          </p>
          <p className="font-display text-xl font-black uppercase text-sun">{SITE.tagline}</p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className={heading}>Explore</h2>
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className={link}>
              {item.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <h2 className={heading}>Our promise</h2>
          <span className="text-white/70">35 g+ protein, every meal</span>
          <span className="text-white/70">Cooked fresh daily</span>
          <span className="text-white/70">Skipped meals carry forward</span>
          <Link href="/privacy" className={link}>
            Privacy
          </Link>
          <Link href="/terms" className={link}>
            Terms
          </Link>
        </div>
        <address className="flex flex-col gap-2 not-italic">
          <h2 className={heading}>Get in touch</h2>
          <a href={`tel:${SITE.phone.replace(/\s/g, '')}`} className={link}>
            {SITE.phone}
          </a>
          <a href={wa} className={link}>
            WhatsApp us
          </a>
          <a href={`mailto:${SITE.email}`} className={link}>
            {SITE.email}
          </a>
          <span className="text-white/50">
            {SITE.address.locality}, {SITE.address.city} {SITE.address.postalCode}
          </span>
        </address>
      </div>
      <div className="border-t border-night-line">
        <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-white/40 sm:px-6">
          © <CopyrightYear /> Way2meal. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

/** Floating WhatsApp button, bottom right. */
export async function WhatsAppFloat() {
  const config = await getConfig();
  return (
    <a
      href={whatsappLink(config?.whatsappNumber, 'Hi Way2meal!')}
      className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-sun px-4 py-3 font-display text-sm font-extrabold uppercase tracking-wider text-night shadow-[0_8px_30px_rgba(253,186,23,0.35)] hover:bg-[#ffc93d] sm:bottom-6 sm:right-6"
    >
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden fill="currentColor">
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.6-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.6 11.6 0 0 0 4.5 4c1.7.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
      </svg>
      <span className="hidden sm:inline">Chat on WhatsApp</span>
      <span className="sm:hidden">WhatsApp</span>
    </a>
  );
}
