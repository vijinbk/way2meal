import type { Metadata } from 'next';
import { faqItems } from '@/components/site/faq-items';
import { ExtrasList, PlanCards } from '@/components/site/plan-cards';
import { Faq, PageHero, Section } from '@/components/site/sections';
import { clockLabel } from '@/lib/format';
import { getAddOns, getConfig, getPlans } from '@/lib/server/public-data';
import { whatsappLink } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Plans & prices',
  description:
    'Way2meal lunch and dinner plans: a one-day trial, weekly (6 meals) and monthly (26 meals). Skip days and they carry forward. Pay by UPI.',
  alternates: { canonical: '/plans' },
};

export default async function PlansPage() {
  const [plans, addOns, config] = await Promise.all([getPlans(), getAddOns(), getConfig()]);
  const cutoff = config ? clockLabel(config.cutoffs.LUNCH) : '10:00 AM';

  return (
    <>
      <PageHero
        eyebrow="Plans & prices"
        title="Choose lunch, dinner, or both"
        intro={`Start with a single meal or subscribe for the week or month. Order or skip before ${cutoff} on the day.`}
      />
      <div className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
        {plans && plans.length > 0 ? (
          <PlanCards plans={plans} />
        ) : (
          <p className="rounded-2xl border border-line bg-paper p-5 text-ink-soft">
            Prices are being updated.{' '}
            <a
              href={whatsappLink(config?.whatsappNumber)}
              className="font-semibold text-ink underline"
            >
              Message us on WhatsApp
            </a>{' '}
            for today’s plans.
          </p>
        )}
      </div>

      {addOns && addOns.length > 0 && (
        <Section
          eyebrow="Extras"
          title="Add extras to any meal"
          intro="Hungry today? Add these to a single booking or to any day of your plan, before the cutoff."
        >
          <ExtrasList addOns={addOns} />
        </Section>
      )}

      <Section eyebrow="Questions" title="How plans work">
        <Faq items={faqItems(config, plans)} />
      </Section>
    </>
  );
}
