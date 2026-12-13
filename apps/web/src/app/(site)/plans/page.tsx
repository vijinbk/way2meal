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
        eyebrow="Transparent pricing"
        title="Simple pricing."
        accent="No fine print."
        intro={`Start with a single meal or subscribe for the week or month. Order or skip before ${cutoff} on the day.`}
      />
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        {plans && plans.length > 0 ? (
          <PlanCards plans={plans} />
        ) : (
          <p className="text-smoke">
            Prices are being updated.{' '}
            <a
              href={whatsappLink(config?.whatsappNumber)}
              className="font-semibold text-sun underline"
            >
              Message us on WhatsApp
            </a>{' '}
            for today’s plans.
          </p>
        )}
      </div>

      {addOns && addOns.length > 0 && (
        <Section
          tone="night-2"
          eyebrow="Extras"
          title="Hungry"
          accent="today?"
          intro="Add these to a single booking or to any day of your plan, before the cutoff."
        >
          <ExtrasList addOns={addOns} />
        </Section>
      )}

      <Section eyebrow="FAQ" title="How plans" accent="work." center>
        <Faq items={faqItems(config, plans)} />
      </Section>
    </>
  );
}
