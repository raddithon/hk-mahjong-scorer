import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '廣東麻雀計分 | HK Mahjong Scorer',
    short_name: '麻雀計分',
    description: 'Bilingual Hong Kong Mahjong score calculator (三番起糊 · 中文/EN)',
    start_url: '/',
    display: 'standalone',
    background_color: '#022c22',
    theme_color: '#022c22',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}