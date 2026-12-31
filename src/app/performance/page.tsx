import Link from 'next/link';
import AppShell from '@/components/AppShell';
import StaffPerformanceTable from '@/components/StaffPerformanceTable';
import StaffSheetTable from '@/components/StaffSheetTable';
import {GroupedBarChart, HBarChart} from '@/components/charts';
import {RangeFilter} from '@/components/ledger-ui';
import {Empty, MiniBar, Notice, PageHeader, Panel, Stat, Td, Th} from '@/components/ui';
import {sum} from '@/lib/agg';
import {requireUser} from '@/lib/auth';
import {addDays, monthBounds, monthLabel, num, taka, today, usd} from '@/lib/domain';
import {bnDate, bnShortDate} from '@/lib/format';
import {conversion, rateText} from '@/lib/order-meta';
import {finish, rangeFrom, type Query} from '@/lib/pages';
import {getView, saveView, seesDollar} from '@/lib/prefs';
import {isCallAgent, shownStaff} from '@/lib/staff-pick';
import DollarSwitch from '@/components/DollarSwitch';
import StaffPick from '@/components/StaffPick';
import {staffDays, staffPerformance} from '@/lib/performance';

/** Staff Performance Chart: this month unless another range is picked. */
export default async function Performance({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(), raw = await searchParams;
  const picked = /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month || '') ? monthBounds(raw.month!) : null;
  const q: Query = picked ? {from: picked.start, to: addDays(picked.end, -1)} : raw;
  const {range, from: f, to: t} = rangeFrom(q, 'this_month');
  const from = f || '2000-01-01', to = t || (today() > from ? today() : from);
  const whole = monthBounds(from.slice(0, 7)), month = from.slice(0, 7);
  const isMonth = range === 'this_month' || range === 'last_month' || (from === whole.start && to === addDays(whole.end, -1));
  const label = isMonth ? monthLabel(month) : `${f ? bnDate(from) : 'শুরু'} – ${bnDate(to)}`;
  // Staff only ever see their own row.
  const mine = user.role === 'staff' ? user.id : undefined, cost = await seesDollar(user), end = addDays(to, 1);
  const everyone = await staffPerformance(from, end, mine), rows = mine ? everyone : shownStaff(everyone, (await getView(user)).staff);
  const days = (await staffDays(from, end, mine)).filter(d => rows.some(r => r.id === d.user_id));
  const person = everyone.find(r => r.id === raw.staff) ?? rows[0];
  const period = range ? `range=${range}` : `from=${f}&to=${t}`;
  const total = (k: 'calls' | 'confirmed' | 'delivered' | 'commission' | 'revenue') => sum(rows, r => Number(r[k]));
  const back = `/performance?${period}`;
  async function pick(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish(back, async () => { await saveView(u, {staff: fd.getAll('staff').map(String)}); return 'বাছাই করা স্টাফদের রিপোর্ট দেখানো হচ্ছে'; }); }
  const best = Math.max(1, ...rows.map(r => Number(r.delivered)));

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="স্টাফ সেকশন" subtitle="Staff Performance Chart ও প্রত্যেক স্টাফের দৈনিক শিট। কল রিসিভ, কনফার্ম ও ডেলিভারি। কমিশন শুধু ডেলিভার্ড অর্ডারে যোগ হয়।" badge={label}/>
    <Notice ok={raw.ok} error={raw.error}/>
    <RangeFilter path="/performance" range={range} from={f} to={t}/>
    {everyone.length > 1 && <StaffPick key={rows.map(r => r.id).join()} people={everyone.map(p => ({id: p.id, name: p.name, title: p.job_title || p.role, agent: isCallAgent(p)}))} shown={rows.map(r => r.id)} action={pick}/>}
    {user.role === 'owner' && <DollarSwitch back={back}/>}
    <section className="space-y-3"><h2 className="text-xl font-extrabold">📊 Staff Performance Chart{isMonth ? ' (Monthly)' : ''} — {label}</h2>
      <StaffPerformanceTable rows={rows} month={month} label={label} cost={cost}/></section>
    <section id="sheet" className="scroll-mt-20 space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-extrabold">📋 Staff: {person?.name ?? '—'} ({monthLabel(month)})</h2><Link className="btn secondary" href="/calls">☎️ কল এন্ট্রি</Link></div>
      {rows.length > 1 && <nav className="flex flex-wrap gap-2" aria-label="স্টাফ বাছাই">{rows.map(r => <Link key={r.id} scroll={false} href={`/performance?${period}&staff=${r.id}#sheet`} aria-current={r.id === person?.id ? 'true' : undefined} className={`btn ${r.id === person?.id ? '' : 'secondary'}`}>{r.name}</Link>)}</nav>}
      {person ? <StaffSheetTable staffId={person.id} month={month} cost={cost}/> : <Empty text="কোনো স্টাফ নেই"/>}</section>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat label="মোট কল" value={num(total('calls'))} tone="blue" icon="📞"/>
      <Stat label="কনফার্ম অর্ডার" value={num(total('confirmed'))} sub={`কনভার্সন ${conversion(total('confirmed'), total('calls'))}`} tone="indigo" icon="✅"/>
      <Stat label="ডেলিভার্ড" value={num(total('delivered'))} tone="green" icon="🚚"/>
      <Stat label="মোট কমিশন" value={taka(total('commission'))} tone="red" icon="🎖️"/>
      <Stat label="স্টাফের বিক্রয়" value={taka(total('revenue'))} tone="green" icon="📈"/>
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="কল, কনফার্ম ও ডেলিভারি"><GroupedBarChart format="num" height={240} data={rows.map(r => ({label: r.name, calls: Number(r.calls), confirmed: Number(r.confirmed), delivered: Number(r.delivered)}))} series={[{key: 'calls', label: 'কল', color: '#0ea5e9'}, {key: 'confirmed', label: 'কনফার্ম', color: '#6366f1'}, {key: 'delivered', label: 'ডেলিভার্ড', color: '#10b981'}]}/></Panel>
      <Panel title="স্টাফ অনুযায়ী কমিশন"><HBarChart color="#ec4899" data={rows.map(r => ({name: r.name, value: Number(r.commission)})).sort((a, b) => b.value - a.value)}/></Panel>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map(r => <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2"><div><Link className="link" href={`/staff-sheet?month=${month}&staff=${r.id}`}>{r.name}</Link><p className="text-[13px] text-slate-600">{r.job_title || r.role} • {rateText(r.commission_type, r.commission_rate)}</p></div><b className="text-rose-600">{taka(r.commission)}</b></div>
      <div className="my-3 grid grid-cols-4 gap-2 text-center text-[13px] text-slate-600">{([['কল', r.calls], ['কনফার্ম', r.confirmed], ['ডেলিভার্ড', r.delivered], ['ফেরত', r.returned]] as const).map(([l, v]) => <span key={l}><b className="block text-base text-slate-800">{num(v)}</b>{l}</span>)}</div>
      <MiniBar value={Number(r.delivered)} max={best}/></div>)}</div>
    <Panel title="প্রতিদিনের কাজ" subtitle="সর্বশেষ দিন উপরে" bodyClass="!px-0">{!days.length ? <Empty text="এই সময়ে কোনো কাজ নেই"/> : <div className="scroll-hint max-h-[520px] overflow-auto"><table className="min-w-full"><thead className="sticky top-0 bg-slate-50"><tr><Th>তারিখ</Th><Th>স্টাফ</Th><Th>কল</Th>{cost && <Th>ডলার কস্ট</Th>}<Th>কনফার্ম</Th><Th>ডেলিভার্ড</Th><Th>কনভার্সন</Th><Th>কমিশন</Th><Th>বিক্রয়</Th></tr></thead>
      <tbody className="divide-y divide-slate-100">{days.slice(0, 500).map(d => <tr key={d.date + d.user_id}><Td>{bnShortDate(d.date)}</Td><Td className="font-semibold">{d.name}</Td><Td>{num(d.calls)}</Td>{cost && <Td>{usd(d.dollar_cost)}</Td>}<Td>{num(d.confirmed)}</Td><Td>{num(d.delivered)}</Td><Td>{conversion(Number(d.confirmed), Number(d.calls))}</Td><Td>{taka(d.commission)}</Td><Td>{taka(d.revenue)}</Td></tr>)}</tbody></table></div>}</Panel>
  </div></AppShell>;
}
