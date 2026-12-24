import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {PopupButton, StayForm} from '@/components/Popup';
import SubmitButton from '@/components/SubmitButton';
import {CsvButton} from '@/components/controls';
import {RangeFilter} from '@/components/ledger-ui';
import {Chip, Empty, Field, Notice, PageHeader, Panel, Stat, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import {sum} from '@/lib/agg';
import {requireUser} from '@/lib/auth';
import {can, num, taka, today} from '@/lib/domain';
import {bnDate} from '@/lib/format';
import {activeStaff, allShops, allSubShops, attempt, finish, idParam, rangeFrom, type Query} from '@/lib/pages';
import {CONDITIONS, addReturn, isCondition, listReturns, returnableOrders, saveReturn, type Condition} from '@/lib/returns';

const CHIP: Record<Condition, string> = {waiting: 'bg-amber-50 text-amber-900 ring-amber-300', good: 'bg-emerald-50 text-emerald-800 ring-emerald-300', damaged: 'bg-rose-50 text-rose-700 ring-rose-300'};
const KINDS = Object.keys(CONDITIONS) as Condition[];
const Details = ({condition, received, note}: {condition: Condition; received: string; note: string}) => <>
  <Field label="পণ্যের অবস্থা"><select name="condition" defaultValue={condition} className={inputCls}>{KINDS.map(k => <option key={k} value={k}>{CONDITIONS[k]}</option>)}</select></Field>
  <Field label="হাতে পেয়েছেন (তারিখ)"><input type="date" name="received_on" defaultValue={received} className={inputCls}/></Field>
  <Field label="মন্তব্য / কেন ফেরত এলো"><input name="note" maxLength={300} defaultValue={note} className={inputCls}/></Field>
</>;

export default async function Returns({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner', 'admin']), q = await searchParams, canEdit = can(user, 'edit_transactions');
  const {range, from, to} = rangeFrom(q), shop = idParam(q.shop), staff = idParam(q.staff), search = (q.q || '').trim(), key = search.toLowerCase();
  const subs = await allSubShops(shop), sub = subs.find(s => s.id === q.sub)?.id ?? '', kind = isCondition(q.condition) ? q.condition : '';
  const all = (await listReturns({shop, sub, staff})).filter(o => (!from || o.returned_on >= from) && (!to || o.returned_on <= to)
    && (!key || `#${o.order_no} ${o.product} ${o.customer} ${o.phone} ${o.consignment_id ?? ''} ${o.return_note}`.toLowerCase().includes(key)));
  const list = all.filter(o => !kind || o.condition === kind), of = (k: Condition) => all.filter(o => o.condition === k);
  const pieces = (rows: typeof all) => `${num(sum(rows, o => o.quantity ?? 1))} পিস • কেনা দাম ${taka(sum(rows, o => o.purchase))}`;

  async function add(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); return attempt(async () => ({path: '/returns', ok: await addReturn(u, fd)})); }
  async function save(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish(`/returns?${new URLSearchParams(String(fd.get('back') ?? ''))}`, () => saveReturn(u, fd)); }
  const back = new URLSearchParams(Object.entries({range, from: range ? '' : from, to: range ? '' : to, shop, sub, staff, q: search, condition: kind}).filter(([, v]) => v)).toString();
  const csv = [['রিটার্নের তারিখ', 'অর্ডার', 'পণ্য', 'পরিমাণ', 'কাস্টমার', 'মোবাইল', 'দোকান', 'সাব-দোকান', 'স্টাফ', 'কেনা দাম', 'বিক্রয়মূল্য', 'অবস্থা', 'হাতে পেয়েছেন', 'মন্তব্য'],
    ...list.map(o => [o.returned_on, o.order_no, o.product, o.quantity ?? 1, o.customer, o.phone, o.shop, o.subcategory ?? '', o.seller ?? '', o.purchase / 100, o.sale / 100, CONDITIONS[o.condition], o.received_on ?? '', o.return_note])];

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="রিটার্ন লিস্ট" subtitle="যে পণ্যগুলো ফেরত এসেছে। কোনো অর্ডার রিটার্ন হলে এখানে নিজে থেকেই চলে আসে।" badge={`${num(all.length)} রিটার্ন`} action={<>
      {canEdit && <PopupButton key={q.ok ?? ''} label="➕ রিটার্ন যোগ করুন" className={btnPrimary} title="↩️ রিটার্ন যোগ" subtitle="অর্ডারটির স্ট্যাটাস রিটার্ন হয়ে যাবে, বিক্রয় ও স্টাফের কমিশন থেকে বাদ যাবে">
        <StayForm action={add} className="space-y-3"><div className="space-y-3">
          <Field label="কোন অর্ডার *"><input name="order" required list="returnable" autoComplete="off" placeholder="অর্ডার নম্বর, পণ্য বা কাস্টমারের নাম লিখে বেছে নিন" className={inputCls}/></Field>
          <datalist id="returnable">{(await returnableOrders()).map(o => <option key={o} value={o}/>)}</datalist>
          <Details condition="good" received={today()} note=""/>
          <button className={`${btnPrimary} w-full`}>💾 রিটার্ন সেভ করুন</button></div></StayForm>
      </PopupButton>}
      <CsvButton rows={csv} name={`returns-${today()}.csv`} className="btn secondary"/></>}/>
    <Notice ok={q.ok} error={q.error}/>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="মোট রিটার্ন" value={num(all.length)} sub={pieces(all)} tone="indigo" icon="↩️"/>
      <Stat label="এখনো হাতে আসেনি" value={num(of('waiting').length)} sub={pieces(of('waiting'))} tone="amber" icon="🚚"/>
      <Stat label="ভালো আছে" value={num(of('good').length)} sub={pieces(of('good'))} tone="green" icon="📦"/>
      <Stat label="নষ্ট / সমস্যা" value={num(of('damaged').length)} sub={pieces(of('damaged'))} tone="red" icon="⚠️"/>
    </div>
    <RangeFilter path="/returns" {...{range, from, to, shop, sub, subs, staff, search}} shops={await allShops()} people={await activeStaff()}><Field label="পণ্যের অবস্থা"><select name="condition" defaultValue={kind} className={inputCls}><option value="">সব</option>{KINDS.map(k => <option key={k} value={k}>{CONDITIONS[k]}</option>)}</select></Field></RangeFilter>
    <Panel title="ফেরত আসা পণ্য" subtitle={`${num(list.length)}টি${list.length > 300 ? ' • প্রথম 300টি দেখাচ্ছে' : ''}`} bodyClass="!px-0">{!list.length ? <Empty text="কোনো রিটার্ন নেই"/> : <div className="scroll-hint overflow-x-auto"><table className="min-w-full">
      <thead className="bg-slate-50"><tr><Th>তারিখ / অর্ডার</Th><Th>পণ্য</Th><Th>অবস্থা</Th>{canEdit && <Th/>}<Th>কাস্টমার</Th><Th>দোকান</Th><Th>স্টাফ</Th><Th>কেনা দাম</Th><Th>বিক্রয়মূল্য</Th></tr></thead>
      <tbody className="divide-y divide-slate-100">{list.slice(0, 300).map(o => <tr key={o.id}>
        <Td><span className="block text-sm">{bnDate(o.returned_on)}</span><Link href={`/transactions/${o.id}`} className="font-mono font-bold underline">#{o.order_no}</Link></Td>
        <Td className="min-w-[160px] font-semibold">{o.product}<span className="block text-sm font-normal text-slate-600">{num(o.quantity ?? 1)} পিস</span></Td>
        <Td className="min-w-[160px]"><Chip className={CHIP[o.condition]}>{CONDITIONS[o.condition]}</Chip>{o.received_on && <span className="block text-sm">পেয়েছেন {bnDate(o.received_on)}</span>}{o.return_note && <span className="block text-sm text-slate-600">{o.return_note}</span>}</Td>
        {canEdit && <Td><PopupButton key={`${o.condition}${o.received_on}${o.return_note}`} label="বদলান" className="btn secondary" title={`অর্ডার #${o.order_no}`} subtitle={o.product}>
          <form action={save} className="space-y-3"><input type="hidden" name="id" value={o.id}/><input type="hidden" name="back" value={back}/><Details condition={o.condition} received={o.received_on ?? today()} note={o.return_note}/><SubmitButton busy="সেভ হচ্ছে…" className={`${btnPrimary} w-full`}>💾 সেভ করুন</SubmitButton></form></PopupButton></Td>}
        <Td>{o.customer}<span className="block text-sm text-slate-600">{o.phone}</span></Td><Td>{o.shop}{o.subcategory && <span className="block text-sm text-slate-600">{o.subcategory}</span>}</Td><Td>{o.seller ?? '—'}</Td><Td>{taka(o.purchase)}</Td><Td>{taka(o.sale)}</Td></tr>)}</tbody></table></div>}</Panel>
  </div></AppShell>;
}
