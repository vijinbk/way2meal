import type { Metadata } from 'next';
import { LegalPage } from '@/components/site/legal';
import { clockLabel } from '@/lib/format';
import { getConfig } from '@/lib/server/public-data';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Terms',
  alternates: { canonical: '/terms' },
};

export default async function TermsPage() {
  const config = await getConfig();
  const cutoff = config ? clockLabel(config.cutoffs.LUNCH) : '10:00 AM';
  return (
    <LegalPage title="Terms & disclaimer">
      <h2>Orders and changes</h2>
      <ul>
        <li>Orders, skips and extras for a day must be made before {cutoff} that day.</li>
        <li>After the cutoff the day is locked, because the kitchen has started cooking.</li>
        <li>
          A skipped meal on a weekly or monthly plan moves to the end of the plan, within the number
          of skips and the validity period of that plan.
        </li>
        <li>On kitchen holidays, plan meals move to the end of the plan automatically.</li>
      </ul>
      <h2>Payments and refunds</h2>
      <ul>
        <li>Plans and bookings start once the kitchen confirms your payment.</li>
        <li>
          If you cancel a single-meal booking before the cutoff after paying, the kitchen will
          refund the amount.
        </li>
        <li>For any other refund request, contact us. Unused plan meals can be refunded.</li>
      </ul>
      <h2>Nutrition disclaimer</h2>
      <p>
        Protein and calorie figures are estimates for a standard portion. Our meals are not a
        substitute for medical advice. If you have a medical condition or a food allergy, talk to
        your doctor and tell us in your dietary note before ordering.
      </p>
      <h2>Contact</h2>
      <p>
        {SITE.name}, {SITE.address.locality}, {SITE.address.city} {SITE.address.postalCode} ·{' '}
        {SITE.phone} · {SITE.email}
      </p>
    </LegalPage>
  );
}
