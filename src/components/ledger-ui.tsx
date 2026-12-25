import {Chip, Empty, Field, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import MemoAmount from '@/components/MemoAmount';
import {StayForm} from '@/components/Popup';
import {ConfirmButton, FilterForm, LiveTotal} from '@/components/controls';
import {DATE_PRESETS, taka, today} from '@/lib/domain';
import {PAYMENTS, TYPE_META, bnShortDate, isIncome} from '@/lib/format';
import type {Txn} from '@/lib/ledger';
import type {ReactNode} from 'react';
import Link from 'next/link';

type Option = {id: string; name: string};
const Options = ({items}: {items: Option[]}) => <>{items.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</>;

/** Date, shop and staff filters used by the sales, expense, ledger and report pages. */
export function RangeFilter({path, range, from, to, shop, shops, sub, subs, staff, people, search, children}: {
  path: string; range: string; from: string; to: string; shop?: string; shops?: Option[]; sub?: string; subs?: (Option & {shop: string})[]; staff?: string; people?: Option[]; search?: string; children?: ReactNode;
}) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
    <FilterForm key={[range, from, to, shop, sub, staff, search].join()} className="grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
      <Field label="সময়"><select name="range" defaultValue={range} className={inputCls}><option value="">নির্দিষ্ট তারিখ / সব</option>{DATE_PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      <Field label="থেকে"><input type="date" name="from" defaultValue={range ? '' : from} className={inputCls}/></Field>
      <Field label="পর্যন্ত"><input type="date" name="to" defaultValue={range ? '' : to} className={inputCls}/></Field>
      {shops && <Field label="দোকান"><select name="shop" defaultValue={shop} className={inputCls}><option value="">সব দোকান</option><Options items={shops}/></select></Field>}
      {subs && <Field label="সাব-দোকান"><select name="sub" defaultValue={sub} className={inputCls}><option value="">সব সাব-দোকান</option>{subs.map(s => <option key={s.id} value={s.id}>{shop ? s.name : `${s.shop} → ${s.name}`}</option>)}</select></Field>}
      {people && <Field label="স্টাফ"><select name="staff" defaultValue={staff} className={inputCls}><option value="">সব স্টাফ</option><Options items={people}/></select></Field>}
      {children}
      {search !== undefined && <Field label="সার্চ"><input name="q" defaultValue={search} placeholder="লিখে খুঁজুন" className={inputCls}/></Field>}
      <div className="flex gap-2"><button className={btnPrimary}>দেখুন</button><Link href={path} className="btn secondary">রিসেট</Link></div>
    </FilterForm>
  </div>;
}

type EntryProps = {types: [string, string][]; shops: Option[]; people: Option[]} & ({action: (fd: FormData) => Promise<void>; popup?: false} | {action: (fd: FormData) => Promise<{error: string}>; popup: true});
/** Entry form for manual rows. `types` limits what can be entered on a page; in a popup an error keeps what was typed. */
export function EntryForm(props: EntryProps) {
  const {types, shops, people} = props;
  const sale = types.length === 1 && types[0][0] === 'sale';
  const fields = <div className="space-y-3">
    <div className="grid grid-cols-2 gap-3">
      <Field label="তারিখ *"><input type="date" name="date" required defaultValue={today()} className={inputCls}/></Field>
      {sale ? <input type="hidden" name="type" value="sale"/> : <Field label="ধরন *"><select name="type" className={inputCls}>{types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>}
      <Field label="দোকান *"><select name="shop_id" required defaultValue={shops.length === 1 ? shops[0].id : ''} className={inputCls}><option value="">নির্বাচন করুন</option><Options items={shops}/></select></Field>
      <Field label="স্টাফ (থাকলে)"><select name="staff_id" className={inputCls}><option value="">নেই</option><Options items={people}/></select></Field>
    </div>
    {sale ? <>
      <Field label="পণ্য *"><input name="product" required className={inputCls}/></Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="পরিমাণ"><input name="quantity" inputMode="numeric" defaultValue="1" className={inputCls}/></Field>
        <Field label="দর *"><input name="unit_price" inputMode="decimal" required className={inputCls}/></Field>
        <Field label="ডেলিভারি চার্জ"><input name="delivery_charge" inputMode="decimal" className={inputCls}/></Field>
      </div>
      <Field label="মোট বিক্রয়"><LiveTotal price="unit_price"/></Field>
      <Field label="বিবরণ"><input name="title" className={inputCls}/></Field>
    </> : <>
      <Field label="খাত"><input name="category" list="entry-categories" placeholder="যেমন: অফিস ভাড়া, মার্কেটিং" className={inputCls}/></Field>
      <datalist id="entry-categories">{['অফিস ভাড়া', 'বিদ্যুৎ ও ইউটিলিটি', 'ইন্টারনেট বিল', 'মার্কেটিং', 'প্যাকেজিং', 'পরিবহন', 'চা-নাস্তা', 'অফিস সামগ্রী', 'মেরামত'].map(c => <option key={c} value={c}/>)}</datalist>
      <Field label="বিবরণ"><input name="title" className={inputCls}/></Field>
      <Field label="পরিমাণ (৳) *"><input name="amount" inputMode="decimal" required className={inputCls}/></Field>
    </>}
    <Field label="পেমেন্ট মাধ্যম"><select name="payment_method" className={inputCls}>{PAYMENTS.map(p => <option key={p}>{p}</option>)}</select></Field>
    <button className={`${btnPrimary} w-full`}>💾 সেভ করুন</button>
  </div>;
  return props.popup ? <StayForm action={props.action}>{fields}</StayForm> : <form action={props.action}>{fields}</form>;
}

export function TxnTable({rows, remove, memos, max = 'max-h-[640px]'}: {rows: Txn[]; memos?: Set<string>; remove?: (fd: FormData) => Promise<void>; max?: string}) {
  if (!rows.length) return <Empty text="এই ফিল্টারে কোনো এন্ট্রি নেই"/>;
  return <div className={`scroll-hint overflow-auto ${max}`}><table className="min-w-full">
    <thead className="sticky top-0 z-10 bg-slate-50"><tr><Th>তারিখ / #</Th><Th>ধরন</Th><Th>খাত</Th><Th>বিবরণ</Th><Th>স্টাফ</Th><Th>মাধ্যম</Th><Th className="text-right">পরিমাণ</Th><Th/></tr></thead>
    <tbody className="divide-y divide-slate-100">{rows.map(t => <tr key={t.key} className="hover:bg-slate-50">
      <Td><span className="text-xs font-semibold">{bnShortDate(t.date)}</span><span className="block font-mono text-[13px] text-slate-500">{t.ref}</span></Td>
      <Td><Chip className={TYPE_META[t.type].chip}>{TYPE_META[t.type].label}</Chip></Td>
      <Td className="text-xs">{t.category}</Td>
      <Td className="max-w-[240px] truncate text-xs">{t.description || '—'}</Td>
      <Td className="text-xs">{t.staff ?? '—'}</Td>
      <Td className="text-[13px] text-slate-600">{t.payment || '—'}</Td>
      <Td className={`text-right font-bold ${isIncome(t.type) ? 'text-emerald-600' : 'text-rose-600'}`}>{t.memo ? <MemoAmount {...t.memo} amount={t.amount} memos={memos} prefix="−"/> : <>{isIncome(t.type) ? '+' : '−'}{taka(t.amount)}</>}</Td>
      <Td>{t.source === 'auto' ? <span title="অর্ডার বা বেতন থেকে নিজে থেকে এসেছে" className="rounded bg-emerald-100 px-1 text-[13px] font-bold text-emerald-700">A</span>
        : remove && t.entryId && <form action={remove}><input type="hidden" name="id" value={t.entryId}/><ConfirmButton message={`${t.ref} এন্ট্রিটি মুছবেন?`} className="text-[13px] font-semibold text-rose-500 hover:underline">মুছুন</ConfirmButton></form>}</Td>
    </tr>)}</tbody>
  </table></div>;
}
