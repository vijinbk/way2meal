import { type ResolvedMenu, formatPaise } from '@way2meal/shared';
import Image from 'next/image';
import Link from 'next/link';
import { faqItems } from '@/components/site/faq-items';
import { MealSticker } from '@/components/site/meal';
import { PlanCards } from '@/components/site/plan-cards';
import { Faq, Section } from '@/components/site/sections';
import { WeekMenuGrid } from '@/components/site/week-menu';
import { ButtonLink } from '@/components/ui';
import { clockLabel, dayLabel } from '@/lib/format';
import { getConfig, getPlans, getWeekMenu } from '@/lib/server/public-data';
import { SITE, whatsappLink } from '@/lib/site';

const WHY = [
  {
    title: 'Builds and repairs muscle',
    body: 'Protein is the building block of muscle and speeds up recovery after training.',
  },
  {
    title: 'Keeps you full for longer',
    body: 'High-protein meals curb cravings between meals and support steady fat loss.',
  },
  {
    title: 'Boosts metabolism',
    body: 'Your body burns more energy digesting protein than carbs or fat.',
  },
  {
    title: 'Supports immunity',
    body: 'Protein helps your body make the antibodies that fight infections.',
  },
  {
    title: 'Steady energy all day',
    body: 'Balanced portions without the post-lunch slump, for focus at work.',
  },
  {
    title: 'Office friendly',
    body: 'Portioned, packed and on time, so a healthy lunch takes no planning.',
  },
];

/** The first open day from today: today's meals, or the next day the kitchen cooks. */
function nextMeals(days: ResolvedMenu[], today: string) {
  const open = days.filter((d) => d.date >= today && d.isServiceDay && d.items.length > 0);
  const date = open[0]?.date;
  return { date, meals: open.filter((d) => d.date === date) };
}

