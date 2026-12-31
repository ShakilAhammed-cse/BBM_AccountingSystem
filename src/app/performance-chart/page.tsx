import {Fragment} from 'react';
import AppShell from '@/components/AppShell';
import {TrendLineChart} from '@/components/charts';
import {FilterForm} from '@/components/controls';
import {Empty, Field, MiniBar, Notice, PageHeader, Panel, Stat, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import {sum} from '@/lib/agg';
import {requireUser} from '@/lib/auth';
import {currentMonth, monthBounds, monthDays, num, taka, usd} from '@/lib/domain';
import {bnDateLong, bnMonthLabel, bnShortDate, pct} from '@/lib/format';
import {finish, idParam, type Query} from '@/lib/pages';
import {canManageRates, staffDays, staffPerformance} from '@/lib/performance';
import {getView, saveView, seesDollar} from '@/lib/prefs';
import {isCallAgent, shownStaff} from '@/lib/staff-pick';
import DollarSwitch from '@/components/DollarSwitch';
import StaffPick from '@/components/StaffPick';
import {isMonth, saveTargets, targetsFor} from '@/lib/targets';

type Counts = {calls: number; dollar_cost: number; confirmed: number; delivered: number; commission: number};
const totals = (rows: Counts[]): Counts => ({calls: sum(rows, r => Number(r.calls)), dollar_cost: sum(rows, r => Number(r.dollar_cost)), confirmed: sum(rows, r => Number(r.confirmed)), delivered: sum(rows, r => Number(r.delivered)), commission: sum(rows, r => Number(r.commission))});
const rate = (part: number, whole: number) => (whole ? pct((part / whole) * 100) : '—');
const tone = (part: number, whole: number) => { const v = whole ? (part / whole) * 100 : -1; return v < 0 ? 'text-slate-600' : v >= 30 ? 'text-emerald-700' : v >= 15 ? 'text-amber-700' : 'text-rose-700'; };

/** The paper charts for one month: everyone by date, one person by day, and targets. */
export default async function PerformanceChart({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(), q = await searchParams, month = isMonth(q.month) ? q.month : currentMonth();
  const {start, end} = monthBounds(month), mine = user.role === 'staff' ? user.id : undefined, cost = await seesDollar(user), canSet = canManageRates(user);
  const everyone = await staffPerformance(start, end, mine), people = mine ? everyone : shownStaff(everyone, (await getView(user)).staff);
  const days = (await staffDays(start, end, mine)).filter(d => people.some(p => p.id === d.user_id)).sort((a, b) => a.date.localeCompare(b.date)), targets = await targetsFor(month);
  const only = people.find(p => p.id === idParam(q.who)), person = people.find(p => p.id === idParam(q.staff)) ?? only ?? people[0], empty = q.empty === '1';
  const shownDays = only ? days.filter(d => d.user_id === only.id) : days, dates = [...new Set(shownDays.map(d => d.date))];
  const own = new Map(days.filter(d => d.user_id === person?.id).map(d => [d.date, d]));
  const sheet = monthDays(month).map(date => ({date, calls: 0, dollar_cost: 0, confirmed: 0, delivered: 0, commission: 0, ...own.get(date)}));
  const all = totals(people), goal = person && targets.get(person.id), chart = totals(shownDays);
  const cells = (t: Counts) => <><Td className="font-semibold text-sky-700">{num(t.calls)}</Td>{cost && <Td className="font-semibold text-amber-700">{Number(t.dollar_cost) ? usd(t.dollar_cost) : '—'}</Td>}<Td className="font-semibold text-indigo-700">{num(t.confirmed)}</Td><Td className="font-bold text-emerald-700">{num(t.delivered)}</Td><Td className={`font-bold ${tone(Number(t.confirmed), Number(t.calls))}`}>{rate(Number(t.confirmed), Number(t.calls))}</Td><Td className="font-semibold text-rose-600">{Number(t.commission) ? taka(t.commission) : '—'}</Td></>;
  const staffOptions = people.map(p => <option key={p.id} value={p.id}>{p.name}</option>);

  const back = `/performance-chart?month=${month}`;
  async function pick(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish(back, async () => { await saveView(u, {staff: fd.getAll('staff').map(String)}); return 'বাছাই করা স্টাফদের রিপোর্ট দেখানো হচ্ছে'; }); }
  async function save(fd: FormData) {
    'use server';
    const u = await requireUser(), m = String(fd.get('month'));
    await finish(`/performance-chart?month=${isMonth(m) ? m : ''}`, async () => { await saveTargets(u, fd); return 'টার্গেট সেভ হয়েছে'; });
  }

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="স্টাফ পারফরম্যান্স চার্ট (মাসিক)" subtitle="খাতার ছক অনুযায়ী কল, কনফার্ম, ডেলিভারি, কনভার্সন ও কমিশন, সাথে মাসের টার্গেট" badge={bnMonthLabel(month)}/>
    <Notice ok={q.ok} error={q.error}/>
    <div className="rounded-2xl border border-slate-200 bg-white p-4"><FilterForm key={[month, q.who, q.staff, q.empty].join()} className="grid grid-cols-2 items-end gap-3 lg:grid-cols-5">
      <Field label="মাস"><input type="month" name="month" defaultValue={month} className={inputCls}/></Field>
      {people.length > 1 && <Field label="১ নম্বর ছকে"><select name="who" defaultValue={only?.id ?? ''} className={inputCls}><option value="">সব স্টাফ</option>{staffOptions}</select></Field>}
      {people.length > 1 && <Field label="২ নম্বর ছকে"><select name="staff" defaultValue={person?.id} className={inputCls}>{staffOptions}</select></Field>}
      <Field label="খালি দিন"><select name="empty" defaultValue={empty ? '1' : ''} className={inputCls}><option value="">লুকান</option><option value="1">দেখান</option></select></Field>
      <button className={btnPrimary}>দেখুন</button></FilterForm></div>
    {everyone.length > 1 && <StaffPick key={people.map(p => p.id).join()} people={everyone.map(p => ({id: p.id, name: p.name, title: p.job_title || p.role, agent: isCallAgent(p)}))} shown={people.map(p => p.id)} action={pick}/>}
    {user.role === 'owner' && <DollarSwitch back={back}/>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
      <Stat label="মোট রিসিভ করা কল" value={num(all.calls)} tone="blue" icon="📞"/><Stat label="কনফার্ম অর্ডার" value={num(all.confirmed)} tone="indigo" icon="✅"/><Stat label="ডেলিভার্ড অর্ডার" value={num(all.delivered)} tone="green" icon="🚚"/>
      <Stat label="কল → অর্ডার" value={rate(all.confirmed, all.calls)} tone="blue" icon="🎯"/><Stat label="অর্ডার → ডেলিভারি" value={rate(all.delivered, all.confirmed)} tone="green" icon="📦"/><Stat label="মোট কমিশন" value={taka(all.commission)} tone="red" icon="🎖️"/>
    </div>

    <Panel title="১. স্টাফ পারফরম্যান্স চার্ট (মাসিক)" subtitle={only ? only.name : people.length < everyone.length ? `বাছাই করা ${num(people.length)} জন, তারিখ অনুযায়ী` : 'সব স্টাফ, তারিখ অনুযায়ী'} bodyClass="!px-0 !pb-0">{!dates.length ? <Empty text="এই মাসে কোনো কাজ নেই"/> : <div className="scroll-hint max-h-[620px] overflow-auto"><table className="min-w-full">
      <thead className="sticky top-0 z-10 bg-slate-50"><tr><Th>তারিখ</Th><Th>স্টাফের নাম</Th><Th>রিসিভ করা কল</Th>{cost && <Th>ডলার কস্ট</Th>}<Th>কনফার্ম অর্ডার</Th><Th>ডেলিভার্ড অর্ডার</Th><Th>কল/অর্ডার কনভার্সন</Th><Th>কমিশন</Th></tr></thead>
      <tbody className="divide-y divide-slate-100">{dates.map(date => { const rows = shownDays.filter(d => d.date === date); return <Fragment key={date}>
        {!only && <tr className="bg-slate-50"><Td className="font-bold text-slate-800">{bnDateLong(date)}</Td><Td className="text-[13px] font-bold text-slate-600">দিনের মোট ({num(rows.length)} জন)</Td>{cells(totals(rows))}</tr>}
        {rows.map(r => <tr key={r.user_id} className="hover:bg-emerald-50/40"><Td className="text-slate-600">{only ? bnDateLong(date) : `↳ ${bnShortDate(date)}`}</Td><Td className="font-semibold text-slate-800">{r.name}</Td>{cells(r)}</tr>)}</Fragment>; })}</tbody>
      <tfoot className="bg-emerald-50 font-extrabold"><tr><Td>মোট</Td><Td>{only?.name ?? `${num(new Set(shownDays.map(d => d.user_id)).size)} জন স্টাফ`}</Td>{cells(chart)}</tr></tfoot></table></div>}</Panel>

    {person && <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title={`২. স্টাফ দৈনিক চার্ট — ${person.name}`} subtitle={bnMonthLabel(month)} bodyClass="!px-0 !pb-0"><div className="scroll-hint max-h-[560px] overflow-auto"><table className="min-w-full">
        <thead className="sticky top-0 z-10 bg-slate-50"><tr><Th>তারিখ</Th><Th>মোট রিসিভ করা কল</Th>{cost && <Th>ডলার কস্ট</Th>}<Th>কনফার্ম অর্ডার</Th><Th>ডেলিভার্ড অর্ডার</Th><Th>কনভার্সন</Th><Th>কমিশন</Th></tr></thead>
        <tbody className="divide-y divide-slate-100">{sheet.filter(d => empty || own.has(d.date)).map(d => <tr key={d.date} className="hover:bg-emerald-50/40"><Td className="font-semibold">{bnDateLong(d.date)}</Td>{cells(d)}</tr>)}
          {!empty && !own.size && <tr><td colSpan={cost ? 7 : 6}><Empty text="এই মাসে এই স্টাফের কোনো কাজ নেই"/></td></tr>}</tbody>
        <tfoot className="bg-emerald-50 font-extrabold"><tr><Td>মোট</Td>{cells(person)}</tr></tfoot></table></div></Panel>
      <div className="space-y-4">
        <Panel title={`${person.name} — সারসংক্ষেপ`} subtitle={person.job_title || person.role}><div className="space-y-3">{([['রিসিভ করা কল', person.calls, goal?.calls, 'bg-sky-500'], ['কনফার্ম অর্ডার', person.confirmed, goal?.orders, 'bg-indigo-500'], ['ডেলিভার্ড অর্ডার', person.delivered, goal?.deliveries, 'bg-emerald-500']] as const).map(([l, v, g, c]) => <div key={l}>
          <div className="mb-1 flex justify-between text-sm"><span className="font-semibold text-slate-600">{l}</span><b className="text-slate-800">{num(v)}{g ? ` / ${num(g)} (${rate(Number(v), g)})` : ''}</b></div><MiniBar value={Number(v)} max={Math.max(g ?? 0, Number(v))} tone={c}/></div>)}</div></Panel>
        <Panel title="দৈনিক প্রবণতা"><TrendLineChart format="num" height={200} data={sheet.map(d => ({label: bnShortDate(d.date), calls: Number(d.calls), confirmed: Number(d.confirmed), delivered: Number(d.delivered)}))} series={[{key: 'calls', label: 'কল', color: '#0ea5e9'}, {key: 'confirmed', label: 'কনফার্ম', color: '#6366f1'}, {key: 'delivered', label: 'ডেলিভারি', color: '#10b981'}]}/></Panel>
      </div></div>}

    <Panel title="৩. মাসিক টার্গেট ও কনভার্সন রেট" subtitle={canSet ? 'টার্গেট লিখে সেভ করুন, অর্জন নিজে থেকে হিসাব হবে' : undefined} bodyClass="!px-0">{!people.length ? <Empty text="কোনো স্টাফ নেই"/> : <form action={save} key={month + (q.ok ?? '')}><input type="hidden" name="month" value={month}/><div className="scroll-hint overflow-x-auto"><table className="min-w-[980px]">
      <thead className="bg-slate-50"><tr><Th>স্টাফ</Th><Th>কল টার্গেট</Th><Th>অর্জিত</Th><Th>অর্ডার টার্গেট</Th><Th>কনফার্ম</Th><Th>ডেলিভারি টার্গেট</Th><Th>ডেলিভার্ড</Th><Th>কল → অর্ডার</Th><Th>অর্ডার → ডেলিভারি</Th><Th>কমিশন</Th></tr></thead>
      <tbody className="divide-y divide-slate-100">{people.map(p => { const g = targets.get(p.id); return <tr key={p.id}><Td><b className="text-slate-800">{p.name}</b><span className="block text-[13px] text-slate-600">{p.job_title || p.role}</span></Td>
        {([['calls', p.calls, 'কল টার্গেট'], ['orders', p.confirmed, 'অর্ডার টার্গেট'], ['deliveries', p.delivered, 'ডেলিভারি টার্গেট']] as const).map(([k, v, label]) => <Fragment key={k}><Td>{canSet ? <input name={`${k}-${p.id}`} aria-label={`${p.name} ${label}`} inputMode="numeric" defaultValue={g?.[k] ?? 0} className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-right"/> : num(g?.[k] ?? 0)}</Td><Td><b className="text-slate-800">{num(v)}</b> <span className="text-[13px] font-semibold text-slate-600">{g?.[k] ? rate(Number(v), g[k]) : '—'}</span></Td></Fragment>)}
        <Td className={`font-bold ${tone(Number(p.confirmed), Number(p.calls))}`}>{rate(Number(p.confirmed), Number(p.calls))}</Td><Td className="font-bold">{rate(Number(p.delivered), Number(p.confirmed))}</Td><Td className="font-bold text-rose-600">{canSet && <input type="hidden" name="user" value={p.id}/>}{taka(p.commission)}</Td></tr>; })}</tbody></table></div>
      {canSet && <div className="px-5 pt-4"><button className={btnPrimary}>💾 টার্গেট সেভ করুন</button></div>}</form>}
      <p className="px-5 pt-3 text-sm text-slate-600">কনফার্ম অর্ডার হলো কল এন্ট্রিতে নিজে লেখা সংখ্যা, অর্ডার লিস্ট থেকে আসে না। ডেলিভারি অর্ডার লিস্ট থেকে অর্ডারের তারিখ ধরে গোনা হয়, স্টাফ সেকশনের মতোই।</p></Panel>
  </div></AppShell>;
}
