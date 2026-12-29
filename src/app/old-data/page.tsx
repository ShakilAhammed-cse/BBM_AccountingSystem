import AppShell from '@/components/AppShell';
import {ConfirmButton} from '@/components/controls';
import OldDataDelete from '@/components/OldDataDelete';
import {Field, Notice, PageHeader, Panel, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import {requireUser} from '@/lib/auth';
import {addDays, currentMonth, monthBounds, num, shortDate, taka, today} from '@/lib/domain';
import {bnMonthLabel} from '@/lib/format';
import {CONFIRM_WORDS, COUNT_LABELS, clearOldData, cutoff, listResets, previewOldData, restoreOldData, seenKey} from '@/lib/old-data';
import {attempt, finish, type Query} from '@/lib/pages';

/** The last day of a month that is over: today when the month ends today. */
const lastMonthEnd = () => { const {start, end} = monthBounds(currentMonth()); return addDays(end, -1) === today() ? today() : addDays(start, -1); };

export default async function OldData({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner']), q = await searchParams;
  let upto = lastMonthEnd(), dateError = '';
  try { if (q.upto) upto = cutoff(q.upto); } catch (e) { dateError = (e as Error).message; }
  const keepOpen = q.open !== 'delete', p = await previewOldData(upto, keepOpen), resets = await listResets();
  const open = p.open.reduce((a, o) => a + o.n, 0), monthEnd = addDays(monthBounds(p.month).end, -1) === upto;

  async function clear(fd: FormData) { 'use server'; const u = await requireUser(['owner']); return attempt(async () => ({path: '/old-data', ok: await clearOldData(u, fd)})); }
  async function restore(fd: FormData) { 'use server'; const u = await requireUser(['owner']); await finish('/old-data', () => restoreOldData(u, String(fd.get('id') ?? ''))); }

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="পুরোনো হিসাব মুছুন" subtitle="নতুন করে হিসাব শুরু করতে একটা তারিখ পর্যন্ত সব হিসাব মুছে ফেলুন"/>
    <Notice ok={q.ok} error={q.error || dateError}/>

    <Panel title="১. কোন তারিখ পর্যন্ত মুছবেন">
      <form className="grid items-end gap-3 sm:grid-cols-3">
        <Field label="এই তারিখ পর্যন্ত (এই দিনসহ)"><input key={upto} type="date" name="upto" defaultValue={upto} max={today()} required className={inputCls}/></Field>
        <Field label="যে অর্ডার এখনো ডেলিভারি হয়নি"><select key={String(keepOpen)} name="open" defaultValue={keepOpen ? 'keep' : 'delete'} className={inputCls}><option value="keep">রেখে দিন</option><option value="delete">সেগুলোও মুছুন</option></select></Field>
        <button className={btnPrimary}>কী কী মুছবে দেখুন</button>
      </form>
    </Panel>

    <Panel title={`২. ${shortDate(upto)} পর্যন্ত যা মুছবে`} subtitle="এর পরের তারিখের কোনো হিসাব মুছবে না" bodyClass="!px-0">
      <table className="min-w-full"><thead className="bg-slate-50"><tr><Th>হিসাব</Th><Th>সংখ্যা</Th></tr></thead>
        <tbody className="divide-y divide-slate-100">{(Object.keys(COUNT_LABELS) as (keyof typeof COUNT_LABELS)[]).filter(k => p.counts[k]).map(k => <tr key={k}><Td className="!whitespace-normal text-base">{COUNT_LABELS[k]}{k === 'orders' && p.sale > 0 && <span className="block text-sm text-slate-600">মোট বিক্রয় {taka(p.sale)}</span>}</Td><Td className="text-base font-bold">{num(p.counts[k])}টি</Td></tr>)}
          {!p.total && <tr><Td className="!whitespace-normal text-base">এই তারিখ পর্যন্ত মোছার মতো কোনো হিসাব নেই।</Td><Td/></tr>}</tbody></table>
      <ul className="list-disc space-y-1.5 px-5 pl-9 pt-4 text-[15px] text-slate-700">
        <li><b>যা থাকবে:</b> স্টাফ ও তাদের বেতন-কমিশনের হার, দোকান, পণ্য, ফর্ম ও পাঠাও সেটিংস, আর অডিটের ইতিহাস।</li>
        {open > 0 && <li>{num(open)}টি অর্ডার এখনো ডেলিভারি হয়নি ({p.open.map(o => `${o.label} ${num(o.n)}`).join(', ')})। {keepOpen ? 'এগুলো মুছবে না, আগের তারিখেই থাকবে।' : <b className="text-rose-700">এগুলোও মুছবে, পরে ডেলিভারি হলেও হিসাবে আসবে না।</b>}</li>}
        <li>অর্ডার নম্বর আগের পর থেকেই চলবে, ১ থেকে শুরু হবে না।</li>
        <li>মোছার পর নগদ ক্যাশ পাতায় নতুন দিনের শুরুর ক্যাশ লিখে নিন।</li>
      </ul>
      {p.unpaid.length > 0 && <p className="mx-5 mt-4 rounded-xl bg-amber-50 px-4 py-3 text-[15px] text-amber-900 ring-1 ring-amber-200"><b>{bnMonthLabel(p.month)} মাসের বেতন বাকি:</b> {p.unpaid.map(s => `${s.name} ${taka(s.payable)}`).join(', ')}। অর্ডার মুছলে ওই মাসের কমিশন আর দেখা যাবে না, তাই আগে বেতন মিটিয়ে নিন।</p>}
      {p.total > 0 && !monthEnd && <p className="mx-5 mt-4 rounded-xl bg-amber-50 px-4 py-3 text-[15px] text-amber-900 ring-1 ring-amber-200">{shortDate(upto)} মাসের শেষ দিন নয়, তাই {bnMonthLabel(p.month)} মাসের হিসাব অর্ধেক থাকবে। ওই মাসের বেতন ও টার্গেট মুছবে না।</p>}
    </Panel>

    {p.total > 0 && <>
      <Panel title="৩. আগে এক্সেলে রেখে দিন">
        <a href={`/api/export/excel?scope=upto&to=${upto}`} download className={`${btnPrimary} min-h-12`}>⬇️ {shortDate(upto)} পর্যন্ত সব হিসাব (এক্সেল)</a>
        <p className="mt-3 text-[15px] text-slate-700">অর্ডার, খরচ, ক্যাশ, কল লগ, হাজিরা, বেতন সব আলাদা শিটে আছে।{p.counts.memos > 0 && ' মেমোর ছবি এক্সেলে যায় না, দরকারি ছবি আগে মেমো পাতা থেকে নামিয়ে নিন।'}</p>
      </Panel>
      <section className="rounded-2xl border-2 border-rose-300 bg-rose-50 px-5 py-4">
        <h3 className="text-lg font-extrabold text-rose-800">৪. সতর্কতা: সব পুরোনো হিসাব মুছে যাবে</h3>
        <p className="mb-4 mt-1 text-[15px] text-slate-800">{shortDate(upto)} পর্যন্ত মোট {num(p.total)}টি এন্ট্রি অ্যাপের সব পাতা ও রিপোর্ট থেকে চলে যাবে। স্টাফরাও আর দেখতে পাবে না।</p>
        <OldDataDelete key={upto + keepOpen + seenKey(p.counts)} action={clear} words={CONFIRM_WORDS} label={`${shortDate(upto)} পর্যন্ত সব মুছে ফেলুন`}>
          <input type="hidden" name="upto" value={upto}/><input type="hidden" name="open" value={keepOpen ? 'keep' : 'delete'}/><input type="hidden" name="seen" value={seenKey(p.counts)}/>
        </OldDataDelete>
      </section></>}

    {resets.length > 0 && <Panel title="আগে যা মোছা হয়েছে" subtitle="ভুলে মুছে থাকলে এখান থেকে ফিরিয়ে আনা যাবে"><ul className="divide-y divide-slate-100">{resets.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="text-[15px] text-slate-800"><b>{shortDate(r.upto)} পর্যন্ত {num(r.total)}টি এন্ট্রি</b><span className="block text-sm text-slate-600">{r.name}, {r.at.toLocaleString('en-GB', {timeZone: 'Asia/Dhaka', dateStyle: 'short', timeStyle: 'short'})}</span></span>
      {r.restored ? <span className="text-sm font-semibold text-emerald-700">ফিরিয়ে আনা হয়েছে</span> : <form action={restore}><input type="hidden" name="id" value={r.id}/><ConfirmButton className="btn secondary" message={`${shortDate(r.upto)} পর্যন্ত মোছা ${r.total}টি এন্ট্রি আবার হিসাবে ফিরিয়ে আনবেন?`}>ফিরিয়ে আনুন</ConfirmButton></form>}
    </li>)}</ul></Panel>}
  </div></AppShell>;
}
