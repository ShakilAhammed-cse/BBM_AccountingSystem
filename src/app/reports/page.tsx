import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {DonutChart, GroupedBarChart, HBarChart, TrendLineChart} from '@/components/charts';
import {CsvButton} from '@/components/controls';
import {ExcelPicker, ViewPicker} from '@/components/ItemPicker';
import {RangeFilter} from '@/components/ledger-ui';
import {Empty, Field, Notice, PageHeader, Panel, Stat, Td, Th, inputCls} from '@/components/ui';
import {buildSeries, computeTotals, listPeriods, previousRange, reportGroup} from '@/lib/agg';
import {requireUser} from '@/lib/auth';
import {addDays, monthBounds, num, taka, today} from '@/lib/domain';
import {PALETTE, TXN_TYPES, TYPE_META, bnDate, bnMonthLabel, pct} from '@/lib/format';
import {listOrders, listTxns} from '@/lib/ledger';
import {activeStaff, allShops, allSubShops, finish, idParam, rangeFrom, type Query} from '@/lib/pages';
import {getView, saveView} from '@/lib/prefs';
import {reportFigures, type Breakdown} from '@/lib/report-data';
import {PAGE_GROUPS, PAGE_KEYS, excelGroups} from '@/lib/report-items';

/** "+12.5%" against the previous period, or a dash when there was nothing then. */
function change(now: number, before: number) {
  if (!before) return 'আগের সময়ে ছিল না';
  const p = ((now - before) / Math.abs(before)) * 100;
  return `আগের তুলনায় ${p >= 0 ? '▲' : '▼'} ${pct(Math.abs(p))}`;
}

const isMonthRange = (from: string, to: string) => !!from && from.endsWith('-01') && to === addDays(monthBounds(from.slice(0, 7)).end, -1);

