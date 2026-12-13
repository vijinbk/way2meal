import type { PublicConfig } from '@way2meal/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { clockLabel } from '@/lib/format';
import { SITE } from '@/lib/site';
import type { PlanOption } from '@/lib/types';

/** FAQ answers built from the kitchen's live settings, so they never contradict the app. */
export function faqItems(config: PublicConfig | null, plans: PlanOption[] | null) {
  const lunchCut = config ? clockLabel(config.cutoffs.LUNCH) : '10:00 AM';
  const dinnerCut = config ? clockLabel(config.cutoffs.DINNER) : lunchCut;
  const cutoff =
    lunchCut === dinnerCut
      ? `${lunchCut} on the day`
      : `${lunchCut} for lunch and ${dinnerCut} for dinner, on the day`;
  const skipLines = (plans ?? [])
    .filter((p) => (p.kind === 'WEEKLY' || p.kind === 'MONTHLY') && p.maxSkips > 0)
    .map((p) => `${p.name}: up to ${p.maxSkips}`);

  const items: { q: string; a: ReactNode }[] = [
    {
      q: 'What is in a Way2meal meal?',
      a: 'Every meal is built around a lean protein, usually chicken breast, with a balanced carb and fresh vegetables, fruit or yogurt. Each one has 35 g or more of protein and about 350–450 kcal. The menu is fixed for each weekday, so you always know what is coming.',
    },
    {
      q: 'When do I need to order or make changes?',
      a: `Before ${cutoff}. Until then you can book, skip, undo a skip or add extras for that day. After the cutoff the kitchen starts cooking and the day is locked.`,
    },
    {
      q: 'What if I am away for a day? Do I lose the meal?',
      a: (
        <>
          No. Skip the day before the cutoff and the meal moves to the end of your plan, so your
          plan simply ends a day later.
          {skipLines.length > 0 && <> Skips allowed per plan: {skipLines.join('; ')}.</>}
        </>
      ),
    },
    {
      q: 'How do I pay?',
      a: 'By UPI. After you choose a plan or meal we show our UPI ID and QR code. Pay from any UPI app, then enter the 12-digit UPI reference (UTR) so we can match your payment. Your plan starts once the kitchen confirms it.',
    },
    {
      q: 'Where do you deliver?',
      a: (
        <>
          We cook in {SITE.address.locality}, {SITE.address.city}, and deliver across nearby areas
          of Calicut for lunch and dinner, Monday to Saturday. Not sure about your area?{' '}
          <Link href="/contact" className="font-semibold text-ink underline">
            Ask us on WhatsApp
          </Link>
          .
        </>
      ),
    },
    {
      q: 'Is there an app?',
      a: SITE.androidAppUrl
        ? 'Yes, on Android. On iPhone, or if you prefer not to install anything, use this website: it does everything the app does. On iPhone, tap Share and then “Add to Home Screen” to open it like an app.'
        : 'An Android app is on the way. Meanwhile this website does everything the app does, on any phone or computer. On iPhone, tap Share and then “Add to Home Screen” to open it like an app.',
    },
  ];
  return items;
}
