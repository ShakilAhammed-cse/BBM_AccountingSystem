import AppShell from '@/components/AppShell';
import Link from 'next/link';
import SubmitButton from '@/components/SubmitButton';
import {PopupButton, StayForm} from '@/components/Popup';
import {ConfirmButton, CsvButton} from '@/components/controls';
import {Empty, Field, Notice, PageHeader, Panel, Stat, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import {requireUser} from '@/lib/auth';
import {addCashEntry, deleteCashDay, deleteCashEntry, readCash, saveCashDay, updateCashEntry} from '@/lib/cash';
import {addDays, taka, today, validDate} from '@/lib/domain';
import {canDeleteEntries} from '@/lib/entries';
import {bnDate, bnDateLong, bnMonthLabel} from '@/lib/format';
import {attempt, finish, type Query} from '@/lib/pages';

const gap = (d: number | null) => (d == null ? '—' : d === 0 ? 'মিলেছে ✓' : d < 0 ? `${taka(-d)} কম` : `${taka(d)} বেশি`);
const gapCls = (d: number | null) => (d == null ? '' : d === 0 ? 'text-emerald-700' : 'text-rose-600');
/** Back to the day the form was for. */
const dayPath = (fd: FormData) => `/cash?date=${encodeURIComponent(String(fd.get('date') ?? ''))}`;

export default async function Cash({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner', 'admin']), q = await searchParams, now = today();
  let date = now;
  try { if (q.date) date = validDate(q.date); } catch { /* keep today */ }
  const {days, entries, lines} = await readCash(), saved = days.find(d => d.date === date), mine = entries.filter(e => e.date === date);
  const before = lines.filter(l => l.date < date).at(-1)?.closing ?? 0;
  const line = lines.find(l => l.date === date) ?? {date, opening: before, in: 0, out: 0, expected: before, counted: null, diff: null, closing: before, note: ''};
  const month = lines.filter(l => l.date.startsWith(date.slice(0, 7))).reverse(), typed = (v?: number | null) => (v == null ? '' : String(v / 100));
  const canDelete = canDeleteEntries(user), typedDay = new Set(days.map(d => d.date));
  const csv = [['তারিখ', 'দিনের শুরুতে', 'এসেছে', 'বের হয়েছে', 'থাকার কথা', 'গুনে পেয়েছেন', 'কম/বেশি', 'মন্তব্য'], ...month.map(l => [l.date, ...[l.opening, l.in, l.out, l.expected, l.counted, l.diff].map(v => (v == null ? '' : v / 100)), l.note])];

  /** Says what goes with the day before it is deleted. */
  const dayWarning = (d: string) => {
    const own = entries.filter(e => e.id && e.date === d);
    return [`${bnDate(d)}-এর ক্যাশের হিসাব মুছবেন?`, own.length ? `এই দিনের ${own.length}টি ক্যাশ এন্ট্রিও মুছবে: ${own.map(e => `${e.title} ${taka(e.amount)}`).join(', ')}` : '',
      'খরচ ও বিক্রয় খাতার এন্ট্রি মুছবে না।', lines.some(l => l.date > d) ? 'পরের দিনগুলোর শুরুর ক্যাশ বদলে যেতে পারে।' : ''].filter(Boolean).join('\n');
  };

  async function saveDay(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish(dayPath(fd), async () => { await saveCashDay(u, fd); return 'দিনের ক্যাশ সেভ হয়েছে'; }); }
  async function add(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish(dayPath(fd), async () => { const e = await addCashEntry(u, fd); return `${taka(e.amount)} ক্যাশ ${e.in ? 'যোগ' : 'বাদ'} হয়েছে`; }); }
  async function remove(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish(dayPath(fd), async () => { await deleteCashEntry(u, String(fd.get('id'))); return 'এন্ট্রি মুছে ফেলা হয়েছে'; }); }
  async function change(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); return attempt(async () => ({path: `/cash?date=${await updateCashEntry(u, fd)}`, ok: 'এন্ট্রি বদলানো হয়েছে'})); }
  async function removeDay(fd: FormData) {
    'use server';
    const u = await requireUser(['owner', 'admin']);
    await finish(dayPath(fd), async () => {
      const day = String(fd.get('day') ?? ''), {stays} = await deleteCashDay(u, day);
      return `${bnDate(day)}-এর ক্যাশ মুছে ফেলা হয়েছে${stays ? '। অন্য খাতার Cash এন্ট্রি আছে বলে দিনটি তালিকায় থাকবে' : ''}`;
    });
  }

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="নগদ ক্যাশ" subtitle="প্রতিদিন কত ক্যাশ নিয়ে শুরু, কত এলো, কত গেল আর দিনশেষে কত রইল" action={<>
      <Link href={`/cash?date=${addDays(date, -1)}`} className="btn secondary">← আগের দিন</Link>{date < now && <Link href={`/cash?date=${addDays(date, 1)}`} className="btn secondary">পরের দিন →</Link>}
      <form className="flex gap-2"><input key={date} type="date" name="date" defaultValue={date} max={now} aria-label="তারিখ" className={inputCls}/><button className="btn secondary">দেখুন</button></form></>}/>
    <Notice ok={q.ok} error={q.error}/>
    <h2 className="text-lg font-extrabold">{bnDateLong(date)}{date === now ? ' (আজ)' : ''}</h2>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat label="দিনের শুরুতে ক্যাশ" value={taka(line.opening)} sub={saved?.opening == null ? 'আগের দিনের শেষ ক্যাশ' : 'নিজে লেখা'} tone="blue" icon="🌅"/>
      <Stat label="ক্যাশ এসেছে" value={taka(line.in)} tone="green" icon="⬇️"/>
      <Stat label="ক্যাশ বের হয়েছে" value={taka(line.out)} tone="red" icon="⬆️"/>
      <Stat label="দিনশেষে থাকার কথা" value={taka(line.expected)} sub="শুরু + এসেছে − বের হয়েছে" tone="indigo" icon="🧮"/>
      <Stat label="গুনে পেয়েছেন" value={line.counted == null ? '—' : taka(line.counted)} sub={line.counted == null ? 'এখনো লেখা হয়নি' : gap(line.diff)} tone={line.diff ? 'red' : 'green'} icon="💵"/>
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div id="day" className="scroll-mt-28"><Panel title="🌙 দিনশেষে ক্যাশ" subtitle="দিনশেষে হাতের ক্যাশ গুনে লিখুন। পরের দিন এই টাকা দিয়েই শুরু হবে।"><form key={`${date}${saved?.opening}${saved?.counted}${saved?.note}`} action={saveDay} className="space-y-3"><input type="hidden" name="date" value={date}/>
        <Field label="দিনশেষে কত ক্যাশ আছে (৳)"><input name="counted" inputMode="decimal" defaultValue={typed(saved?.counted)} className={inputCls}/></Field>
        <Field label="দিনের শুরুতে কত ছিল (৳)" hint="শুধু প্রথম দিন লিখুন। পরে খালি রাখলে আগের দিনের শেষ ক্যাশ বসে যাবে।"><input name="opening" inputMode="decimal" defaultValue={typed(saved?.opening)} className={inputCls}/></Field>
        <Field label="মন্তব্য"><input name="note" maxLength={300} defaultValue={saved?.note ?? ''} className={inputCls}/></Field>
        <SubmitButton busy="সেভ হচ্ছে…" className={`${btnPrimary} w-full`}>💾 দিনের ক্যাশ সেভ করুন</SubmitButton></form></Panel></div>
      <Panel title="➕ ক্যাশ এলো / গেল" subtitle="যেমন: কুরিয়ার থেকে টাকা পেলেন, ব্যাংকে জমা দিলেন, নিজে নিলেন। এতে লাভ-ক্ষতির হিসাব বদলায় না।"><form key={`${date}${mine.length}`} action={add} className="space-y-3"><input type="hidden" name="date" value={date}/>
        <div className="grid grid-cols-2 gap-3"><Field label="কোনটা *"><select name="direction" className={inputCls}><option value="in">ক্যাশ এসেছে</option><option value="out">ক্যাশ বের হয়েছে</option></select></Field>
          <Field label="কত টাকা (৳) *"><input name="amount" required inputMode="decimal" className={inputCls}/></Field></div>
        <Field label="কীসের টাকা *"><input name="title" required maxLength={200} list="cash-titles" className={inputCls}/></Field><datalist id="cash-titles">{['কুরিয়ার থেকে পেলাম', 'কাস্টমার থেকে পেলাম', 'ব্যাংক থেকে তুললাম', 'ব্যাংকে জমা', 'মালিক নিলেন', 'স্টাফের বেতন'].map(t => <option key={t} value={t}/>)}</datalist>
        <SubmitButton busy="সেভ হচ্ছে…" className={`${btnPrimary} w-full`}>💾 সেভ করুন</SubmitButton></form></Panel>
    </div>
    <Panel title="এই দিনের ক্যাশ লেনদেন" subtitle="খরচ, বিক্রয় ও মূল খাতায় পেমেন্ট মাধ্যম Cash দিয়ে লেখা এন্ট্রি নিজে থেকেই আসে, এখানে আবার লিখবেন না" bodyClass="!px-0">{!mine.length ? <Empty text="এই দিনে কোনো ক্যাশ লেনদেন নেই"/> : <div className="overflow-x-auto"><table className="min-w-full">
      <thead className="bg-slate-50"><tr><Th>কীসের টাকা</Th><Th>এসেছে</Th><Th>বের হয়েছে</Th><Th/></tr></thead>
      <tbody className="divide-y divide-slate-100">{mine.map(e => <tr key={e.id ?? e.ref}><Td className="font-semibold">{e.title}{e.ref && <span className="ml-1 text-sm font-normal text-slate-600">[A] {e.ref}</span>}</Td><Td className="font-bold text-emerald-700">{e.in ? taka(e.amount) : '—'}</Td><Td className="font-bold text-rose-600">{e.in ? '—' : taka(e.amount)}</Td>
        <Td>{e.id && canDelete && <div className="flex items-center gap-4"><PopupButton key={`${e.id}${e.date}${e.in}${e.amount}${e.title}`} label="বদলান" className="min-h-10 text-sm font-semibold text-emerald-700 hover:underline" title="✏️ ক্যাশ এন্ট্রি বদলান"><StayForm action={change} className="space-y-3"><input type="hidden" name="id" value={e.id}/>
          <Field label="তারিখ *"><input type="date" name="date" required max={now} defaultValue={e.date} className={inputCls}/></Field>
          <Field label="কোনটা *"><select name="direction" defaultValue={e.in ? 'in' : 'out'} className={inputCls}><option value="in">ক্যাশ এসেছে</option><option value="out">ক্যাশ বের হয়েছে</option></select></Field>
          <Field label="কত টাকা (৳) *"><input name="amount" required inputMode="decimal" defaultValue={typed(e.amount)} className={inputCls}/></Field>
          <Field label="কীসের টাকা *"><input name="title" required maxLength={200} list="cash-titles" defaultValue={e.title} className={inputCls}/></Field>
          <button className={`${btnPrimary} min-h-12 w-full`}>💾 পরিবর্তন সেভ করুন</button></StayForm></PopupButton><form action={remove}><input type="hidden" name="id" value={e.id}/><input type="hidden" name="date" value={date}/><ConfirmButton message={`"${e.title}" ${taka(e.amount)} এন্ট্রিটি মুছবেন?`} className="min-h-10 text-sm font-semibold text-rose-600 hover:underline">মুছুন</ConfirmButton></form></div>}</Td></tr>)}</tbody></table></div>}</Panel>
    <Panel title={`${bnMonthLabel(date.slice(0, 7))} মাসের ক্যাশ`} subtitle="বদলান চাপলে সেই দিন উপরে খুলবে, টাকা বদলে আবার সেভ করুন" action={<CsvButton rows={csv} name={`cash-${date.slice(0, 7)}.csv`} className="btn secondary"/>} bodyClass="!px-0">{!month.length ? <Empty text="এই মাসে কোনো ক্যাশের হিসাব নেই"/> : <div className="scroll-hint overflow-x-auto"><table className="min-w-full">
      <thead className="bg-slate-50"><tr><Th>তারিখ</Th><Th>অ্যাকশন</Th><Th>দিনশেষে ক্যাশ</Th><Th>কম / বেশি</Th><Th>শুরুতে</Th><Th>এসেছে</Th><Th>বের হয়েছে</Th><Th>মন্তব্য</Th></tr></thead>
      <tbody className="divide-y divide-slate-100">{month.map(l => <tr key={l.date} className={l.date === date ? 'bg-emerald-50' : ''}><Td><Link href={`/cash?date=${l.date}`} className="font-bold underline">{bnDate(l.date)}</Link></Td>
        <Td><div className="actions"><Link href={`/cash?date=${l.date}#day`} className="btn secondary">বদলান</Link>{canDelete && (typedDay.has(l.date) || entries.some(e => e.id && e.date === l.date)) && <form action={removeDay}><input type="hidden" name="date" value={date}/><input type="hidden" name="day" value={l.date}/><ConfirmButton message={dayWarning(l.date)} className="btn danger">মুছুন</ConfirmButton></form>}</div></Td><Td className="font-extrabold">{taka(l.closing)}{l.counted == null && <span className="block text-sm font-normal text-slate-600">গোনা হয়নি, হিসাব করা</span>}</Td><Td className={`font-semibold ${gapCls(l.diff)}`}>{gap(l.diff)}</Td><Td>{taka(l.opening)}</Td><Td>{taka(l.in)}</Td><Td>{taka(l.out)}</Td><Td>{l.note || '—'}</Td></tr>)}</tbody></table></div>}</Panel>
  </div></AppShell>;
}
