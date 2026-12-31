import Link from 'next/link';
import AppShell from '@/components/AppShell';
import StaffPerformanceTable from '@/components/StaffPerformanceTable';
import {DonutChart, GroupedBarChart, HBarChart, TrendLineChart} from '@/components/charts';
import {BarRow, Card, Chip, ExcelLinks, Notice, PageHeader, Panel, Stat, Td, Th} from '@/components/ui';
import {buildSeries, computeTotals, groupSum, sum} from '@/lib/agg';
import {requireUser} from '@/lib/auth';
import {addDays, currentMonth, monthBounds, num, taka, today} from '@/lib/domain';
import {PALETTE, STATUS_META, bnDateLong, bnMonthLabel, bnShortDate, pct} from '@/lib/format';
import {listOrders, listTxns, orderTxns} from '@/lib/ledger';
import {ORDER_STATUSES, STATUS_LABEL} from '@/lib/order-meta';
import {TxnTable} from '@/components/ledger-ui';
import {payroll} from '@/lib/payroll';
import {staffDays, staffPerformance} from '@/lib/performance';
import {seesDollar} from '@/lib/prefs';
import type {Query} from '@/lib/pages';

const More = ({href, children}: {href: string; children: string}) => <Link href={href} className="text-xs font-bold text-emerald-700 hover:underline">{children} →</Link>;

