import type { ReactNode } from 'react';
import { Headline } from './sections';

/** Plain long-form text page (privacy, terms). */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-16 text-smoke sm:px-6 [&_a]:text-sun [&_h2]:mt-6 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:uppercase [&_h2]:text-white [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1">
      <Headline as="h1" title={title} className="!text-6xl" />
      {children}
    </article>
  );
}