export default async function HomePage() {
  const [week, plans, config] = await Promise.all([getWeekMenu(), getPlans(), getConfig()]);
  const next = week ? nextMeals(week.days, week.today) : null;
  const cutoff = config ? clockLabel(config.cutoffs.LUNCH) : '10:00 AM';
  const trial = plans?.find((p) => p.kind === 'TRIAL');
  const subscribable = plans?.filter((p) => p.kind !== 'DAILY') ?? [];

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

      {/* Hero */}
      <section className="relative overflow-hidden border-b-2 border-ink">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-10 sm:px-6 sm:pt-16 lg:grid-cols-[1.15fr_1fr] lg:pb-24">
          <div className="flex flex-col gap-6">
            <span className="w-fit rounded-full border-2 border-ink bg-paper px-3 py-1 text-sm font-semibold">
              Cloud kitchen · {SITE.address.city}
            </span>
            <h1 className="text-[2.75rem] font-extrabold leading-[0.98] sm:text-7xl">
              High-protein meals,{' '}
              <span className="relative whitespace-nowrap">
                <span className="relative z-10">delivered</span>
                <span
                  aria-hidden
                  className="absolute inset-x-[-0.1em] bottom-[0.06em] z-0 h-[0.35em] -rotate-1 rounded bg-sun"
                />
              </span>{' '}
              daily.
            </h1>
            <p className="max-w-xl text-lg text-ink-soft sm:text-xl">
              35 g+ protein and 350–450 kcal in every meal. A fixed menu for each weekday, lunch and
              dinner, Monday to Saturday. Skip a day and it carries forward.
            </p>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/plans" className="px-7 text-base">
                See plans & prices
              </ButtonLink>
              {trial ? (
                <ButtonLink
                  href={`/app/book?slot=${trial.slot}&plan=${trial.id}`}
                  variant="secondary"
                  prefetch={false}
                  className="text-base"
                >
                  Try a meal for {formatPaise(trial.pricePaise)}
                </ButtonLink>
              ) : (
                <ButtonLink href="/menu" variant="secondary" className="text-base">
                  This week’s menu
                </ButtonLink>
              )}
            </div>
            <dl className="mt-2 grid max-w-xl grid-cols-3 gap-3">
              {[
                ['35 g+', 'protein per meal'],
                ['350–450', 'kcal per meal'],
                [cutoff, 'order or skip by'],
              ].map(([value, label]) => (
                <div key={label} className="rounded-2xl border-2 border-ink bg-paper px-3 py-3">
                  <dt className="sr-only">{label}</dt>
                  <dd className="font-display text-lg font-extrabold leading-tight sm:text-2xl">
                    {value}
                  </dd>
                  <dd className="text-xs text-ink-soft sm:text-sm">{label}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative">
            <Image
              src="/logo-mark.svg"
              alt=""
              width={132}
              height={120}
              className="absolute -right-2 -top-10 z-10 w-24 rotate-12 sm:w-32"
            />
            {next?.date ? (
              <div className="flex flex-col gap-4">
                <p className="font-display text-sm font-bold uppercase tracking-wider text-ink-soft">
                  {next.date === week?.today
                    ? 'On the menu today'
                    : `Next on the menu · ${dayLabel(next.date)}`}
                </p>
                {next.meals.map((m) => (
                  <MealSticker
                    key={m.slot}
                    meal={m}
                    label={m.slot === 'LUNCH' ? 'Lunch' : 'Dinner'}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-3xl border-2 border-ink bg-paper p-8 shadow-sticker">
                <Image
                  src="/logo-mark.svg"
                  alt=""
                  width={132}
                  height={120}
                  className="mx-auto w-40"
                />
                <p className="mt-4 text-center font-display text-2xl font-bold">{SITE.tagline}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* How it works */}
      <Section eyebrow="How it works" title="Healthy eating that runs itself">
        <ol className="grid gap-5 md:grid-cols-3">
          {[
            ['Pick a plan', 'Lunch, dinner or both. Weekly, monthly, or try a single meal first.'],
            [
              'We cook, you eat',
              'Cooked fresh every day and delivered to your home or office, Monday to Saturday.',
            ],
            [
              'Skip when you need',
              `Travelling? Skip before ${cutoff} and that meal moves to the end of your plan.`,
            ],
          ].map(([title, body], i) => (
            <li
              key={title}
              className="flex flex-col gap-3 rounded-3xl border-2 border-ink bg-paper p-6"
            >
              <span className="grid size-11 place-items-center rounded-full border-2 border-ink bg-sun font-display text-lg font-extrabold">
                {i + 1}
              </span>
              <h3 className="text-xl font-bold">{title}</h3>
              <p className="text-ink-soft">{body}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* This week's menu */}
      <Section
        id="menu"
        eyebrow="This week"
        title="A fixed menu for every weekday"
        intro="Same day, same dish, every week, so you can plan around it. The kitchen sometimes adds a special."
      >
        {week ? (
          <WeekMenuGrid week={week} />
        ) : (
          <p className="rounded-2xl border border-line bg-paper p-5 text-ink-soft">
            This week’s menu isn’t available right now. Please check back shortly.
          </p>
        )}
        <div className="mt-6">
          <ButtonLink href="/menu" variant="secondary">
            Full menu with details
          </ButtonLink>
        </div>
      </Section>

      {/* Plans */}
      <Section
        id="plans"
        eyebrow="Plans"
        title="Simple plans, no surprises"
        intro="Pay by UPI. Skipped meals carry forward, so you get every meal you paid for."
      >
        {subscribable.length > 0 ? (
          <PlanCards plans={subscribable} />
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
      </Section>

      {/* Why protein */}
      <Section eyebrow="Why protein" title="Why we build every meal around protein">
        <ul className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {WHY.map((w) => (
            <li key={w.title} className="flex gap-4">
              <span
                aria-hidden
                className="mt-1 size-3 shrink-0 rotate-45 rounded-sm border-2 border-ink bg-sun"
              />
              <div className="flex flex-col gap-1">
                <h3 className="text-lg font-bold">{w.title}</h3>
                <p className="text-ink-soft">{w.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {/* App + iPhone */}
      <Section eyebrow="On any phone" title="Manage your meals from your phone">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-3xl border-2 border-ink bg-paper p-6">
            <h3 className="text-xl font-bold">iPhone, or anything with a browser</h3>
            <p className="text-ink-soft">
              Sign in with your mobile number to see today’s meal, skip days, add extras, book
              single meals and pay. On iPhone, tap <strong>Share</strong> and then{' '}
              <strong>Add to Home Screen</strong> to open Way2meal like an app.
            </p>
            <ButtonLink href="/app" prefetch={false} className="mt-auto w-fit">
              Sign in on the web
            </ButtonLink>
          </div>
          <div className="flex flex-col gap-3 rounded-3xl border-2 border-ink bg-ink p-6 text-cream">
            <h3 className="text-xl font-bold">Android app</h3>
            <p className="text-cream/80">
              The same account works in the Android app and on this website, so you can switch any
              time.
            </p>
            {SITE.androidAppUrl ? (
              <ButtonLink href={SITE.androidAppUrl} className="mt-auto w-fit">
                Get the Android app
              </ButtonLink>
            ) : (
              <p className="mt-auto text-sm text-sun">Coming soon to Google Play.</p>
            )}
          </div>
        </div>
      </Section>

      {/* FAQ */}
      <Section eyebrow="Questions" title="Good to know">
        <Faq items={faqItems(config, plans)} />
      </Section>

      {/* Final CTA */}
      <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6 sm:pt-28">
        <div className="flex flex-col items-start gap-6 rounded-[2rem] border-2 border-ink bg-sun p-8 shadow-sticker sm:p-12 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-2">
            <h2 className="text-3xl font-extrabold sm:text-4xl">{SITE.tagline}</h2>
            <p className="text-lg">Order today and start as early as tomorrow.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/plans" variant="dark" className="text-base">
              Choose a plan
            </ButtonLink>
            <ButtonLink
              href={whatsappLink(
                config?.whatsappNumber,
                'Hi Way2meal, I would like to know more about your meal plans.',
              )}
              variant="secondary"
              className="text-base"
            >
              Chat on WhatsApp
            </ButtonLink>
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-faint">
          Already a customer?{' '}
          <Link href="/app" prefetch={false} className="underline">
            Open your account
          </Link>
          .
        </p>
      </section>
    </>
  );
}
