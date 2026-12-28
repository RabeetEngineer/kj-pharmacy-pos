import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'KJ Pharmacy POS',
    short_name: 'KJ Pharma',
    description: 'Multi-tenant, offline-first Pharmacy & Medical Store POS SaaS',
    start_url: '/pos',
    display: 'standalone',
    background_color: '#EEF4F6',
    theme_color: '#0E7C86',
    icons: [
      {
        src: '/favicon.ico',
        sizes: 'any',
        type: 'image/x-icon',
      },
    ],
  };
}
