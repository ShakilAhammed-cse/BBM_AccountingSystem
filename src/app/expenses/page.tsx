import AppShell from '@/components/AppShell';
import {DonutChart, GroupedBarChart, HBarChart, TrendLineChart} from '@/components/charts';
import {PopupButton} from '@/components/Popup';
import {EntryForm, RangeFilter, TxnTable} from '@/components/ledger-ui';
import {BarRow, ExcelLinks, Field, Notice, PageHeader, Panel, Stat, btnPrimary, inputCls} from '@/components/ui';
import {buildSeries, computeTotals, groupSum, listPeriods, sum} from '@/lib/agg';
import {requireUser} from '@/lib/auth';
import {addDays, num, taka, today} from '@/lib/domain';
import {canDeleteEntries, createEntry, deleteEntry} from '@/lib/entries';
import {COST_TYPES, PALETTE, TYPE_META, pct, type TxnType} from '@/lib/format';
import {listTxns} from '@/lib/ledger';
import {memoKeys} from '@/lib/memos';
import {activeShops, activeStaff, allShops, attempt, finish, idParam, rangeFrom, type Query} from '@/lib/pages';

export default async function Expenses({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner', 'admin']), q = await searchParams, now = today();
  const {range, from, to} = rangeFrom(q, 'this_month'), shop = idParam(q.shop), staff = idParam(q.staff), search = (q.q || '').trim();
  const all = (await listTxns(user, {from, to, shop, staff})).filter(t => COST_TYPES.includes(t.type));
  const type = COST_TYPES.includes(q.type as TxnType) ? q.type! : '', key = search.toLowerCase();
  const list = all.filter(t => (!type || t.type === type) && (!key || `${t.ref} ${t.category} ${t.description} ${t.staff ?? ''}`.toLowerCase().includes(key)));
  const t = computeTotals(all), todays = all.filter(x => x.date === now);
  const first = from || all.at(-1)?.date || now, last = to || (all[0]?.date > now ? all[0].date : now);
  const days = buildSeries(all, first < addDays(last, -61) ? addDays(last, -61) : first, last, 'day'), months = buildSeries(all, first < addDays(last, -365) ? addDays(last, -365) : first, last, 'month');
  const categories = groupSum(all, x => x.category, x => x.amount).map((c, i) => ({...c, color: PALETTE[i % PALETTE.length]}));

  async function add(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); return attempt(async () => { const e = await createEntry(u, fd); return {path: '/expenses', ok: `খরচ এন্ট্রি ${e.ref} যুক্ত হয়েছে: ${taka(e.amount)}`}; }); }
  async function remove(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish('/expenses', async () => { await deleteEntry(u, String(fd.get('id'))); return 'খরচ এন্ট্রি মুছে ফেলা হয়েছে'; }); }
  const types: [string, string][] = [['expense', 'অতিরিক্ত খরচ'], ['purchase', 'পণ্য ক্রয় (স্টক)']];
  if (user.role === 'owner') types.push(['unaccounted', 'হিসাব-বহির্ভূত খরচ']);

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="খরচ খাতা" subtitle="ক্রয়, কুরিয়ার, কমিশন, বেতন ও অফিসের সব খরচ এক জায়গায়" badge={`${num(all.length)} এন্ট্রি`} action={<>
      <PopupButton key={q.ok ?? ''} label="➕ নতুন খরচ এন্ট্রি" className={btnPrimary} title="🆕 নতুন খরচ এন্ট্রি" subtitle="অর্ডারের ক্রয়মূল্য, কমিশন ও বেতন নিজে থেকেই আসে, এখানে আবার লিখবেন না"><EntryForm popup action={add} types={types} shops={await activeShops()} people={await activeStaff()}/></PopupButton>
      <ExcelLinks query={`from=${from}&to=${to}${from || to ? '' : '&scope=all'}`}/></>}/>
    <Notice ok={q.ok} error={q.error}/>
    <RangeFilter path="/expenses" {...{range, from, to, shop, staff, search}} shops={await allShops()} people={await activeStaff()}>
      <Field label="ধরন"><select name="type" defaultValue={type} className={inputCls}><option value="">সব ধরন</option>{COST_TYPES.map(c => <option key={c} value={c}>{TYPE_META[c].label} ({taka(t[c])})</option>)}</select></Field>
    </RangeFilter>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat label="মোট ব্যয়" value={taka(t.cost)} sub={`${num(all.length)}টি এন্ট্রি`} tone="red" icon="💳"/>
      <Stat label="আজকের খরচ" value={taka(sum(todays, x => x.amount))} sub={`${num(todays.length)}টি আজ`} tone="red" icon="☀️"/>
      <Stat label="পণ্য ক্রয়" value={taka(t.purchase)} tone="amber" icon="📦"/>
      <Stat label="বেতন + কমিশন" value={taka(t.salary + t.commission)} sub={`বেতন ${taka(t.salary)} • কমিশন ${taka(t.commission)}`} tone="red" icon="💰"/>
      <Stat label="দৈনিক গড় খরচ" value={taka(Math.round(t.cost / Math.max(1, listPeriods(first, last, 'day').length) / 100) * 100)} tone="amber" icon="📊"/>
    </div>
    <div className="grid gap-4 xl:grid-cols-3">
      <Panel title="দৈনিক খরচের প্রবণতা"><TrendLineChart height={215} data={days.map(d => ({label: d.label, cost: d.cost}))} series={[{key: 'cost', label: 'মোট খরচ', color: '#ef4444'}]}/></Panel>
      <Panel title="খরচের ধরন অনুযায়ী তুলনা" subtitle="শেষ ১০ দিন"><GroupedBarChart height={215} data={days.slice(-10).map(d => ({label: d.label, purchase: d.purchase, expense: d.expense, commission: d.commission, salary: d.salary}))} series={COST_TYPES.map(c => ({key: c, label: TYPE_META[c].label, color: TYPE_META[c].color}))}/></Panel>
      <Panel title="খাতভিত্তিক খরচ"><DonutChart size={190} centerLabel="মোট খরচ" data={categories.slice(0, 8).map(c => ({name: c.name, value: c.amount, color: c.color}))} centerValue={taka(t.cost)}/></Panel>
    </div>
    <div className="grid items-start gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel title="🧑‍💼 স্টাফ অনুযায়ী বেতন ও কমিশন"><HBarChart color="#dc2626" data={groupSum(all.filter(x => x.type === 'salary' || x.type === 'commission'), x => x.staff, x => x.amount).map(s => ({name: s.name, value: s.amount}))}/></Panel>
      </div>
      <div className="space-y-4">
        <Panel title="খরচ এন্ট্রি লিস্ট" subtitle={`${num(list.length)}টি এন্ট্রি, মোট ${taka(sum(list, x => x.amount))} • [A] = নিজে থেকে আসা${list.length > 500 ? ' • প্রথম 500টি দেখাচ্ছে' : ''}`} bodyClass="!px-0"><TxnTable memos={await memoKeys()} rows={list.slice(0, 500)} remove={canDeleteEntries(user) ? remove : undefined} max="max-h-[560px]"/></Panel>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="খাতভিত্তিক তালিকা"><div className="space-y-2">{categories.map(c => <BarRow key={c.name} dot label={`${c.name} (${c.count})`} value={`${taka(c.amount)} • ${pct((c.amount / Math.max(1, t.cost)) * 100)}`} share={c.amount / Math.max(1, t.cost)} color={c.color}/>)}</div></Panel>
          <Panel title="মাস অনুযায়ী খরচ"><div className="space-y-2">{months.map(m => <BarRow key={m.period} label={m.label} value={taka(m.cost)} share={m.cost / Math.max(1, ...months.map(x => x.cost))} color="#ef4444"/>)}</div></Panel>
        </div>
      </div>
    </div>
  </div></AppShell>;
}
