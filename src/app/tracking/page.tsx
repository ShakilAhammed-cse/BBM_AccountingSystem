import Link from 'next/link';
import AppShell from '@/components/AppShell';
import OrderDetail from '@/components/OrderDetail';
import {FilterForm} from '@/components/controls';
import {Chip, Empty, Field, PageHeader, Panel, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import {requireUser} from '@/lib/auth';
import {can, num, taka} from '@/lib/domain';
import {STATUS_META, bnDateLong, bnShortDate} from '@/lib/format';
import {listOrders} from '@/lib/ledger';
import {ORDER_STATUSES, STATUS_LABEL, isOrderStatus} from '@/lib/order-meta';
import {TONE_CHIP, eventMeta} from '@/lib/pathao-meta';
import {idParam, type Query} from '@/lib/pages';

const LIMIT = 400;

/** Every order's delivery status in one place; picking a row opens its details beside the list. */
export default async function Tracking({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(), q = await searchParams;
  const all = await listOrders({mine: user.role === 'staff' ? user.id : undefined});
  const status = isOrderStatus(q.status) ? q.status : '', text = (q.q || '').trim(), needle = text.toLowerCase();
  const rows = all.filter(o => (!status || o.status === status) && (!needle || `#${o.order_no} ${o.customer} ${o.phone} ${o.product} ${o.seller ?? ''} ${o.courier} ${o.consignment_id ?? ''}`.toLowerCase().includes(needle)));
  const open = all.find(o => o.id === idParam(q.id));
  const href = (p: Record<string, string>) => { const u = new URLSearchParams(Object.entries({status, q: text, ...p}).filter(([, v]) => v)); return `/tracking${u.size ? `?${u}` : ''}`; };
  const button = (s: string, label: string, count: number, dot?: string) => {
    const on = status === s;
    return <Link key={s} href={href({status: s})} scroll={false} aria-current={on ? 'true' : undefined} className={`rounded-2xl border p-3 transition ${on ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
      <span className="flex items-center gap-1.5 text-[13px] font-bold text-slate-600">{dot && <span className={`h-2 w-2 rounded-full ${dot}`}/>}{label}</span><span className="mt-1 block text-xl font-extrabold text-slate-800">{num(count)}</span></Link>;
  };
  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="ডেলিভারি ট্র্যাকিং" subtitle="স্ট্যাটাস বাটনে চাপলে শুধু ওই অর্ডারগুলো দেখাবে। যেকোনো অর্ডারে চাপলে তার ডিটেইল খুলবে।" badge={`${num(all.length)} অর্ডার`}/>
    <nav aria-label="স্ট্যাটাস" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{button('', 'সব অর্ডার', all.length)}{ORDER_STATUSES.map(s => button(s, STATUS_LABEL[s], all.filter(o => o.status === s).length, STATUS_META[s].dot))}</nav>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_430px]">
      <div id="detail" className="order-first scroll-mt-24 xl:sticky xl:top-4 xl:order-last xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
        {open ? <Panel title={`অর্ডার #${open.order_no}`} subtitle={bnDateLong(open.date)} action={<Link href={href({})} scroll={false} className="btn secondary">✕ বন্ধ</Link>}><OrderDetail o={open} canEdit={can(user, 'edit_transactions')} editHref={`/transactions?edit=${open.id}`}/></Panel>
          : <div className="hidden xl:block"><Panel title="অর্ডারের ডিটেইল"><Empty text="বাম দিকের তালিকা থেকে একটি অর্ডারে চাপুন"/></Panel></div>}
      </div>
      <Panel title="অর্ডার তালিকা" subtitle={rows.length > LIMIT ? `সর্বশেষ ${num(LIMIT)}টি দেখাচ্ছে, বাকিগুলো খুঁজে বের করুন` : `${num(rows.length)}টি অর্ডার`} bodyClass="!px-0 !pb-0">
        <div className="px-5 pb-4"><FilterForm key={status + text} className="flex flex-wrap items-end gap-2">{status && <input type="hidden" name="status" value={status}/>}<div className="min-w-0 flex-1"><Field label="খুঁজুন"><input name="q" defaultValue={text} placeholder="অর্ডার নং / নাম / ফোন / Consignment ID" className={inputCls}/></Field></div><button className={btnPrimary}>খুঁজুন</button></FilterForm></div>
        {!rows.length ? <Empty text="এখানে কোনো অর্ডার নেই"/> : <div className="scroll-hint max-h-[680px] overflow-auto"><table className="min-w-full">
          <thead className="sticky top-0 z-10 bg-slate-50"><tr><Th>অর্ডার</Th><Th>কাস্টমার</Th><Th>স্ট্যাটাস</Th><Th>টাকা</Th><Th>পণ্য</Th><Th>স্টাফ</Th><Th>কুরিয়ার</Th></tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.slice(0, LIMIT).map(o => <tr key={o.id} className={o.id === open?.id ? 'bg-emerald-50' : 'hover:bg-slate-50'}>
            <Td><Link prefetch={false} href={`${href({id: o.id})}#detail`} className="link font-mono">#{o.order_no}</Link><span className="block text-[13px] text-slate-600">{bnShortDate(o.date)}</span></Td>
            <Td><Link prefetch={false} href={`${href({id: o.id})}#detail`} className="block font-semibold text-slate-800">{o.customer}<span className="block text-[13px] font-normal text-slate-600">{o.phone || '—'}</span></Link></Td>
            <Td><Chip className={STATUS_META[o.status].chip}>{STATUS_LABEL[o.status]}</Chip>{o.parcel_state === 'booked' && <span className="mt-1 block"><Chip className={TONE_CHIP[eventMeta(o.parcel_status ?? '').tone ?? 'normal']}>{eventMeta(o.parcel_status ?? '').label}</Chip></span>}</Td>
            <Td className="font-semibold">{taka(o.sale)}</Td><Td><span className="block max-w-[180px] truncate" title={o.product}>{o.product}</span></Td><Td>{o.seller ?? '—'}</Td><Td>{o.courier || '—'}{o.consignment_id && <span className="block font-mono text-[13px] text-slate-600">{o.consignment_id}</span>}</Td></tr>)}</tbody>
        </table></div>}
      </Panel>
    </div>
  </div></AppShell>;
}
