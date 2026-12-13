import type { Metadata } from 'next';
import Image from 'next/image';
import { NumberCard, PageHero, Section } from '@/components/site/sections';
import { ButtonLink } from '@/components/ui';

export const metadata: Metadata = {
  title: 'About us',
  description:
    'Way2meal is a Calicut cloud kitchen making science-based, protein-focused meals for people who want to eat well without compromise.',
  alternates: { canonical: '/about' },
};

const REASONS: [string, string, string][] = [
  [
    'Built around',
    'protein',
    'Every meal has 35 g+ protein, so your diet supports your goals instead of fighting them.',
  ],
  [
    'Portion',
    'controlled',
    'Each meal is portioned at 350–450 kcal, so you eat the right amount every time.',
  ],
  ['Fresh &', 'hygienic', 'Cooked fresh every day with quality ingredients, packed with care.'],
  [
    'Food you',
    'look forward to',
    'Biriyani, mandi, noodles, pasta: favourite dishes, made to fit a healthy plan.',
  ],
  [
    'Results',
    'oriented',
    'Consistent meals, day after day, are what change your body and your energy.',
  ],
  [
    'Flexible',
    'by design',
    'Skip a day when life gets in the way. The meal moves to the end of your plan.',
  ],
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About us"
        title="Healthy living."
        accent="No compromise."
        intro="Way2meal helps people change their bodies and their habits with meals that are high in protein, sensibly portioned and genuinely good to eat."
      />
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-5 text-lg text-smoke">
          <p>
            Whether you want to lose weight, gain weight, stay fit or go through a full
            transformation, what you eat every day matters most. But cooking balanced, high-protein
            meals around work is hard, and eating out rarely fits the plan.
          </p>
          <p>
            So we do the cooking. From our cloud kitchen in Perumanna, Calicut, we prepare a fixed
            menu for each weekday, lunch and dinner, and deliver it to homes and offices nearby.
          </p>
          <blockquote className="border-l-4 border-sun pl-5 font-display text-3xl font-black uppercase italic text-white">
            Eat smart. Live healthy.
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

      <Section tone="night-2" eyebrow="Why choose us" title="What makes us" accent="different.">
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {REASONS.map(([title, accent, body], i) => (
            <NumberCard key={title} n={i + 1} title={title} accent={accent}>
              {body}
            </NumberCard>
          ))}
        </ul>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/menu">See this week’s menu</ButtonLink>
          <ButtonLink href="/plans" variant="outline">
            Plans & prices
          </ButtonLink>
        </div>
      </Section>
    </>
  );
}
