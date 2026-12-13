import type { MetadataRoute } from 'next';

/** Lets iPhone and Android users add the site to their home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Way2meal',
    short_name: 'Way2meal',
    description: 'High-protein diet meals, delivered. Manage your plan, skip days and pay.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#fff7e3',
    theme_color: '#fff7e3',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
