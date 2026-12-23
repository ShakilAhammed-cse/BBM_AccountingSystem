import {redirect} from 'next/navigation';
import AppShell from '@/components/AppShell';
import {Chip, Notice, PageHeader, Panel, Td, Th, btnPrimary, inputCls} from '@/components/ui';
import {audit} from '@/lib/audit';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {can, monthBounds, monthDays, today, validDate} from '@/lib/domain';
import {ATTENDANCE, ATT_META, bnDateLong, bnMonthLabel, type Attendance} from '@/lib/format';
import {finish, idParam, type Query} from '@/lib/pages';

const SHORT: Record<Attendance, string> = {present: 'উ', leave: 'ছু', absent: 'অ', weekend: 'সা'};

export default async function AttendancePage({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner', 'admin']), q = await searchParams;
  if (!can(user, 'manage_staff')) redirect('/dashboard');
  let date = today();
  try { if (q.date) date = validDate(q.date); } catch { /* keep today */ }
  const month = date.slice(0, 7), {start, end} = monthBounds(month);
  const rows = await sql`SELECT user_id, date::text date, status, note FROM attendance WHERE date >= ${start} AND date < ${end}`;
  const people = await sql`SELECT id, name, role, job_title FROM users WHERE (active AND role IN ('admin', 'staff')) OR id IN (SELECT user_id FROM attendance WHERE date >= ${start} AND date < ${end}) ORDER BY name`;
  const at = new Map(rows.map((r: any) => [`${r.user_id}${r.date}`, r]));

  async function save(fd: FormData) {
    'use server';
    const u = await requireUser(['owner', 'admin']);
    if (!can(u, 'manage_staff')) redirect('/dashboard');
    const day = String(fd.get('date') ?? '');
    await finish(`/attendance?date=${encodeURIComponent(day)}`, async () => {
      validDate(day);
      let saved = 0;
      for (const [key, value] of fd.entries()) {
        const id = key.startsWith('status:') ? idParam(key.slice(7)) : '', status = String(value) as Attendance;
        if (!id || !ATTENDANCE.includes(status)) continue;
        const note = String(fd.get(`note:${id}`) ?? '').trim().slice(0, 300);
        const [old] = await sql`SELECT * FROM attendance WHERE user_id = ${id} AND date = ${day}`;
        if (old && old.status === status && old.note === note) continue;
        const [row] = await sql`INSERT INTO attendance(user_id, date, status, note, created_by) VALUES (${id}, ${day}, ${status}, ${note}, ${u.id})
          ON CONFLICT(user_id, date) DO UPDATE SET status = excluded.status, note = excluded.note, updated_at = now() RETURNING *`;
        await audit(u.id, old ? 'update' : 'create', 'attendance', String(row.id), old, row);
        saved++;
      }
      return saved ? `${saved} জনের হাজিরা সংরক্ষণ হয়েছে` : 'কোনো পরিবর্তন ছিল না';
    });
  }

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="হাজিরা" subtitle="প্রতিদিন একবার দিন। বেতনের পাতায় উপস্থিত ও ছুটির দিন নিজে থেকে গোনা হয়।" badge={bnMonthLabel(month)} action={<form className="flex gap-2"><input type="date" name="date" defaultValue={date} aria-label="তারিখ" className={inputCls}/><button className="btn secondary">দেখুন</button></form>}/>
    <Notice ok={q.ok} error={q.error}/>
    <Panel title={bnDateLong(date)} subtitle="যাদের ঘর খালি রাখবেন তাদের হাজিরা সেভ হবে না"><form action={save} key={date + (q.ok ?? '')} className="space-y-3"><input type="hidden" name="date" value={date}/>
      {people.map((p: any) => { const cur: any = at.get(`${p.id}${date}`); return <div key={p.id} className="grid gap-2 border-b border-slate-100 pb-3 sm:grid-cols-[180px_auto_minmax(0,1fr)] sm:items-center">
        <span className="text-sm font-bold">{p.name}<span className="block text-[13px] font-normal text-slate-600">{p.job_title || p.role}</span></span>
        <span className="flex flex-wrap gap-3">{ATTENDANCE.map(s => <label key={s} className="flex items-center gap-1.5 text-sm"><input type="radio" name={`status:${p.id}`} value={s} defaultChecked={cur?.status === s}/>{ATT_META[s].label}</label>)}</span>
        <input name={`note:${p.id}`} defaultValue={cur?.note ?? ''} placeholder="নোট (থাকলে)" aria-label={`${p.name} নোট`} className={inputCls}/></div>; })}
      <button className={btnPrimary}>💾 হাজিরা সেভ করুন</button></form></Panel>
    <Panel title={`${bnMonthLabel(month)} মাসের হাজিরা`} subtitle={ATTENDANCE.map(s => `${SHORT[s]} = ${ATT_META[s].label}`).join(' • ')} bodyClass="!px-0"><div className="scroll-hint overflow-x-auto"><table className="min-w-full">
      <thead className="bg-slate-50"><tr><Th>স্টাফ</Th><Th>উপস্থিত</Th><Th>ছুটি</Th><Th>অনুপস্থিত</Th>{monthDays(month).map(d => <Th key={d} className="!px-1 text-center">{Number(d.slice(8))}</Th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{people.map((p: any) => { const n = (...s: string[]) => rows.filter((r: any) => r.user_id === p.id && s.includes(r.status)).length; return <tr key={p.id}><Td className="font-semibold">{p.name}</Td><Td>{n('present')}</Td><Td>{n('leave', 'weekend')}</Td><Td>{n('absent')}</Td>
        {monthDays(month).map(d => { const s = (at.get(`${p.id}${d}`) as any)?.status as Attendance | undefined; return <Td key={d} className="!px-1 text-center">{s ? <Chip className={`${ATT_META[s].chip} !px-1`}>{SHORT[s]}</Chip> : <span className="text-slate-300">·</span>}</Td>; })}</tr>; })}</tbody></table></div></Panel>
  </div></AppShell>;
}
