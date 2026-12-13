import type { ReactNode } from 'react';

/** Plain long-form text page (privacy, terms). */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-5 px-4 pt-14 text-ink-soft sm:px-6 [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1">
      <h1 className="text-4xl font-extrabold text-ink">{title}</h1>
      {children}
    </article>
  );
}
