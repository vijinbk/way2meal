import type { Metadata } from 'next';
import { type ReactNode, Suspense } from 'react';
import { Loading } from '@/components/ui';
import { PortalShell } from './shell';

export const metadata: Metadata = {
  title: { default: 'My account', template: '%s · Way2meal' },
  robots: { index: false },
};

/** Customer pages: the same features as the Android app, for iPhone and desktop users. */
export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading />}>
      <PortalShell>{children}</PortalShell>
    </Suspense>
  );
}
