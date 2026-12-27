import Link from 'next/link';
import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import AppShell from '@/components/AppShell';
import CopyButton from '@/components/CopyButton';
import {OpenInPathao} from '@/components/PathaoCancel';
import SubmitButton from '@/components/SubmitButton';
import TrackingView from '@/components/TrackingView';
import {ConfirmButton} from '@/components/controls';
import {Card, Notice, PageHeader, Panel, inputCls} from '@/components/ui';
import {requireUser} from '@/lib/auth';
import {can, taka} from '@/lib/domain';
import {bookParcel, bookingDraft, getParcel, parcelEvents, refreshParcel} from '@/lib/parcels';
import {pathaoConfig} from '@/lib/pathao';
import {codAmount, dhakaDateTime, parcelEnded} from '@/lib/pathao-meta';
import {finish, idParam, type Query} from '@/lib/pages';

export default async function OrderTracking({params, searchParams}: {params: Promise<{id: string}>; searchParams: Promise<Query>}) {
  const user = await requireUser(), id = idParam((await params).id), q = await searchParams;
  const draft = id && await bookingDraft(id);
  if (!draft) notFound();
  const o = draft.order;
  if (user.role === 'staff' && o.created_by !== user.id && o.staff_id !== user.id) notFound();
  const parcel = await getParcel(id), canEdit = can(user, 'edit_transactions'), config = pathaoConfig();

  async function book(fd: FormData) {
    'use server';
    const u = await requireUser();
    await finish(`/transactions/${id}`, () => bookParcel(u, id, fd.get('again') === '1'));
  }
  async function refresh() {
    'use server';
    const u = await requireUser();
    await finish(`/transactions/${id}`, async () => {
      const row = await bookingDraft(id);
      if (!row || (u.role === 'staff' && row.order.created_by !== u.id && row.order.staff_id !== u.id)) throw Error('অনুমতি নেই');
      return refreshParcel(id);
    });
  }

  const back = <Link href={`/transactions?order=${Number(o.order_no)}`} className="btn secondary">← অর্ডার লিস্ট</Link>;
  if (parcel?.state === 'booked') {
    const h = await headers(), host = h.get('x-forwarded-host') ?? h.get('host') ?? '';
    const link = `${h.get('x-forwarded-proto') ?? (/^(localhost|127\.)/.test(host) ? 'http' : 'https')}://${host}/track/${parcel.token}`;
    const cod = codAmount(Number(o.sale), Number(o.advance), o.cod_amount);
    return <AppShell user={user}><div lang="en" className="space-y-4">
      <PageHeader title={`Order #${Number(o.order_no)} Tracking`} subtitle={`${o.customer} • ${o.phone}`} action={back}/>
      <Notice ok={q.ok} error={q.error}/>
      <Card className="p-5"><label className="mb-1 block text-sm font-bold text-slate-700" htmlFor="track-link">Customer tracking link</label>
        <div className="flex flex-wrap gap-2"><input id="track-link" readOnly value={link} className={`${inputCls} min-w-0 flex-1`}/><CopyButton text={link}/><a href={link} target="_blank" rel="noreferrer" className="btn secondary">Open</a></div></Card>
      {draft.status === 'cancelled' && !parcelEnded(parcel.status) && <div className="notice error">This order is cancelled here, but the parcel is still running at Pathao. Cancel it in the Pathao merchant app too.</div>}
      {cod !== parcel.cod && <div className="notice error">This order was edited after booking. COD here is now {taka(cod)}, but Pathao was told {taka(parcel.cod)}. Change it in the Pathao panel too.</div>}
      <div className="flex flex-wrap items-center gap-3"><form action={refresh}><SubmitButton busy="Checking…" className="btn">🔄 Refresh Tracking</SubmitButton></form><OpenInPathao parcel={{consignment: parcel.consignment_id!, account: parcel.account}} className="btn secondary"/>
        <span className="text-sm text-slate-600">{parcel.checked_at ? `Last checked ${dhakaDateTime(parcel.checked_at)}` : 'Updates arrive automatically'}{parcel.delivery_fee != null && ` • Courier charge ${taka(parcel.delivery_fee + (parcel.cod_fee ?? 0))}${parcel.cod_fee ? ` (delivery ${taka(parcel.delivery_fee)} + COD fee ${taka(parcel.cod_fee)})` : ''}`}</span></div>
      <TrackingView parcel={parcel} events={await parcelEvents(id)}/>
    </div></AppShell>;
  }

  const unsure = parcel?.state === 'unknown' || parcel?.stale, busy = parcel?.state === 'booking' && !parcel.stale;
  const problems = draft.problems;
  const rows: [string, string][] = [['Order ID', `#${Number(o.order_no)}`], ['কাস্টমার', draft.customer], ['মোবাইল', draft.phone || o.phone || '—'], ['ঠিকানা', draft.address || '—'], ['পণ্য', o.product],
    ['ওজন', `${draft.grams / 1000} কেজি`], ['পিকআপ', [o.shop, o.subcategory].filter(Boolean).join(' › ') + (draft.storeId ? ` (Store ${draft.storeId})` : '')], ['পাঠাও অ্যাকাউন্ট', draft.account || '—'], ['COD', taka(draft.cod)]];
  return <AppShell user={user}><div className="space-y-4">
    <PageHeader title={`অর্ডার #${Number(o.order_no)} পাঠাওয়ে পাঠান`} subtitle="সব তথ্য মিলিয়ে দেখে তারপর পাঠান।" action={back}/>
    <Notice ok={q.ok} error={q.error}/>
    {config.ready && !config.live && <div className="notice">এখন টেস্ট (Sandbox) মোডে আছে, আসল পার্সেল বুক হবে না।</div>}
    {busy && <div className="notice">বুকিং চলছে, একটু পরে পেজটি আবার খুলুন।</div>}
    {unsure && <div className="notice error">আগের চেষ্টায় পাঠাও থেকে উত্তর আসেনি। অর্ডারটি পাঠাও প্যানেলে আছে কি না আগে দেখুন। সেখানে থাকলে আবার পাঠাবেন না।{parcel?.error && <span className="block">{parcel.error}</span>}</div>}
    <Panel title="পাঠাওয়ে যা যাবে"><dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{rows.map(([k, v]) => <div key={k}><dt className="text-sm text-slate-600">{k}</dt><dd className="text-base font-bold text-slate-900">{v}</dd></div>)}</dl>
      {problems.length > 0 && <div className="notice error mt-4"><b>আগে এগুলো ঠিক করুন:</b><ul className="ml-5 list-disc">{problems.map(p => <li key={p}>{p}</li>)}</ul></div>}
      <div className="mt-4 flex flex-wrap gap-2">
        {canEdit && !problems.length && !busy && <form action={book}>{unsure ? <><input type="hidden" name="again" value="1"/><ConfirmButton message="পাঠাও প্যানেলে দেখেছেন যে অর্ডারটি সেখানে নেই?" className="btn danger">প্যানেলে নেই, আবার পাঠান</ConfirmButton></> : <SubmitButton busy="পাঠানো হচ্ছে…" className="btn success">🚚 পাঠাওয়ে পাঠান</SubmitButton>}</form>}
        {canEdit && <Link href={`/transactions/${id}/edit`} className="btn secondary">Edit</Link>}
      </div></Panel>
  </div></AppShell>;
}
