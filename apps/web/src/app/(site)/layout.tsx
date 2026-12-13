import type { ReactNode } from 'react';
import { SiteFooter, SiteHeader, WhatsAppFloat } from '@/components/site/chrome';

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="site min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-sun focus:px-4 focus:py-2 focus:text-night"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
      <WhatsAppFloat />
    </div>
  );
}
