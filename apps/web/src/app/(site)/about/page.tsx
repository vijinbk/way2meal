import type { Metadata } from 'next';
import Image from 'next/image';
import { PageHero, Section } from '@/components/site/sections';
import { ButtonLink } from '@/components/ui';

export const metadata: Metadata = {
  title: 'About us',
  description:
    'Way2meal is a Calicut cloud kitchen making science-based, protein-focused meals for people who want to eat well without compromise.',
  alternates: { canonical: '/about' },
};

const REASONS = [
  [
    'Built around protein',
    'Every meal has 35 g+ protein, so your diet supports your goals instead of fighting them.',
  ],
  [
    'Portion control made simple',
    'Each meal is portioned at 350–450 kcal, so you eat the right amount every time.',
  ],
  ['Fresh and hygienic', 'Cooked fresh every day with quality ingredients, packed with care.'],
  [
    'Food you look forward to',
    'Biriyani, mandi, noodles, pasta: favourite dishes, made to fit a healthy plan.',
  ],
  [
    'Results-oriented',
    'Consistent meals, day after day, are what make a change in your body and energy.',
  ],
  ['Flexible', 'Skip a day when life gets in the way. The meal moves to the end of your plan.'],
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About us"
        title="Healthy living shouldn’t mean compromise"
        intro="Way2meal helps people change their bodies and their habits with meals that are high in protein, sensibly portioned and genuinely good to eat."
      />
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-14 sm:px-6 md:grid-cols-[1.3fr_1fr]">
        <div className="flex flex-col gap-4 text-lg text-ink-soft">
          <p>
            Whether you want to lose weight, gain weight, stay fit or go through a full
            transformation, what you eat every day matters most. But cooking balanced, high-protein
            meals around work is hard, and eating out rarely fits the plan.
          </p>
          <p>
            So we do the cooking. From our cloud kitchen in Perumanna, Calicut, we prepare a fixed
            menu for each weekday, lunch and dinner, and deliver it to homes and offices nearby.
          </p>
          <p className="font-display text-2xl font-bold text-ink">Eat smart. Live healthy.</p>
        </div>
        <div className="rounded-[2rem] border-2 border-ink bg-sun p-10 shadow-sticker">
          <Image src="/logo-mark.svg" alt="" width={132} height={120} className="mx-auto w-48" />
        </div>
      </div>

      <Section eyebrow="Why choose us" title="What makes Way2meal different">
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {REASONS.map(([title, body]) => (
            <li
              key={title}
              className="flex flex-col gap-2 rounded-3xl border-2 border-ink bg-paper p-6"
            >
              <h3 className="text-xl font-bold">{title}</h3>
              <p className="text-ink-soft">{body}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/menu">See this week’s menu</ButtonLink>
          <ButtonLink href="/plans" variant="secondary">
            Plans & prices
          </ButtonLink>
        </div>
      </Section>
    </>
  );
}
