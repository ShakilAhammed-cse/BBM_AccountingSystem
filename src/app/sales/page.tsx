import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {DonutChart, HBarChart, TrendLineChart} from '@/components/charts';
import {EntryForm, RangeFilter} from '@/components/ledger-ui';
import {ConfirmButton} from '@/components/controls';
import {BarRow, Chip, Empty, ExcelLinks, Field, Notice, PageHeader, Panel, Stat, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import {buildSeries, groupSum, sum, type Flat} from '@/lib/agg';
import {requireUser} from '@/lib/auth';
import {addDays, num, taka, today} from '@/lib/domain';
import {canDeleteEntries, createEntry, deleteEntry} from '@/lib/entries';
import {STATUS_META, bnShortDate} from '@/lib/format';
import {listOrders, listTxns} from '@/lib/ledger';
import {ORDER_STATUSES, STATUS_LABEL} from '@/lib/order-meta';
import {activeShops, activeStaff, allShops, finish, idParam, rangeFrom, type Query} from '@/lib/pages';

type Sale = {key: string; sub: string; consignment: string; phone: string; ref: string; date: string; product: string; customer: string; quantity: number | null; courier: string; staff: string | null; status: string; counted: boolean;
  amount: number; purchase: number; courierFee: number; other: number; commission: number; net: number; entryId: string | null; payment: string};
const MANUAL = {label: 'সরাসরি বিক্রয়', color: '#0ea5e9', chip: 'bg-sky-50 text-sky-700 ring-sky-200'};
const outcome = (s: string) => (s === 'manual' ? MANUAL : {label: STATUS_LABEL[s as 'pending'], ...STATUS_META[s as 'pending']});

export default async function Sales({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner', 'admin']), q = await searchParams, now = today();
  const {range, from, to} = rangeFrom(q, 'this_month'), shop = idParam(q.shop), staff = idParam(q.staff), search = (q.q || '').trim();
  const filter = {from, to, shop, staff};
  const orders = await listOrders(filter);
  const direct = (await listTxns(user, filter, [])).filter(t => t.type === 'sale');
  const all: Sale[] = [
    ...orders.map(o => ({key: o.id, sub: o.subcategory ?? '', consignment: o.consignment_id ?? '', phone: o.phone, ref: `#${o.order_no}`, date: o.date, product: o.product, customer: o.customer, quantity: o.quantity, courier: o.courier, staff: o.seller, status: o.status as string, counted: o.counted,
      amount: o.sale, purchase: o.purchase, courierFee: o.courier_fee, other: o.extra - o.courier_fee, commission: o.commission, net: o.counted ? o.net : 0, entryId: null, payment: ''})),
    ...direct.map(t => ({key: t.key, sub: '', consignment: '', phone: '', ref: t.ref, date: t.date, product: t.description, customer: '', quantity: null, courier: '', staff: t.staff, status: 'manual', counted: true,
      amount: t.amount, purchase: 0, courierFee: 0, other: 0, commission: 0, net: t.amount, entryId: t.entryId, payment: t.payment})),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const sales = all.filter(s => s.counted), todays = sales.filter(s => s.date === now);
  const total = {amount: sum(sales, s => s.amount), purchase: sum(sales, s => s.purchase), courier: sum(sales, s => s.courierFee), other: sum(sales, s => s.other), commission: sum(sales, s => s.commission), net: sum(sales, s => s.net)};
  const outcomes = [...ORDER_STATUSES, 'manual'].map(s => ({s, rows: all.filter(r => r.status === s)})).filter(o => o.rows.length);
  const picked = outcomes.some(o => o.s === q.outcome) ? q.outcome! : '';
  const key = search.toLowerCase();
  const list = all.filter(s => (!picked || s.status === picked) && (!key || `${s.ref} ${s.product} ${s.customer} ${s.phone} ${s.consignment} ${s.staff ?? ''}`.toLowerCase().includes(key)));

  const first = from || all.at(-1)?.date || now, last = to || (all[0]?.date > now ? all[0].date : now);
  const trend = buildSeries(sales.flatMap((s): Flat[] => [{date: s.date, type: 'sale', amount: s.amount}, {date: s.date, type: 'expense', amount: s.amount - s.net}]), first < addDays(last, -61) ? addDays(last, -61) : first, last, 'day');
  const months = buildSeries(sales.map((s): Flat => ({date: s.date, type: 'sale', amount: s.amount})), first < addDays(last, -365) ? addDays(last, -365) : first, last, 'month');
  const couriers = groupSum(sales.filter(s => s.courier), s => s.courier, s => s.amount);

  async function add(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); fd.set('type', 'sale'); await finish('/sales', async () => `বিক্রয় এন্ট্রি যুক্ত হয়েছে: ${taka((await createEntry(u, fd)).amount)}`); }
  async function remove(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish('/sales', async () => { await deleteEntry(u, String(fd.get('id'))); return 'বিক্রয় এন্ট্রি মুছে ফেলা হয়েছে'; }); }

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="বিক্রয় খাতা" subtitle="সব বিক্রয় ও তার ফলাফল একসাথে: ডেলিভারি, রিটার্ন, বাতিল, খরচ, কমিশন ও নেট লাভ" badge={`${num(sales.length)} বিক্রয়`} action={<><Link href="/transactions?new=1" className={btnPrimary}>➕ বিক্রয় এন্ট্রি (সব ঘরসহ)</Link><ExcelLinks query={`from=${from}&to=${to}${from || to ? '' : '&scope=all'}`}/></>}/>
    <Notice ok={q.ok} error={q.error}/>
    <RangeFilter path="/sales" {...{range, from, to, shop, staff, search}} shops={await allShops()} people={await activeStaff()}>
      <Field label="ফলাফল"><select name="outcome" defaultValue={picked} className={inputCls}><option value="">সব ফলাফল</option>{outcomes.map(o => <option key={o.s} value={o.s}>{outcome(o.s).label} ({o.rows.length})</option>)}</select></Field>
    </RangeFilter>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat label="মোট বিক্রয়" value={taka(total.amount)} sub={`${num(sales.length)}টি এন্ট্রি`} tone="green" icon="📈"/>
      <Stat label="আজকের বিক্রয়" value={taka(sum(todays, s => s.amount))} sub={`${num(todays.length)}টি আজ`} tone="green" icon="🛒"/>
      <Stat label="গড় বিক্রয়" value={taka(sales.length ? Math.round(total.amount / sales.length / 100) * 100 : 0)} sub="প্রতি এন্ট্রি" tone="blue" icon="⚖️"/>
      <Stat label="বিক্রয় জনিত খরচ" value={taka(total.courier + total.other + total.commission)} sub={`কুরিয়ার ${taka(total.courier)} • কমিশন ${taka(total.commission)}`} tone="red" icon="🚚"/>
      <Stat label="নেট ফলাফল" value={taka(total.net)} sub={`ক্রয়মূল্য ${taka(total.purchase)} বাদে`} tone={total.net >= 0 ? 'green' : 'red'} icon="🏆"/>
    </div>

    <Panel title="🎯 বিক্রয় জনিত ফলাফল" subtitle="পেন্ডিং, রিটার্ন ও বাতিল অর্ডার মোট বিক্রয়ে ধরা হয় না"><div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="overflow-x-auto"><table className="min-w-full"><thead className="bg-slate-50"><tr><Th>ফলাফল</Th><Th>সংখ্যা</Th><Th>পরিমাণ</Th><Th>ক্রয়মূল্য</Th><Th>কুরিয়ার</Th><Th>কমিশন</Th><Th>নেট</Th></tr></thead>
        <tbody className="divide-y divide-slate-100">{outcomes.map(({s, rows}) => { const inBooks = rows[0].counted; return <tr key={s} className={inBooks ? '' : 'text-slate-500'}>
          <Td><Chip className={outcome(s).chip}>{outcome(s).label}</Chip></Td><Td className="font-bold">{num(rows.length)}</Td><Td className={inBooks ? 'font-bold text-emerald-700' : 'line-through !text-slate-500'}>{taka(sum(rows, r => r.amount))}</Td>
          <Td>{inBooks ? taka(sum(rows, r => r.purchase)) : '—'}</Td><Td>{inBooks ? taka(sum(rows, r => r.courierFee)) : '—'}</Td><Td>{inBooks ? taka(sum(rows, r => r.commission)) : '—'}</Td><Td className="font-bold">{inBooks ? taka(sum(rows, r => r.net)) : 'হিসাবের বাইরে'}</Td></tr>; })}
          <tr className="bg-slate-50 font-extrabold"><Td>মোট বিক্রয়</Td><Td>{num(sales.length)}</Td><Td className="text-emerald-700">{taka(total.amount)}</Td><Td>{taka(total.purchase)}</Td><Td>{taka(total.courier)}</Td><Td>{taka(total.commission)}</Td><Td>{taka(total.net)}</Td></tr></tbody></table></div>
      <DonutChart format="num" size={170} thickness={22} centerLabel="মোট" data={outcomes.map(o => ({name: outcome(o.s).label, value: o.rows.length, color: outcome(o.s).color}))}/>
    </div></Panel>

    <div className="grid gap-4 xl:grid-cols-3">
      <Panel title="দৈনিক বিক্রয় বনাম নেট ফলাফল"><TrendLineChart height={215} data={trend.map(p => ({label: p.label, sale: p.sale, net: p.profit}))} series={[{key: 'sale', label: 'বিক্রয়', color: '#10b981'}, {key: 'net', label: 'নেট', color: '#0ea5e9'}]}/></Panel>
      <Panel title="স্টাফ অনুযায়ী বিক্রয়"><HBarChart data={groupSum(sales, s => s.staff ?? 'নির্ধারিত নয়', s => s.amount).map(s => ({name: s.name, value: s.amount}))}/></Panel>
      <Panel title="পণ্য অনুযায়ী বিক্রয়"><HBarChart color="#6366f1" data={groupSum(sales, s => s.product, s => s.amount).slice(0, 8).map(p => ({name: p.name, value: p.amount}))}/></Panel>
    </div>

    <div className="grid items-start gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Panel title="🆕 সরাসরি বিক্রয় এন্ট্রি" subtitle="শুধু যে বিক্রয় অর্ডার খাতায় নেই। কাস্টমার, ক্রয়মূল্য, কমিশনসহ লিখতে উপরের সবুজ বোতাম চাপুন।"><EntryForm action={add} types={[['sale', 'বিক্রয়']]} shops={await activeShops()} people={await activeStaff()}/></Panel>
      <div className="space-y-4">
        <Panel title="বিক্রয় লিস্ট (ফলাফল সহ)" subtitle={`${num(list.length)}টি এন্ট্রি${list.length > 500 ? ', প্রথম 500টি দেখাচ্ছে' : ''}`} bodyClass="!px-0">{!list.length ? <Empty text="এই ফিল্টারে কোনো বিক্রয় নেই"/> : <div className="scroll-hint max-h-[640px] overflow-auto"><table className="min-w-full">
          <thead className="sticky top-0 z-10 bg-slate-50"><tr><Th>তারিখ / #</Th><Th>পণ্য ও কাস্টমার</Th><Th>স্টাফ</Th><Th>বিক্রয়</Th><Th>ফলাফল</Th><Th>ক্রয়</Th><Th>কুরিয়ার</Th><Th>কমিশন</Th><Th>নেট</Th><Th/></tr></thead>
          <tbody className="divide-y divide-slate-100">{list.slice(0, 500).map(s => <tr key={s.key} className={s.counted ? 'hover:bg-emerald-50/40' : 'opacity-60'}>
            <Td><span className="text-xs font-semibold">{bnShortDate(s.date)}</span><span className="block font-mono text-[13px] text-slate-500">{s.ref}</span></Td>
            <Td><span className="block max-w-[190px] truncate text-xs font-semibold">{s.product}</span><span className="block text-[13px] text-slate-600">{[s.customer, s.phone, s.quantity && `${s.quantity} পিস`, s.courier, s.payment].filter(Boolean).join(' • ')}</span>{(s.sub || s.consignment) && <span className="block text-[13px] text-slate-600">{[s.sub, s.consignment].filter(Boolean).join(' • ')}</span>}</Td>
            <Td className="text-xs">{s.staff ?? '—'}</Td><Td className="font-bold text-emerald-700">{taka(s.amount)}</Td><Td><Chip className={outcome(s.status).chip}>{outcome(s.status).label}</Chip></Td>
            <Td>{s.purchase ? taka(s.purchase) : '—'}</Td><Td>{s.courierFee ? taka(s.courierFee) : '—'}</Td><Td>{s.commission ? taka(s.commission) : '—'}</Td><Td className={`font-extrabold ${s.net < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{s.counted ? taka(s.net) : '—'}</Td>
            <Td>{s.entryId && canDeleteEntries(user) && <form action={remove}><input type="hidden" name="id" value={s.entryId}/><ConfirmButton message={`${s.ref} এন্ট্রিটি মুছবেন?`} className="text-[13px] font-semibold text-rose-500 hover:underline">মুছুন</ConfirmButton></form>}</Td></tr>)}</tbody>
        </table></div>}</Panel>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="মাস অনুযায়ী বিক্রয়"><div className="space-y-2">{months.map(m => <BarRow key={m.period} label={m.label} value={taka(m.sale)} share={m.sale / Math.max(1, ...months.map(x => x.sale))} color="#10b981"/>)}</div></Panel>
          <Panel title="কুরিয়ার অনুযায়ী বিক্রয়">{couriers.length ? <div className="space-y-2">{couriers.map(c => <BarRow key={c.name} label={`${c.name} (${c.count})`} value={`${taka(c.amount)} • ফি ${taka(sum(sales.filter(s => s.courier === c.name), s => s.courierFee))}`} share={c.amount / couriers[0].amount} color="#8b5cf6"/>)}</div> : <Empty text="কোনো অর্ডারে কুরিয়ার লেখা নেই"/>}</Panel>
        </div>
      </div>
    </div>
  </div></AppShell>;
}
