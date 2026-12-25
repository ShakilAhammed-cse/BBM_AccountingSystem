import AppShell from '@/components/AppShell';
import {DonutChart} from '@/components/charts';
import {EntryForm, RangeFilter, TxnTable} from '@/components/ledger-ui';
import {ExcelLinks, Field, Notice, PageHeader, Panel, Stat, inputCls} from '@/components/ui';
import {computeTotals} from '@/lib/agg';
import {requireUser} from '@/lib/auth';
import {num, taka} from '@/lib/domain';
import {canDeleteEntries, createEntry, deleteEntry} from '@/lib/entries';
import {TXN_TYPES, TYPE_META, pct, type TxnType} from '@/lib/format';
import {listTxns} from '@/lib/ledger';
import {memoKeys} from '@/lib/memos';
import {activeShops, activeStaff, allShops, finish, idParam, rangeFrom, type Query} from '@/lib/pages';

export default async function Ledger({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner', 'admin']), q = await searchParams;
  const {range, from, to} = rangeFrom(q, 'this_month'), shop = idParam(q.shop), staff = idParam(q.staff), search = (q.q || '').trim();
  const type = TXN_TYPES.includes(q.type as TxnType) ? q.type! : '', key = search.toLowerCase();
  const all = await listTxns(user, {from, to, shop, staff}), t = computeTotals(all);
  const list = all.filter(x => (!type || x.type === type) && (!key || `${x.ref} ${x.category} ${x.description} ${x.staff ?? ''}`.toLowerCase().includes(key)));

  async function add(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish('/ledger', async () => `এন্ট্রি খাতায় যুক্ত হয়েছে: ${taka((await createEntry(u, fd)).amount)}`); }
  async function remove(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish('/ledger', async () => { await deleteEntry(u, String(fd.get('id'))); return 'এন্ট্রি মুছে ফেলা হয়েছে'; }); }

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="মূল খাতা" subtitle="সব আয় ও ব্যয় একসাথে। অর্ডার, কমিশন ও পরিশোধিত বেতন নিজে থেকেই এখানে আসে।" badge={`${num(all.length)} এন্ট্রি`} action={<ExcelLinks query={`from=${from}&to=${to}${from || to ? '' : '&scope=all'}`}/>}/>
    <Notice ok={q.ok} error={q.error}/>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="মোট বিক্রয়" value={taka(t.sale)} sub={`অন্য আয় ${taka(t.income)}`} tone="green" icon="📈"/>
      <Stat label="মোট ক্রয়" value={taka(t.purchase)} tone="amber" icon="📦"/>
      <Stat label="খরচ + কমিশন + বেতন" value={taka(t.expense + t.commission + t.salary)} sub={`খরচ ${taka(t.expense)} • কমিশন ${taka(t.commission)} • বেতন ${taka(t.salary)}`} tone="red" icon="🧾"/>
      <Stat label="লাভ" value={taka(t.profit)} sub={`মার্জিন ${pct(t.margin)}`} tone={t.profit >= 0 ? 'green' : 'red'} icon="🏆"/>
    </div>
    <RangeFilter path="/ledger" {...{range, from, to, shop, staff, search}} shops={await allShops()} people={await activeStaff()}>
      <Field label="ধরন"><select name="type" defaultValue={type} className={inputCls}><option value="">সব ধরন</option>{TXN_TYPES.map(c => <option key={c} value={c}>{TYPE_META[c].label}</option>)}</select></Field>
    </RangeFilter>
    <div className="grid items-start gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel title="🆕 নতুন এন্ট্রি"><EntryForm action={add} types={[['expense', 'খরচ'], ['purchase', 'পণ্য ক্রয় (স্টক)'], ['income', 'অন্য আয়']]} shops={await activeShops()} people={await activeStaff()}/></Panel>
        <Panel title="ধরন অনুযায়ী বিভাজন"><DonutChart size={180} centerLabel="লাভ" centerValue={taka(t.profit)} data={TXN_TYPES.map(c => ({name: TYPE_META[c].label, value: t[c], color: TYPE_META[c].color})).filter(d => d.value > 0)}/></Panel>
      </div>
      <Panel title="ট্রানজেকশন লিস্ট" subtitle={`সবুজ = আয়, লাল = ব্যয় • [A] = নিজে থেকে আসা${list.length > 500 ? ' • প্রথম 500টি দেখাচ্ছে' : ''}`} bodyClass="!px-0"><TxnTable memos={await memoKeys()} rows={list.slice(0, 500)} remove={canDeleteEntries(user) ? remove : undefined} max="max-h-[760px]"/></Panel>
    </div>
  </div></AppShell>;
}
