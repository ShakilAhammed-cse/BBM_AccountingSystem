import Link from 'next/link';
import {CancelText, OpenInPathao} from '@/components/PathaoCancel';
import {Chip} from '@/components/ui';
import {num, taka} from '@/lib/domain';
import {STATUS_META, TYPE_META, bnDate, isIncome} from '@/lib/format';
import {liveParcel, orderTxns, type Order} from '@/lib/ledger';
import {STATUS_LABEL} from '@/lib/order-meta';
import {TONE_CHIP, eventMeta} from '@/lib/pathao-meta';

const STEPS = ['pending', 'confirmed', 'shipped', 'delivered'] as const;

/** One order in full: progress, details, how its profit is made up, and its ledger rows. */
export default function OrderDetail({o, canEdit, editHref}: {o: Order; canEdit: boolean; editHref: string}) {
  const at = STEPS.indexOf(o.status as typeof STEPS[number]), lost = at < 0, txns = orderTxns(o), booked = o.parcel_state === 'booked';
  const row = (label: string, value: string) => <div key={label} className="flex justify-between gap-3 border-b border-dashed border-slate-200 pb-1"><dt className="shrink-0 text-sm text-slate-600">{label}</dt><dd className="min-w-0 break-words text-right text-sm font-semibold text-slate-800">{value}</dd></div>;
  const money = (label: string, value: number, plus = false) => <div key={label} className="flex justify-between gap-3"><dt className="text-slate-600">{plus ? '' : '− '}{label}</dt><dd className={`font-semibold ${plus ? 'text-emerald-700' : 'text-rose-600'}`}>{taka(value)}</dd></div>;
  return <div className="space-y-4">
    <div className="rounded-xl bg-slate-50 p-3"><p className="mb-2 text-sm font-bold text-slate-700">ডেলিভারি অগ্রগতি</p>
      {lost ? <Chip className={STATUS_META[o.status].chip}>এই অর্ডারটি {STATUS_LABEL[o.status]}</Chip> : <ol className="grid grid-cols-4">{STEPS.map((s, i) => <li key={s} aria-current={i === at ? 'step' : undefined} className="relative flex flex-col items-center text-center">
        {i > 0 && <span className={`absolute right-1/2 top-4 h-1 w-full ${i <= at ? 'bg-emerald-500' : 'bg-slate-200'}`}/>}
        <span className={`relative flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${i === at ? 'bg-emerald-600 text-white ring-4 ring-emerald-200' : i < at ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-600'}`}>{i <= at ? '✓' : i + 1}</span>
        <span className={`mt-1.5 text-[13px] font-bold ${i <= at ? 'text-emerald-700' : 'text-slate-600'}`}>{STATUS_LABEL[s]}</span></li>)}</ol>}
      {o.delivered_on && <p className="mt-2 text-center text-sm font-semibold text-emerald-700">ডেলিভারির তারিখ: {bnDate(o.delivered_on)}</p>}
      {booked && <div className="mt-3 flex flex-wrap items-center justify-center gap-2"><Chip className={TONE_CHIP[eventMeta(o.parcel_status ?? '').tone ?? 'normal']}>{eventMeta(o.parcel_status ?? '').label}</Chip><Link href={`/transactions/${o.id}`} className="btn secondary">🚚 পাঠাও ট্র্যাকিং ও কাস্টমার লিংক</Link>{o.consignment_id && <OpenInPathao parcel={{consignment: o.consignment_id, account: ''}} className="btn secondary"/>}</div>}
      {o.status === 'cancelled' && liveParcel(o) && <div className="notice error mt-3"><CancelText parcel={liveParcel(o)!}/></div>}
    </div>
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <dl className="space-y-1.5">{[['দোকান / সাব-দোকান', [o.shop, o.subcategory].filter(Boolean).join(' › ')], ['কাস্টমার', o.customer], ['মোবাইল', o.phone], ['ঠিকানা', o.address], ['পণ্য', `${o.product}${(o.quantity ?? 1) > 1 ? ` × ${num(o.quantity)}` : ''}`]].map(([l, v]) => row(l!, v || '—'))}</dl>
      <dl className="space-y-1.5">{[['Selling Staff', o.seller], ['কুরিয়ার', o.courier], ['Consignment ID', o.consignment_id], ['অগ্রিম', taka(o.advance)], ['COD Amount', taka(o.cod)], ['নোট', o.notes]].map(([l, v]) => row(l!, v || '—'))}</dl>
    </div>
    <div className="rounded-xl border border-slate-200 p-3 text-sm"><p className="mb-1.5 font-bold text-slate-700">Net Profit হিসাব</p>
      <dl className="space-y-1">{money(o.delivery_charge ? `Selling Price (ডেলিভারি ${taka(o.delivery_charge)} সহ)` : 'Selling Price', o.sale, true)}{money('Purchase Price', o.purchase)}{money('Extra Expense', o.extra - o.courier_fee - o.other_cost)}{money('Other Cost', o.other_cost)}{money(o.cod_fee ? `Courier Charge (ডেলিভারি ${taka(o.courier_fee - o.cod_fee)} + COD ফি ${taka(o.cod_fee)})` : 'Courier Charge', o.courier_fee)}{money('Staff Commission', o.commission)}
        <div className="flex justify-between border-t border-slate-300 pt-1 text-base font-extrabold"><dt>= Net Profit</dt><dd className={o.net < 0 ? 'text-rose-600' : 'text-emerald-700'}>{taka(o.net)}</dd></div></dl>
      {!o.counted && <p className="mt-2 text-slate-600">{STATUS_LABEL[o.status]} অর্ডার, তাই এই বিক্রয় ও লাভ হিসাবে ধরা হয়নি।</p>}</div>
    <div><p className="mb-1.5 text-sm font-bold text-slate-700">মূল খাতার এন্ট্রি</p>{!txns.length ? <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">এই অর্ডারের কোনো এন্ট্রি খাতায় নেই।</p>
      : <ul className="space-y-1">{txns.map(t => <li key={t.key} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm"><span className="flex min-w-0 flex-wrap items-center gap-2"><Chip className={TYPE_META[t.type].chip}>{TYPE_META[t.type].label}</Chip>{t.category}</span><b className={isIncome(t.type) ? 'text-emerald-700' : 'text-rose-600'}>{isIncome(t.type) ? '+' : '−'}{taka(t.amount)}</b></li>)}</ul>}</div>
    {canEdit && <Link href={editHref} scroll={false} className="btn">✏️ Edit করুন</Link>}
  </div>;
}
