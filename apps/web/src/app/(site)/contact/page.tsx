import type { Metadata } from 'next';
import { PageHero } from '@/components/site/sections';
import { ButtonLink } from '@/components/ui';
import { clockLabel } from '@/lib/format';
import { getConfig } from '@/lib/server/public-data';
import { SITE, whatsappLink } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Contact us',
  description: 'Call, WhatsApp or email Way2meal, Perumanna, Calicut 673019.',
  alternates: { canonical: '/contact' },
};

export default async function ContactPage() {
  const config = await getConfig();
  const wa = whatsappLink(config?.whatsappNumber, 'Hi Way2meal!');
  const cutoff = config ? clockLabel(config.cutoffs.LUNCH) : '10:00 AM';
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `Way2meal, ${SITE.address.locality}, ${SITE.address.city} ${SITE.address.postalCode}`,
  )}`;

  const cards = [
    { title: 'WhatsApp', value: 'Fastest reply', href: wa, cta: 'Chat with us' },
    {
      title: 'Call',
      value: SITE.phone,
      href: `tel:${SITE.phone.replace(/\s/g, '')}`,
      cta: 'Call now',
    },
    { title: 'Email', value: SITE.email, href: `mailto:${SITE.email}`, cta: 'Send an email' },
  ];

  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="We’re a message"
        accent="away."
        intro={`Questions about plans, delivery areas or your order? Message us. For changes to today’s meal, use your account before ${cutoff}.`}
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6">
        <ul className="grid gap-5 md:grid-cols-3">
          {cards.map((c) => (
            <li
              key={c.title}
              className="flex flex-col gap-3 rounded-lg border border-night-line bg-night-2 p-7"
            >
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em] text-sun">
                {c.title}
              </h2>
              <p className="break-words font-display text-2xl font-extrabold uppercase">
                {c.value}
              </p>
              <ButtonLink
                href={c.href}
                variant={c.title === 'WhatsApp' ? 'primary' : 'outline'}
                className="mt-auto w-fit"
              >
                {c.cta}
              </ButtonLink>
            </li>
          ))}
        </ul>
        <address className="flex flex-col gap-4 rounded-lg bg-sun p-7 text-night not-italic sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em]">Kitchen</h2>
            <p className="font-display text-3xl font-black uppercase">
              {SITE.address.locality}, {SITE.address.city}, Kerala {SITE.address.postalCode}
            </p>
            <p>Delivering lunch and dinner, Monday to Saturday.</p>
          </div>
          <ButtonLink href={maps} variant="dark" className="w-fit">
            Open in Google Maps
          </ButtonLink>
        </address>
      </div>
    </>
  );
}
