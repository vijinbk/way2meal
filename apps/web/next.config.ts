import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  /** Keep links to the old WordPress site working (search results, shared links). */
  async redirects() {
    return [
      { source: '/about-us', destination: '/about', permanent: true },
      { source: '/about-us/', destination: '/about', permanent: true },
      { source: '/contact-us', destination: '/contact', permanent: true },
      { source: '/contact-us/', destination: '/contact', permanent: true },
      { source: '/products', destination: '/menu', permanent: true },
      { source: '/products/', destination: '/menu', permanent: true },
      { source: '/our-menu', destination: '/menu', permanent: true },
      { source: '/our-menu/', destination: '/menu', permanent: true },
      { source: '/disclaimer', destination: '/terms', permanent: true },
      { source: '/disclaimer/', destination: '/terms', permanent: true },
    ];
  },
};

export default nextConfig;