export default async function Dashboard({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(), q = await searchParams, isStaff = user.role === 'staff', mine = isStaff ? user.id : undefined;
  const now = today(), month = currentMonth(), {start, end} = monthBounds(month), last14 = addDays(now, -13), last30 = addDays(now, -29);
  const orders = await listOrders({mine});
  // Staff see the accounts of their own orders only.
  const txns = isStaff ? orders.flatMap(orderTxns) : await listTxns(user, {}, orders);
  const perf = await staffPerformance(start, end, mine);
  const calls = await staffDays(start, end, mine);
  const pay = user.role === 'owner' ? await payroll(month) : null;

  const all = computeTotals(txns), day = computeTotals(txns.filter(t => t.date === now)), cur = computeTotals(txns.filter(t => t.date >= start && t.date < end));
  const series = buildSeries(txns, last14, now, 'day').map(p => ({label: p.label, sale: p.sale, purchase: p.purchase, expense: p.expense + p.commission, profit: p.profit}));
  const recentTxns = txns.filter(t => t.date >= last30 && t.date <= now), recentOrders = orders.filter(o => o.counted && o.date >= last30 && o.date <= now);
  const costs = groupSum(recentTxns.filter(t => t.type === 'expense' || t.type === 'commission'), t => t.category, t => t.amount).slice(0, 8).map((c, i) => ({name: c.name, value: c.amount, color: PALETTE[(i + 4) % PALETTE.length]}));
  const byStaff = groupSum(recentOrders, o => o.seller, o => o.sale);
  const products = groupSum(recentOrders, o => o.product, o => o.sale).slice(0, 6);
  const status = ORDER_STATUSES.map(s => ({s, n: orders.filter(o => o.status === s).length}));
  const ordersToday = orders.filter(o => o.date === now);
  const deliveredToday = orders.filter(o => o.delivered_on === now).length;

  const quick = [
    {href: '/sales', icon: '🟢', t: 'বিক্রয় খাতা', d: `আজ বিক্রয় ${taka(day.sale)}`},
    {href: '/expenses', icon: '🔴', t: 'খরচ খাতা', d: `আজ খরচ ${taka(day.expense + day.commission)}`},
    {href: '/transactions', icon: '🧾', t: 'অর্ডার খাতা', d: `${num(status[0].n)}টি পেন্ডিং অর্ডার`},
  ].filter(x => !isStaff || x.href === '/transactions');

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="মূল ড্যাশবোর্ড" subtitle={`আজ ${bnDateLong(now)}${isStaff ? ' • শুধু আপনার অর্ডারের হিসাব' : ''}`} badge={bnMonthLabel(month)}
      action={isStaff ? undefined : <><ExcelLinks query="scope=all" template/><Link href="/reports" className="btn secondary">📈 বিস্তারিত রিপোর্ট</Link></>}/>
    <Notice ok={q.ok} error={q.error}/>
    <div className="grid gap-3 sm:grid-cols-3">{quick.map(x => <Link key={x.href} href={x.href} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-300">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-xl">{x.icon}</span>
      <span className="min-w-0"><span className="block text-sm font-bold text-slate-800">{x.t} →</span><span className="block truncate text-[13px] text-slate-600">{x.d}</span></span></Link>)}</div>

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="মোট বিক্রয়" value={taka(all.sale)} sub={`চলতি মাস: ${taka(cur.sale)}`} tone="green" icon="📈"/>
      <Stat label="মোট ক্রয়" value={taka(all.purchase)} sub={`চলতি মাস: ${taka(cur.purchase)}`} tone="amber" icon="📦"/>
      <Stat label="অতিরিক্ত খরচ" value={taka(all.expense + all.commission)} sub={`এর মধ্যে কমিশন ${taka(all.commission)}`} tone="red" icon="🧾"/>
      <Stat label="খরচ সহ মোট ক্রয়" value={taka(all.cost)} sub={all.salary ? `বেতন ${taka(all.salary)} সহ` : 'ক্রয় + সব খরচ'} tone="red" icon="💳"/>
      <Stat label="আজকের বিক্রয়" value={taka(day.sale)} sub={`${num(ordersToday.length)}টি অর্ডার আজ`} tone="green" icon="🛒"/>
      <Stat label="মোট লাভ" value={taka(all.profit)} sub={`মার্জিন ${pct(all.margin)}`} tone={all.profit >= 0 ? 'green' : 'red'} icon="🏆"/>
      <Stat label="আজকের লাভ" value={taka(day.profit)} tone={day.profit >= 0 ? 'green' : 'red'} icon="☀️"/>
      {pay ? <Stat label="স্টাফ বেতন + কমিশন (চলতি মাস)" value={taka(sum(pay, p => p.payable))} sub={`${num(pay.length)} জন • কমিশন ${taka(sum(pay, p => p.commission))}`} tone="red" icon="💰"/>
        : <Stat label="কমিশন (চলতি মাস)" value={taka(cur.commission)} tone="red" icon="🎖️"/>}
    </div>

    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{[
      ['🧾 আজকের অর্ডার', ordersToday.length], ['✅ আজ কনফার্ম', ordersToday.filter(o => o.counted).length], ['🚚 আজ ডেলিভারি', deliveredToday],
      ['📞 আজ কল', sum(calls.filter(c => c.date === now), c => Number(c.calls))], ['📦 মাসের ডেলিভারি', orders.filter(o => o.delivered_on && o.delivered_on >= start && o.delivered_on < end).length], ['⏳ পেন্ডিং অর্ডার', status[0].n],
    ].map(([l, v]) => <Card key={l} className="px-4 py-3"><p className="text-[13px] font-semibold text-slate-600">{l}</p><p className="mt-1 text-xl font-extrabold text-slate-800">{num(v)}</p></Card>)}</div>

    <div className="grid gap-4 xl:grid-cols-3">
      <Panel title="বিক্রয় বনাম ক্রয় ও খরচ" subtitle="গত ১৪ দিন"><GroupedBarChart data={series} height={230} series={[{key: 'sale', label: 'বিক্রয়', color: '#10b981'}, {key: 'purchase', label: 'ক্রয়', color: '#f59e0b'}, {key: 'expense', label: 'খরচ', color: '#ef4444'}]}/></Panel>
      <Panel title="দৈনিক লাভের প্রবণতা" subtitle="গত ১৪ দিন"><TrendLineChart data={series} height={230} series={[{key: 'profit', label: 'লাভ', color: '#0ea5e9'}]}/></Panel>
      <Panel title="খরচের খাতভিত্তিক বিভাজন" subtitle="গত ৩০ দিন"><DonutChart data={costs} centerLabel="মোট খরচ" size={200}/></Panel>
    </div>

    <div className="grid gap-4 xl:grid-cols-3">
      <Panel title={isStaff ? 'আমার বিক্রয়' : 'স্টাফ অনুযায়ী বিক্রয়'} subtitle="গত ৩০ দিন"><HBarChart data={byStaff.map(s => ({name: s.name, value: s.amount}))}/></Panel>
      <Panel title="অর্ডার স্ট্যাটাস" subtitle="সব অর্ডারের বর্তমান অবস্থা" action={<More href="/transactions">অর্ডার খাতা</More>}><div className="space-y-2">{status.map(({s, n}) => <BarRow key={s} dot label={STATUS_LABEL[s]} value={num(n)} share={n / Math.max(1, ...status.map(x => x.n))} color={STATUS_META[s].color}/>)}</div></Panel>
      <Panel title="টপ প্রোডাক্ট" subtitle="গত ৩০ দিন"><HBarChart color="#6366f1" data={products.map(p => ({name: p.name, value: p.amount}))}/></Panel>
    </div>

    <div><div className="section-title"><h2>Staff Performance Chart (এই মাস)</h2><More href="/performance">বিস্তারিত</More></div><StaffPerformanceTable rows={perf} month={month} cost={await seesDollar(user)}/></div>

    {pay && <Panel title="স্টাফ বেতন ও হাজিরা (চলতি মাস)" action={<More href="/salaries">বেতন ম্যানেজমেন্ট</More>} bodyClass="!px-0"><div className="overflow-x-auto"><table className="min-w-full">
      <thead className="bg-slate-50"><tr><Th>স্টাফ</Th><Th>মূল বেতন</Th><Th>উপস্থিত</Th><Th>ছুটি</Th><Th>অনুপস্থিত</Th><Th>বোনাস / কর্তন / অগ্রিম</Th><Th>কমিশন</Th><Th>মোট প্রদেয়</Th><Th>স্ট্যাটাস</Th></tr></thead>
      <tbody className="divide-y divide-slate-100">{pay.map(p => <tr key={p.id}><Td className="font-semibold">{p.name}</Td><Td>{taka(p.base)}</Td><Td>{p.present} দিন</Td><Td>{p.leave + p.weekend} দিন</Td><Td>{p.absent} দিন</Td><Td className="text-xs">{taka(p.bonus)} / {taka(p.deduction)} / {taka(p.advance)}</Td><Td>{taka(p.commission)}</Td><Td className="font-bold">{taka(p.payable)}</Td><Td><Chip className={p.paid ? STATUS_META.delivered.chip : STATUS_META.pending.chip}>{p.paid ? 'পরিশোধিত' : 'বাকি'}</Chip></Td></tr>)}</tbody>
    </table></div></Panel>}

    <div className={`grid gap-4 ${isStaff ? '' : 'xl:grid-cols-2'}`}>
      <Panel title="সর্বশেষ অর্ডার" action={<More href="/transactions">সব দেখুন</More>} bodyClass="!px-0"><div className="overflow-x-auto"><table className="min-w-full">
        <thead className="bg-slate-50"><tr><Th>অর্ডার</Th><Th>কাস্টমার</Th><Th>পণ্য</Th><Th>স্টাফ</Th><Th>টাকা</Th><Th>স্ট্যাটাস</Th></tr></thead>
        <tbody className="divide-y divide-slate-100">{orders.slice(0, 8).map(o => <tr key={o.id}><Td className="font-mono text-xs">#{o.order_no}<span className="block text-slate-500">{bnShortDate(o.date)}</span></Td><Td>{o.customer}</Td><Td className="max-w-[160px] truncate text-xs">{o.product}</Td><Td className="text-xs">{o.seller ?? '—'}</Td><Td className="font-semibold">{taka(o.sale)}</Td><Td><Chip className={STATUS_META[o.status].chip}>{STATUS_LABEL[o.status]}</Chip></Td></tr>)}</tbody>
      </table></div></Panel>
      {!isStaff && <Panel title="সর্বশেষ ট্রানজেকশন" action={<More href="/ledger">মূল খাতা</More>} bodyClass="!px-0"><TxnTable rows={txns.slice(0, 10)}/></Panel>}
    </div>
  </div></AppShell>;
}