export default async function Reports({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner', 'admin']), raw = await searchParams;
  // Links saved from the old report page use ?month=.
  const old = /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month || '') ? monthBounds(raw.month!) : null;
  const q: Query = old ? {...raw, from: old.start, to: listPeriods(old.start, old.end, 'day').at(-2)} : raw;
  const {range, from, to} = rangeFrom(q, '6m'), shop = idParam(q.shop), staff = idParam(q.staff);
  // A sub-shop left over from another shop's filter is ignored.
  const subs = await allSubShops(shop), sub = subs.find(s => s.id === q.sub)?.id ?? '';
  const orders = await listOrders({from, to, shop, sub, staff}), txns = await listTxns(user, {from, to, shop, sub, staff}, orders);
  const t = computeTotals(txns), counted = orders.filter(o => o.counted);
  const first = from || txns.at(-1)?.date || today(), last = to || (txns[0]?.date > today() ? txns[0].date : today());

  const prevRange = from && to ? previousRange(from, to) : null;
  const prev = prevRange ? computeTotals(await listTxns(user, {from: prevRange.from, to: prevRange.to, shop, sub, staff})) : null;
  const versus = (k: 'sale' | 'cost' | 'profit' | 'purchase') => (prev ? change(t[k], prev[k]) : undefined);

  const group = reportGroup(first, last, q.group);
  const recent = [...listPeriods(addDays(`${today().slice(0, 7)}-01`, -340), today(), 'month')].reverse().map(p => p.slice(0, 7)), month = isMonthRange(from, to) ? from.slice(0, 7) : '';
  const series = buildSeries(txns, first, last, group), filled = series.filter(p => p.revenue || p.cost);
  const {costs, products, shops, subShops, sellers} = reportFigures(orders, txns);
  const {hidden} = await getView(user), show = (k: string) => !hidden.includes(k), some = (...keys: string[]) => keys.some(show);
  const filters = Object.entries({range, from: range ? '' : from, to: range ? '' : to, shop, sub, staff, group: q.group}).filter(([, v]) => v) as [string, string][];
  const back = `/reports?${new URLSearchParams(filters)}`;
  async function choose(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish(back, async () => { const on = fd.getAll('show').map(String); await saveView(u, {hidden: PAGE_KEYS.filter(k => !on.includes(k))}); return 'রিপোর্ট পাতা আপনার পছন্দমতো সাজানো হয়েছে'; }); }
  const excel = new URLSearchParams({from, to, ...(from || to ? {} : {scope: 'all'}), ...(shop && {shop}), ...(sub && {sub}), ...(staff && {staff}), group});
  const csv = [['সময়', 'বিক্রয়', 'অন্য আয়', 'ক্রয়', 'খরচ', 'কমিশন', 'বেতন', 'মোট ব্যয়', 'লাভ'], ...series.map(p => [p.period, ...[p.sale, p.income, p.purchase, p.expense, p.commission, p.salary, p.cost, p.profit].map(v => v / 100)])];

  const breakdown = (title: string, rows: Breakdown) => <Panel title={title} subtitle="বিক্রয় ও লাভে পেন্ডিং, রিটার্ন, বাতিল বাদ" bodyClass="!px-0">{!rows.length ? <Empty text="এই সময়ে কোনো অর্ডার নেই"/> : <div className="overflow-x-auto"><table className="min-w-full">
    <thead className="bg-slate-50"><tr><Th>নাম</Th><Th>অর্ডার</Th><Th>ডেলিভার্ড</Th><Th>বিক্রয়</Th><Th>কমিশন</Th><Th>অর্ডারের নেট লাভ</Th></tr></thead>
    <tbody className="divide-y divide-slate-100">{rows.map(r => <tr key={r.name}><Td className="font-semibold">{r.name}</Td><Td>{num(r.orders)}</Td><Td>{num(r.delivered)}</Td><Td className="font-bold text-emerald-700">{taka(r.sale)}</Td><Td>{taka(r.commission)}</Td><Td className="font-bold">{taka(r.net)}</Td></tr>)}</tbody></table></div>}</Panel>;

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="রিপোর্ট" subtitle={`${bnDate(first)} থেকে ${bnDate(last)}${prevRange ? ` • তুলনা: ${bnDate(prevRange.from)} – ${bnDate(prevRange.to)}` : ''}`} badge={`${num(orders.length)} অর্ডার`}
      action={<><ExcelPicker groups={excelGroups(user.role === 'owner')} query={`${excel}`} note={shop || sub || staff ? 'অর্ডার, বিক্রয় ও চার্টে পাতার দোকান ও স্টাফ ফিল্টার কাজ করবে। কল লগ, হাজিরা ও বেতনে শুধু স্টাফ ফিল্টার, আর ক্যাশ ও মেমোতে কোনো ফিল্টার লাগে না।' : undefined} className="btn"/><ViewPicker key={hidden.join()} groups={PAGE_GROUPS} shown={PAGE_KEYS.filter(show)} action={choose} className="btn secondary"/><a href="/api/export/template" download className="btn secondary">📗 খালি খাতা</a><CsvButton rows={csv} name={`report-${first}-${last}.csv`} className="btn secondary"/></>}/>
    <Notice ok={raw.ok} error={raw.error}/>
    <RangeFilter path="/reports" {...{range, from, to, shop, sub, subs, staff}} shops={await allShops()} people={await activeStaff()}><Field label="হিসাব দেখাবে"><select name="group" defaultValue={q.group === 'day' || q.group === 'month' ? q.group : ''} className={inputCls}><option value="">নিজে থেকে</option><option value="day">দিন অনুযায়ী</option><option value="month">মাস অনুযায়ী</option></select></Field></RangeFilter>
    {sub && <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">এখানে শুধু এই সাব-দোকানের অর্ডারের হিসাব। খরচ খাতায় লেখা খরচ ও বেতন সাব-দোকান অনুযায়ী ভাগ করা থাকে না, তাই এখানে ধরা হয়নি।</p>}
    <nav aria-label="মাস বেছে নিন" className="flex gap-2 overflow-x-auto pb-1">{recent.map(m => <Link key={m} href={`/reports?month=${m}${shop ? `&shop=${shop}` : ''}${sub ? `&sub=${sub}` : ''}${staff ? `&staff=${staff}` : ''}`} aria-current={m === month ? 'true' : undefined} className={`btn shrink-0 ${m === month ? '' : 'secondary'}`}>{bnMonthLabel(m)}</Link>)}</nav>
    {hidden.length > 0 && <p className="text-sm font-semibold text-slate-600">{num(hidden.length)}টি অংশ লুকানো আছে। ফেরাতে উপরের “পাতায় কী দেখাবে” চাপুন।</p>}
    {some(...PAGE_GROUPS[0].items.map(i => i.key)) && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {show('card_sale') && <Stat label="মোট বিক্রয়" value={taka(t.sale)} sub={versus('sale')} tone="green" icon="📈"/>}
      {show('card_purchase') && <Stat label="মোট ক্রয়" value={taka(t.purchase)} sub={versus('purchase')} tone="amber" icon="📦"/>}
      {show('card_cost') && <Stat label="মোট ব্যয়" value={taka(t.cost)} sub={versus('cost')} tone="red" icon="💳"/>}
      {show('card_profit') && <Stat label="নেট লাভ" value={taka(t.profit)} sub={versus('profit')} tone={t.profit >= 0 ? 'green' : 'red'} icon="🏆"/>}
      {show('card_expense') && <Stat label="অতিরিক্ত খরচ" value={taka(t.expense)} tone="red" icon="🧾"/>}
      {show('card_pay') && <Stat label="বেতন + কমিশন" value={taka(t.salary + t.commission)} sub={`বেতন ${taka(t.salary)} • কমিশন ${taka(t.commission)}`} tone="red" icon="💰"/>}
      {show('card_margin') && <Stat label="লাভের মার্জিন" value={pct(t.margin)} tone="blue" icon="📐"/>}
      {show('card_orders') && <Stat label="হিসাবে ধরা অর্ডার" value={num(counted.length)} sub={`মোট ${num(orders.length)}টির মধ্যে`} tone="indigo" icon="✅"/>}
    </div>}
    {some('chart_income', 'chart_profit') && <div className={`grid gap-4 ${show('chart_income') && show('chart_profit') ? 'xl:grid-cols-2' : ''}`}>
      {show('chart_income') && <Panel title="আয় বনাম ব্যয়" subtitle={group === 'day' ? 'দিন অনুযায়ী' : 'মাস অনুযায়ী'}><GroupedBarChart height={240} data={series.map(p => ({label: p.label, revenue: p.revenue, cost: p.cost}))} series={[{key: 'revenue', label: 'আয়', color: '#10b981'}, {key: 'cost', label: 'ব্যয়', color: '#ef4444'}]}/></Panel>}
      {show('chart_profit') && <Panel title="লাভের প্রবণতা" subtitle={group === 'day' ? 'দিন অনুযায়ী' : 'মাস অনুযায়ী'}><TrendLineChart height={240} data={series.map(p => ({label: p.label, profit: p.profit}))} series={[{key: 'profit', label: 'লাভ', color: '#0ea5e9'}]}/></Panel>}
    </div>}
    {some('chart_costs', 'chart_sellers', 'chart_products') && <div className={`grid gap-4 ${['', '', 'xl:grid-cols-2', 'xl:grid-cols-3'][['chart_costs', 'chart_sellers', 'chart_products'].filter(show).length]}`}>
      {show('chart_costs') && <Panel title="ব্যয়ের খাত"><DonutChart size={190} centerLabel="মোট ব্যয়" centerValue={taka(t.cost)} data={costs.slice(0, 8).map((c, i) => ({name: c.name, value: c.amount, color: PALETTE[(i + 3) % PALETTE.length]}))}/></Panel>}
      {show('chart_sellers') && <Panel title="স্টাফ অনুযায়ী বিক্রয়"><HBarChart data={sellers.map(s => ({name: s.name, value: s.sale}))}/></Panel>}
      {show('chart_products') && <Panel title="টপ প্রোডাক্ট"><HBarChart color="#6366f1" data={products.map(p => ({name: p.name, value: p.amount}))}/></Panel>}
    </div>}
    {some('by_shop', 'by_sub', 'by_seller') && <div className="grid gap-4 xl:grid-cols-2">{show('by_shop') && breakdown('দোকানভিত্তিক রিপোর্ট', shops)}{show('by_sub') && breakdown('সাব-দোকানভিত্তিক রিপোর্ট', subShops)}{show('by_seller') && breakdown('স্টাফভিত্তিক রিপোর্ট', sellers)}</div>}
    {show('periods') && <Panel title={group === 'day' ? 'দৈনিক হিসাব' : 'মাসিক হিসাব'} subtitle="যে দিন বা মাসে লেনদেন আছে" bodyClass="!px-0">{!filled.length ? <Empty text="এই সময়ে কোনো হিসাব নেই"/> : <div className="scroll-hint max-h-[600px] overflow-auto"><table className="min-w-full">
      <thead className="sticky top-0 z-10 bg-slate-50"><tr><Th>সময়</Th>{TXN_TYPES.map(k => <Th key={k}>{TYPE_META[k].label}</Th>)}<Th>মোট ব্যয়</Th><Th>লাভ</Th></tr></thead>
      <tbody className="divide-y divide-slate-100">{[...filled].reverse().map(p => <tr key={p.period}><Td className="font-semibold">{p.label}</Td>{TXN_TYPES.map(k => <Td key={k}>{p[k] ? taka(p[k]) : '—'}</Td>)}<Td className="text-rose-600">{taka(p.cost)}</Td><Td className={`font-bold ${p.profit < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{taka(p.profit)}</Td></tr>)}</tbody>
      <tfoot className="bg-slate-50 font-extrabold"><tr><Td>মোট</Td>{TXN_TYPES.map(k => <Td key={k}>{taka(t[k])}</Td>)}<Td>{taka(t.cost)}</Td><Td>{taka(t.profit)}</Td></tr></tfoot></table></div>}</Panel>}
  </div></AppShell>;
}
