/**
 * Business details shown on the public site. Taken from the previous
 * way2meal.com. Live data (menu, prices, cutoff, WhatsApp number) comes from
 * the API instead; these are the fallbacks and the parts the API doesn't hold.
 */
export const SITE = {
  name: 'Way2meal',
  url: (process.env.SITE_URL ?? 'https://way2meal.com').replace(/\/$/, ''),
  tagline: 'Eat smart. Live healthy.',
  description:
    'High-protein diet meals from our cloud kitchen in Calicut: 35 g+ protein, 350–450 kcal, a fixed menu for every weekday. Weekly and monthly lunch and dinner plans, delivered.',
  phone: '+91 97441 30074',
  /** Used when the API's WhatsApp setting is empty or unreachable. */
  whatsapp: '919744130074',
  email: 'waytomeal@gmail.com',
  address: {
    locality: 'Perumanna',
    city: 'Calicut',
    region: 'Kerala',
    postalCode: '673019',
    country: 'IN',
  },
  androidAppUrl: process.env.NEXT_PUBLIC_ANDROID_APP_URL ?? null,
} as const;

export function whatsappLink(number: string | null | undefined, text?: string): string {
  const digits = (number ?? '').replace(/\D/g, '') || SITE.whatsapp;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
