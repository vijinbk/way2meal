import Image from 'next/image';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

/** Small boxed label above a heading. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block w-fit rounded border border-sun/30 bg-sun/10 px-3 py-1 font-display text-[11px] font-bold uppercase tracking-[0.22em] text-sun">
      {children}
    </span>
  );
}

/** Big condensed two-tone heading: first line white, second line yellow. */
export function Headline({
  title,
  accent,
  as: Tag = 'h2',
  className,
}: {
  title: ReactNode;
  accent?: ReactNode;
  as?: 'h1' | 'h2';
  className?: string;
}) {
  return (
    <Tag
      className={cx(
        'font-display font-black uppercase leading-[0.92] text-white',
        Tag === 'h1' ? 'text-6xl sm:text-8xl' : 'text-5xl sm:text-7xl',
        className,
      )}
    >
      {title}
      {accent && <span className="block text-sun">{accent}</span>}
    </Tag>
  );
}

/** A full-width page band with eyebrow, two-tone heading and optional intro. */
export function Section({
  id,
  eyebrow,
  title,
  accent,
  intro,
  children,
  tone = 'night',
  center = false,
}: {
  id?: string;
  eyebrow?: string;
  title: ReactNode;
  accent?: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  tone?: 'night' | 'night-2';
  center?: boolean;
}) {
  return (
    <section
      id={id}
      className={cx('scroll-mt-16 py-20 sm:py-28', tone === 'night' ? 'bg-night' : 'bg-night-2')}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div
          className={cx(
            'mb-12 flex max-w-3xl flex-col gap-5',
            center && 'mx-auto items-center text-center',
          )}
        >
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <Headline title={title} accent={accent} />
          {intro && <p className="max-w-2xl text-lg text-smoke">{intro}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

/** Header band for inner pages (menu, plans, about…), over a darkened photo. */
export function PageHero({
  eyebrow,
  title,
  accent,
  intro,
  photo = '/photos/hero.jpg',
}: {
  eyebrow: string;
  title: string;
  accent?: string;
  intro: ReactNode;
  photo?: string;
}) {
  return (
    <div className="relative isolate overflow-hidden border-b border-night-line">
      <Image src={photo} alt="" fill priority sizes="100vw" className="-z-20 object-cover" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-night via-night/90 to-night/60" />
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-20 sm:px-6 sm:py-28">
        <Eyebrow>{eyebrow}</Eyebrow>
        <Headline as="h1" title={title} accent={accent} />
        <p className="max-w-2xl text-lg text-white/80">{intro}</p>
      </div>
    </div>
  );
}

/** Numbered card with a big faint number in the corner. */
export function NumberCard({
  n,
  title,
  accent,
  children,
}: {
  n: number;
  title: string;
  accent?: string;
  children: ReactNode;
}) {
  return (
    <li className="relative flex flex-col gap-3 overflow-hidden rounded-lg border border-night-line bg-night-2 p-7">
      <span
        aria-hidden
        className="absolute right-5 top-3 font-display text-7xl font-black text-white/[0.05]"
      >
        {String(n).padStart(2, '0')}
      </span>
      <h3 className="font-display text-2xl font-extrabold uppercase">
        {title} {accent && <span className="text-sun">{accent}</span>}
      </h3>
      <p className="text-smoke">{children}</p>
    </li>
  );
}

export function Faq({ items }: { items: { q: string; a: ReactNode }[] }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      {items.map((item) => (
        <details
          key={item.q}
          className="group rounded-lg border border-night-line bg-night-2 open:border-sun/30"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-5 font-display text-lg font-bold uppercase tracking-wide">
            {item.q}
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded border border-sun/40 text-xl leading-none text-sun transition group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <div className="px-5 pb-5 text-smoke [&_a]:text-sun">{item.a}</div>
        </details>
      ))}
    </div>
  );
}
