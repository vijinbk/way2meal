import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

/** A page section with an eyebrow, a heading and optional intro. */
export function Section({
  id,
  eyebrow,
  title,
  intro,
  children,
  className,
}: {
  id?: string;
  eyebrow?: string;
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cx('mx-auto max-w-6xl px-4 pt-20 sm:px-6 sm:pt-28', className)}>
      <div className="mb-10 flex max-w-2xl flex-col gap-3">
        {eyebrow && (
          <span className="w-fit rounded-full border-2 border-ink bg-sun px-3 py-0.5 text-xs font-bold uppercase tracking-wider">
            {eyebrow}
          </span>
        )}
        <h2 className="text-3xl font-extrabold leading-tight sm:text-4xl">{title}</h2>
        {intro && <p className="text-lg text-ink-soft">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

/** Header block for inner pages (menu, plans, about…). */
export function PageHero({
  eyebrow,
  title,
  intro,
}: {
  eyebrow: string;
  title: string;
  intro: ReactNode;
}) {
  return (
    <div className="border-b-2 border-ink bg-sun">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-14 sm:px-6 sm:py-20">
        <span className="text-sm font-bold uppercase tracking-wider">{eyebrow}</span>
        <h1 className="max-w-3xl text-4xl font-extrabold leading-[1.05] sm:text-6xl">{title}</h1>
        <p className="max-w-2xl text-lg">{intro}</p>
      </div>
    </div>
  );
}

export function Faq({ items }: { items: { q: string; a: ReactNode }[] }) {
  return (
    <div className="flex flex-col divide-y divide-line overflow-hidden rounded-3xl border-2 border-ink bg-paper">
      {items.map((item) => (
        <details key={item.q} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold hover:bg-sun-soft/60">
            {item.q}
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink text-lg leading-none transition group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <div className="px-5 pb-5 text-ink-soft">{item.a}</div>
        </details>
      ))}
    </div>
  );
}
