import Image from 'next/image';
import { faqItems } from '@/components/site/faq-items';
import { MenuShowcase } from '@/components/site/menu-showcase';
import { PlanCards } from '@/components/site/plan-cards';
import { Eyebrow, Faq, NumberCard, Section } from '@/components/site/sections';
import { ButtonLink } from '@/components/ui';
import { clockLabel } from '@/lib/format';
import { getConfig, getPlans, getWeekMenu } from '@/lib/server/public-data';
import { SITE, whatsappLink } from '@/lib/site';

const MARQUEE = [
  '35 g+ protein',
  'Portion controlled',
  'Cooked fresh daily',
  'Office friendly',
  'Skip & carry forward',
  'Lunch & dinner',
];

export default async function HomePage() {
  const [week, plans, config] = await Promise.all([getWeekMenu(), getPlans(), getConfig()]);
  const cutoff = config ? clockLabel(config.cutoffs.LUNCH) : '10:00 AM';
  const wa = whatsappLink(
    config?.whatsappNumber,
    'Hi Way2meal, I would like to know more about your meal plans.',
  );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: SITE.name,
    url: SITE.url,
    telephone: SITE.phone.replace(/\s/g, ''),
    email: SITE.email,
    servesCuisine: ['Healthy', 'High protein', 'Indian'],
    priceRange: '₹₹',
    address: {
      '@type': 'PostalAddress',
      addressLocality: `${SITE.address.locality}, ${SITE.address.city}`,
      addressRegion: SITE.address.region,
      postalCode: SITE.address.postalCode,
      addressCountry: SITE.address.country,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        // Static JSON built above, not user input.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Hero: full-bleed photo, darkened on the left for the headline. */}
      <section className="relative isolate flex min-h-[calc(100svh-4rem)] items-center overflow-hidden">
        <Image
          src="/photos/hero.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="-z-20 object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-night via-night/85 to-night/30" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-night to-transparent" />
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex max-w-2xl flex-col gap-6">
            <Eyebrow>Calicut’s high-protein meal subscription</Eyebrow>
            <h1 className="font-display text-[4.2rem] font-black uppercase leading-[0.88] sm:text-8xl lg:text-[7.5rem]">
              High protein.
              <br />
              Real food.
              <span className="block text-sun">Delivered.</span>
            </h1>
            <p className="font-display text-lg font-bold uppercase italic tracking-[0.12em] text-white/60">
              Healthy versions of the dishes you love
            </p>
            <p className="max-w-xl text-lg text-white/80">
              35 g+ protein and 350–450 kcal in every meal. A fixed menu for each weekday, lunch and
              dinner, Monday to Saturday. Skip a day and it carries forward.
            </p>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/plans" className="px-8">
                View plans
              </ButtonLink>
              <ButtonLink href={wa} variant="outline" className="px-8">
                Chat with us
              </ButtonLink>
            </div>
            <dl className="mt-4 grid max-w-xl grid-cols-3 gap-4 border-t border-night-line pt-6">
              {[
                ['35 g+', 'Protein per meal'],
                ['350–450', 'Kcal per meal'],
                [cutoff, 'Order or skip by'],
              ].map(([value, label]) => (
                <div key={label}>
                  <dd className="font-display text-3xl font-black text-sun sm:text-4xl">{value}</dd>
                  <dt className="text-xs font-semibold uppercase tracking-[0.15em] text-white/50">
                    {label}
                  </dt>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* Keyword strip */}
      <div className="overflow-hidden border-y border-night bg-sun py-3" aria-hidden>
        <div className="flex w-max animate-marquee gap-8">
          {[...MARQUEE, ...MARQUEE, ...MARQUEE, ...MARQUEE].map((word, i) => (
            <span
              key={i}
              className="flex items-center gap-8 font-display text-xl font-black uppercase tracking-[0.12em] text-night"
            >
              {word}
              <span className="size-2 rotate-45 bg-night" />
            </span>
          ))}
        </div>
      </div>

      {/* Who we are */}
      <section id="about" className="scroll-mt-16 bg-night-2 py-20 sm:py-28">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex flex-col gap-6">
            <Eyebrow>Who we are</Eyebrow>
            <h2 className="font-display text-5xl font-black uppercase leading-[0.92] sm:text-7xl">
              Eat well
              <span className="block text-sun">without the effort.</span>
            </h2>
            <p className="text-lg text-smoke">
              Way2meal is a cloud kitchen in {SITE.address.locality}, {SITE.address.city}. We cook
              balanced, high-protein meals every day for people who want to lose weight, build
              muscle or simply eat better, without counting, cooking or compromising on taste.
            </p>
            <p className="text-lg text-smoke">
              Biriyani, mandi, noodles, pasta: familiar dishes, made lighter and built around lean
              chicken breast, delivered to your home or office.
            </p>
            <blockquote className="border-l-4 border-sun pl-5 font-display text-2xl font-extrabold uppercase italic leading-snug">
              “Healthy living shouldn’t mean compromise.”
            </blockquote>
          </div>
          <div className="relative mb-3 mr-3">
            <div className="absolute -bottom-3 -right-3 h-full w-full rounded-lg border-2 border-sun" />
            <Image
              src="/photos/kitchen.jpg"
              alt="Inside the Way2meal kitchen"
              width={1200}
              height={1500}
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="relative aspect-[4/5] w-full rounded-lg object-cover"
            />
          </div>
        </div>
      </section>

      {/* Why us */}
      <Section id="why" eyebrow="Why Way2meal" title="Built for" accent="results." center>
        <ul className="grid gap-5 md:grid-cols-2">
          <NumberCard n={1} title="Built around" accent="protein">
            Every meal has 35 g or more of protein to build muscle, speed up recovery and keep you
            full for longer.
          </NumberCard>
          <NumberCard n={2} title="Portion" accent="controlled">
            350–450 kcal per meal. No weighing, no counting: the right amount, every time.
          </NumberCard>
          <NumberCard n={3} title="Skip &" accent="carry forward">
            Travelling or eating out? Skip before {cutoff} and the meal moves to the end of your
            plan. Nothing is wasted.
          </NumberCard>
          <NumberCard n={4} title="Office" accent="friendly">
            Packed, portioned and on time for lunch and dinner, Monday to Saturday.
          </NumberCard>
        </ul>
      </Section>

      {/* How it works */}
      <Section
        id="how"
        tone="night-2"
        eyebrow="How it works"
        title="Four steps."
        accent="Zero hassle."
        center
      >
        <ol className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [
              'Choose',
              'your plan',
              'Lunch, dinner or both. Weekly, monthly, or a one-day trial first.',
            ],
            ['We', 'cook fresh', 'Every meal is cooked fresh each day to a fixed weekday menu.'],
            ['We', 'deliver', 'To your home or office, Monday to Saturday.'],
            [
              'Skip',
              'when needed',
              `Change your mind before ${cutoff} on the day, from the app or this website.`,
            ],
          ].map(([a, b, body], i) => (
            <li key={b} className="flex flex-col items-center gap-3 text-center">
              <span className="grid size-16 place-items-center rounded-full border border-sun/40 font-display text-2xl font-black text-sun">
                {String(i + 1).padStart(2, '0')}
              </span>
              <h3 className="font-display text-2xl font-extrabold uppercase leading-tight">
                {a}
                <span className="block text-sun">{b}</span>
              </h3>
              <p className="text-smoke">{body}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* This week's menu */}
      <Section
        id="menu"
        eyebrow="This week"
        title="Your week"
        accent="on a plate."
        intro="A fixed menu for every weekday, so you always know what’s coming. The kitchen sometimes adds a special."
        center
      >
        {week ? (
          <MenuShowcase days={week.days} today={week.today} />
        ) : (
          <p className="text-center text-smoke">
            This week’s menu isn’t available right now. Please check back shortly.
          </p>
        )}
        <div className="mt-10 flex justify-center">
          <ButtonLink href="/menu" variant="outline">
            Full menu with details
          </ButtonLink>
        </div>
      </Section>

      {/* Pricing */}
      <Section
        id="pricing"
        tone="night-2"
        eyebrow="Transparent pricing"
        title="Simple pricing."
        accent="No fine print."
        intro="Pay by UPI. Skipped meals carry forward, so you get every meal you paid for."
        center
      >
        {plans && plans.length > 0 ? (
          <PlanCards plans={plans.filter((p) => p.kind !== 'DAILY')} />
        ) : (
          <p className="text-center text-smoke">
            Prices are being updated.{' '}
            <a href={wa} className="font-semibold text-sun underline">
              Message us on WhatsApp
            </a>{' '}
            for today’s plans.
          </p>
        )}
      </Section>

      {/* Any phone */}
      <Section eyebrow="On any phone" title="Manage meals" accent="from your phone.">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-4 rounded-lg border border-night-line bg-night-2 p-8">
            <h3 className="font-display text-3xl font-extrabold uppercase">
              iPhone <span className="text-sun">& browser</span>
            </h3>
            <p className="text-smoke">
              Sign in with your mobile number to see today’s meal, skip days, add extras, book
              single meals and pay. On iPhone, tap <strong className="text-white">Share</strong> and
              then <strong className="text-white">Add to Home Screen</strong> to open Way2meal like
              an app.
            </p>
            <ButtonLink href="/app" prefetch={false} className="mt-auto w-fit">
              Sign in on the web
            </ButtonLink>
          </div>
          <div className="flex flex-col gap-4 rounded-lg border border-night-line bg-night-2 p-8">
            <h3 className="font-display text-3xl font-extrabold uppercase">
              Android <span className="text-sun">app</span>
            </h3>
            <p className="text-smoke">
              The same account works in the Android app and on this website, so you can switch any
              time.
            </p>
            {SITE.androidAppUrl ? (
              <ButtonLink href={SITE.androidAppUrl} variant="outline" className="mt-auto w-fit">
                Get the Android app
              </ButtonLink>
            ) : (
              <p className="mt-auto font-display font-bold uppercase tracking-[0.15em] text-sun">
                Coming soon to Google Play
              </p>
            )}
          </div>
        </div>
      </Section>

      {/* Call to action */}
      <section className="bg-sun text-night">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
          <h2 className="font-display text-5xl font-black uppercase leading-[0.92] sm:text-6xl">
            Not sure which plan?
            <span className="block">Talk to us.</span>
          </h2>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={wa} variant="dark" className="px-8">
              Chat on WhatsApp
            </ButtonLink>
            <ButtonLink
              href="/plans"
              className="border-2 border-night bg-transparent px-8 hover:bg-night/10"
            >
              See plans
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <Section id="faq" tone="night-2" eyebrow="FAQ" title="Questions?" accent="Answered." center>
        <Faq items={faqItems(config, plans)} />
      </Section>
    </>
  );
}
