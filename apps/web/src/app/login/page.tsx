import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Logo } from '@/components/site/chrome';
import { Loading } from '@/components/ui';
import { LoginForm } from './login-form';

export const metadata: Metadata = {
  title: 'Sign in',
  robots: { index: false },
};

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col bg-night text-white">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
        <Link href="/" aria-label="Way2meal home" className="mx-auto w-fit">
          <Logo className="h-12 w-auto" />
        </Link>
        <div className="rounded-lg border-t-4 border-sun bg-paper p-6 text-ink sm:p-8">
          <Suspense fallback={<Loading />}>
            <LoginForm />
          </Suspense>
        </div>
        <Link
          href="/"
          className="mx-auto text-sm font-medium text-white/70 underline-offset-4 hover:text-sun hover:underline"
        >
          ← Back to way2meal.com
        </Link>
      </div>
    </main>
  );
}
