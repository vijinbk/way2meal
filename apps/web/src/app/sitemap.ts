import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/menu', '/plans', '/about', '/contact', '/privacy', '/terms'].map((path) => ({
    url: `${SITE.url}${path}`,
    changeFrequency: path === '/menu' ? 'weekly' : 'monthly',
    priority: path === '' ? 1 : 0.7,
  }));
}
