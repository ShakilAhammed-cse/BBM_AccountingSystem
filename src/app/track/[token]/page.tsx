import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import TrackingView from '@/components/TrackingView';
import {sql} from '@/lib/db';
import {BRAND} from '@/lib/format';
import {getParcel, parcelEvents} from '@/lib/parcels';

export const metadata: Metadata = {title: 'Track your parcel', description: 'Parcel status', robots: {index: false, follow: false}};

/** Open to anyone with the link, so it shows no customer name, phone, address or product. */
export default async function Track({params}: {params: Promise<{token: string}>}) {
  const {token} = await params;
  if (!/^[0-9a-f]{32}$/.test(token)) notFound();
  const [row] = await sql`SELECT t.id, t.order_no, s.name shop FROM parcels p JOIN transactions t ON t.id = p.transaction_id LEFT JOIN shops s ON s.id = t.shop_id
    WHERE p.token = ${token} AND p.state = 'booked' AND t.deleted_at IS NULL`;
  const parcel = row && await getParcel(row.id);
  if (!parcel) notFound();
  return <main lang="en" className="mx-auto max-w-4xl space-y-4 px-3 py-6 sm:px-6">
    <header className="rounded-2xl bg-emerald-800 p-5 text-white"><p className="text-sm">{row.shop || BRAND}</p><h1 className="text-2xl font-extrabold">Track your parcel</h1><p className="text-base">Order #{Number(row.order_no)}</p></header>
    <TrackingView parcel={parcel} events={await parcelEvents(row.id)}/>
    <p className="text-center text-sm text-slate-600">Delivered by Pathao Courier. Reload this page to see the latest update.</p>
  </main>;
}
