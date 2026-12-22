import AppShell from '@/components/AppShell';
import {Chip, Field, Notice, PageHeader, Panel, Stat, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import {computeTotals, sum} from '@/lib/agg';
import {audit} from '@/lib/audit';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {addDays, currentMonth, money, monthBounds, num, taka, today, validDate} from '@/lib/domain';
import {STATUS_META, bnDate, bnMonthLabel} from '@/lib/format';
import {listTxns} from '@/lib/ledger';
import {finish, idParam, type Query} from '@/lib/pages';
import {payroll, type PayRow} from '@/lib/payroll';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function Salaries({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner']), q = await searchParams;
  const month = MONTH.test(q.month || '') ? q.month! : currentMonth(), {start, end} = monthBounds(month);
  const rows = await payroll(month), txns = await listTxns(user, {from: start, to: addDays(end, -1)});
  const t = computeTotals(txns), unaccounted = sum(txns.filter(x => x.unaccounted), x => x.amount);
  const basic = sum(rows, r => r.net), commission = sum(rows, r => r.commission);
  // Pay is charged to the month it is for here, whether or not it has been paid yet.
  const before = t.revenue - t.purchase - (t.expense - unaccounted), net = before - basic - commission - unaccounted;

  async function save(fd: FormData) {
    'use server';
    const u = await requireUser(['owner']);
    await finish(`/salaries?month=${month}`, async () => {
      const id = idParam(String(fd.get('user_id')));
      if (!id) throw Error('স্টাফ পাওয়া যায়নি');
      const of = (k: string) => (String(fd.get(k) ?? '').trim() ? money(fd.get(k)) : 0);
      const v = {amount: of('amount'), bonus: of('bonus'), deduction: of('deduction'), advance: of('advance')};
      if (v.amount + v.bonus - v.deduction - v.advance < 0) throw Error('কর্তন ও অগ্রিম মিলে বেতনের চেয়ে বেশি হয়ে গেছে');
      const paid = fd.get('paid') === 'on', on = String(fd.get('paid_on') ?? '');
      const [old] = await sql`SELECT * FROM salaries WHERE user_id = ${id} AND month = ${start}`;
      const [row] = await sql`
        INSERT INTO salaries(user_id, month, amount, bonus, deduction, advance, paid, paid_on, notes)
        VALUES (${id}, ${start}, ${v.amount}, ${v.bonus}, ${v.deduction}, ${v.advance}, ${paid}, ${paid ? (on ? validDate(on) : today()) : null}, ${String(fd.get('notes') ?? '').trim()})
        ON CONFLICT(user_id, month) DO UPDATE SET amount = excluded.amount, bonus = excluded.bonus, deduction = excluded.deduction,
          advance = excluded.advance, paid = excluded.paid, paid_on = excluded.paid_on, notes = excluded.notes, updated_at = now() RETURNING *`;
      await audit(u.id, old ? 'update' : 'create', 'salary', String(row.id), old, row);
      return 'বেতনের হিসাব সংরক্ষণ হয়েছে';
    });
  }
  async function comment(fd: FormData) {
    'use server';
    const u = await requireUser(['owner']);
    await finish(`/salaries?month=${month}`, async () => {
      const id = idParam(String(fd.get('user_id'))), message = String(fd.get('message') ?? '').trim().slice(0, 1000);
      if (!id || !message) throw Error('মন্তব্য লিখুন');
      const [row] = await sql`INSERT INTO salary_comments(user_id, month, author, message, created_by) VALUES (${id}, ${start}, ${u.name}, ${message}, ${u.id}) RETURNING *`;
      await audit(u.id, 'create', 'salary_comment', String(row.id), undefined, row);
      return 'মন্তব্য যুক্ত হয়েছে';
    });
  }

  const person = (r: PayRow) => <Panel key={r.id} title={r.name} subtitle={`${r.job_title || r.role}${r.joined_on ? ` • যোগদান ${bnDate(r.joined_on)}` : ''} • উপস্থিত ${r.present}, ছুটি ${r.leave}, অনুপস্থিত ${r.absent} দিন`}
    action={<Chip className={r.paid ? STATUS_META.delivered.chip : STATUS_META.pending.chip}>{r.paid ? 'পরিশোধিত' : r.saved ? 'বাকি' : 'সেভ করা হয়নি'}</Chip>}>
    <form action={save} className="space-y-3" key={JSON.stringify(r)}><input type="hidden" name="user_id" value={r.id}/>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{([['amount', 'মূল বেতন', r.base], ['bonus', 'বোনাস', r.bonus], ['deduction', 'কর্তন', r.deduction], ['advance', 'অগ্রিম', r.advance]] as const).map(([k, l, v]) => <Field key={k} label={l}><input name={k} inputMode="decimal" defaultValue={v / 100} className={inputCls}/></Field>)}</div>
      <div className="grid grid-cols-2 items-end gap-3"><label className="flex items-center gap-2 py-2 text-sm font-semibold"><input type="checkbox" name="paid" defaultChecked={r.paid}/> পরিশোধ হয়েছে</label>
        <Field label="পরিশোধের তারিখ"><input type="date" name="paid_on" defaultValue={r.paid_on ?? ''} className={inputCls}/></Field></div>
      <Field label="নোট"><input name="notes" defaultValue={r.notes} className={inputCls}/></Field>
      <button className={btnPrimary}>সংরক্ষণ করুন</button></form>
    <form action={comment} className="mt-4 flex gap-2 border-t border-slate-100 pt-3" key={`c${r.comments.length}`}><input type="hidden" name="user_id" value={r.id}/><input name="message" required placeholder="মন্তব্য লিখুন" aria-label="মন্তব্য" className={inputCls}/><button className="btn secondary">যোগ</button></form>
    {r.comments.map(c => <p key={c.id} className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{c.message}<span className="block text-[10px] text-slate-400">{c.author} • {bnDate(c.date)}</span></p>)}
  </Panel>;

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="বেতন ও লাভ-ক্ষতির হিসাব" subtitle="কমিশন ও হাজিরা নিজে থেকে আসে। বেতন পরিশোধ দেখালে তা মূল খাতায় খরচ হিসেবে যোগ হয়।" badge={bnMonthLabel(month)}
      action={<form className="flex gap-2"><input type="month" name="month" defaultValue={month} aria-label="মাস" className={inputCls}/><button className="btn secondary">দেখুন</button></form>}/>
    <Notice ok={q.ok} error={q.error}/>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Gross Sales" value={taka(t.sale)} tone="green" icon="📈"/>
      <Stat label="Profit Before Salary" value={taka(before)} sub="কমিশন ও বেতন বাদ দেওয়ার আগে" tone="blue" icon="⚖️"/>
      <Stat label="Total Payable (বেতন + কমিশন)" value={taka(basic + commission)} sub={`বেতন ${taka(basic)} • কমিশন ${taka(commission)}`} tone="red" icon="💰"/>
      <Stat label="Net Profit / Loss" value={taka(net)} sub={unaccounted ? `হিসাব-বহির্ভূত ${taka(unaccounted)} বাদে` : undefined} tone={net >= 0 ? 'green' : 'red'} icon="🏆"/>
    </div>
    <Panel title="বেতনের তালিকা" bodyClass="!px-0"><div className="overflow-x-auto"><table className="min-w-full"><thead className="bg-slate-50"><tr>{['কর্মী', 'উপস্থিত / ছুটি / অনুপস্থিত', 'মূল বেতন', 'বোনাস', 'কর্তন', 'অগ্রিম', 'নিট বেতন', 'ডেলিভারি', 'কমিশন', 'মোট প্রদেয়', 'স্ট্যাটাস'].map(h => <Th key={h}>{h}</Th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{rows.map(r => <tr key={r.id}><Td className="font-semibold">{r.name}</Td><Td>{r.present} / {r.leave} / {r.absent}</Td><Td>{taka(r.base)}</Td><Td>{taka(r.bonus)}</Td><Td>{taka(r.deduction)}</Td><Td>{taka(r.advance)}</Td><Td>{taka(r.net)}</Td><Td>{num(r.delivered)}</Td><Td>{taka(r.commission)}</Td><Td className="font-extrabold">{taka(r.payable)}</Td><Td>{r.paid ? `পরিশোধিত (${bnDate(r.paid_on)})` : 'বাকি'}</Td></tr>)}</tbody>
      <tfoot className="bg-slate-50 font-extrabold"><tr><Td>মোট</Td><Td/><Td>{taka(sum(rows, r => r.base))}</Td><Td>{taka(sum(rows, r => r.bonus))}</Td><Td>{taka(sum(rows, r => r.deduction))}</Td><Td>{taka(sum(rows, r => r.advance))}</Td><Td>{taka(basic)}</Td><Td>{num(sum(rows, r => r.delivered))}</Td><Td>{taka(commission)}</Td><Td>{taka(basic + commission)}</Td><Td/></tr></tfoot></table></div></Panel>
    <div className="grid items-start gap-4 xl:grid-cols-2">{rows.map(person)}</div>
  </div></AppShell>;
}
