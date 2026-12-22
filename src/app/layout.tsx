import './globals.css';
import type {Metadata, Viewport} from 'next';
import {BRAND, TAGLINE} from '@/lib/format';

export const metadata: Metadata = {
  title: `${BRAND} — ${TAGLINE}`,
  description: 'অর্ডার খাতা, বিক্রয় ও খরচ, স্টাফ পারফরম্যান্স, বেতন-হাজিরা এবং রিপোর্ট',
  applicationName: BRAND,
  appleWebApp: {capable: true, statusBarStyle: 'black-translucent', title: BRAND},
};
export const viewport: Viewport = {width: 'device-width', initialScale: 1, themeColor: '#047857'};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="bn"><body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body></html>;
}
