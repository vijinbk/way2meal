import type { Metadata } from 'next';
import { LegalPage } from '@/components/site/legal';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Privacy',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy">
      <p>
        This page explains what Way2meal collects when you use this website or our app, and why.
      </p>
      <h2>What we collect</h2>
      <ul>
        <li>Your mobile number, to sign you in with a one-time code.</li>
        <li>Your name, and optionally your email and a dietary note, so we can serve you.</li>
        <li>Delivery addresses you add.</li>
        <li>Your plans, bookings, skips and extras.</li>
        <li>Payment references (UPI reference numbers) and any payment screenshot you upload.</li>
      </ul>
      <h2>How we use it</h2>
      <p>
        Only to cook and deliver your meals, confirm your payments and contact you about your
        orders. We do not sell your data or use it for third-party advertising.
      </p>
      <h2>Cookies</h2>
      <p>
        When you sign in we set two cookies that keep you signed in. They can’t be read by scripts
        on the page and are used for nothing else.
      </p>
      <h2>Your choices</h2>
      <p>
        To see, correct or delete your information, contact us at{' '}
        <a href={`mailto:${SITE.email}`} className="font-semibold text-ink underline">
          {SITE.email}
        </a>{' '}
        or {SITE.phone}.
      </p>
    </LegalPage>
  );
}
