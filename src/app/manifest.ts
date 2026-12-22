import type {MetadataRoute} from 'next';
import {BRAND, TAGLINE} from '@/lib/format';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND} — ${TAGLINE}`, short_name: BRAND, start_url: '/dashboard', scope: '/', display: 'standalone',
    background_color: '#f8fafc', theme_color: '#047857', lang: 'bn',
    icons: [{src: '/icon-192.png', sizes: '192x192', type: 'image/png'}, {src: '/icon-512.png', sizes: '512x512', type: 'image/png'}],
    shortcuts: [{name: 'অর্ডার খাতা', url: '/transactions'}, {name: 'বিক্রয় খাতা', url: '/sales'}, {name: 'খরচ খাতা', url: '/expenses'}, {name: 'রিপোর্ট', url: '/reports'}],
  };
}
