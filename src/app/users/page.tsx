import {redirect} from 'next/navigation';
import AppShell from '@/components/AppShell';
import {Chip, Field, Notice, PageHeader, Panel, Stat, btnPrimary, inputCls} from '@/components/ui';
import {ConfirmButton} from '@/components/controls';
import {PopupButton, StayForm} from '@/components/Popup';
import {audit} from '@/lib/audit';
import {sum} from '@/lib/agg';
import {hashPassword, requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {money, num, taka, validDate} from '@/lib/domain';
import {bnDate} from '@/lib/format';
import {rateText} from '@/lib/order-meta';
import {attempt, finish, idParam, type Query} from '@/lib/pages';
import {canManageRates, saveCommissionRate} from '@/lib/performance';
import {deleteStaff, restoreStaff} from '@/lib/staff';

const PERMISSIONS = [['edit_transactions', 'অর্ডার এডিট'], ['delete_transactions', 'অর্ডার মোছা'], ['manage_staff', 'স্টাফ ও পাঠাও সেটিংস'], ['manage_fields', 'ফর্মের ঘর ও পণ্য']] as const;
const ROLES: Record<string, string> = {owner: 'মালিক', admin: 'অ্যাডমিন', staff: 'স্টাফ'};
const text = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

async function manager() {
  const u = await requireUser(['owner', 'admin']);
  if (!canManageRates(u)) redirect('/dashboard');
  return u;
}

export default async function Users({searchParams}: {searchParams: Promise<Query>}) {
  const user = await manager(), q = await searchParams, owner = user.role === 'owner';
  const everyone = await sql`SELECT id, name, email, phone, role, active, removed_at, commission_type, commission_rate, job_title, monthly_salary, joined_on::text joined_on FROM users ORDER BY active DESC, (role = 'owner') DESC, name`;
  const rows = everyone.filter((r: any) => !r.removed_at), removed = everyone.filter((r: any) => r.removed_at);
  const active = rows.filter((r: any) => r.active && r.role !== 'owner');

  async function create(fd: FormData) {
    'use server';
    const u = await manager();
    return attempt(async () => {
      const name = text(fd, 'name'), email = text(fd, 'email').toLowerCase(), password = String(fd.get('password') ?? ''), role = text(fd, 'role') || 'staff';
      if (!name) throw Error('নাম দিন');
      if (!email.includes('@')) throw Error('সঠিক ইমেইল দিন');
      if (password.length < 8) throw Error('পাসওয়ার্ড অন্তত ৮ অক্ষরের দিন');
      if (!(role in ROLES) || (role === 'owner' && u.role !== 'owner')) throw Error('অনুমতি নেই');
      const [same] = await sql`SELECT name, removed_at FROM users WHERE lower(email) = ${email}`;
      if (same?.removed_at) throw Error(`এই ইমেইলটি ${same.name}-এর, যাকে আগে মুছে ফেলা হয়েছে। নিচের "মুছে ফেলা স্টাফ" থেকে ফিরিয়ে আনুন।`);
      if (same) throw Error('এই ইমেইলে আগে থেকেই অ্যাকাউন্ট আছে');
      const permissions = Object.fromEntries(PERMISSIONS.map(([k]) => [k, fd.get(k) === 'on']));
      const type = fd.get('commission_type') === 'percent' ? 'percent' : 'fixed', rate = money(text(fd, 'commission_rate') || '0'), joined = text(fd, 'joined_on');
      if (type === 'percent' && rate > 10000) throw Error('শতকরা হার ১০০% এর বেশি হতে পারে না');
      // Pay is the owner's business only, as on the salary page.
      const salary = u.role === 'owner' ? money(text(fd, 'monthly_salary') || '0') : 0;
      const [row] = await sql`INSERT INTO users(name, email, phone, password_hash, role, permissions, job_title, monthly_salary, joined_on, commission_type, commission_rate)
        VALUES (${name}, ${email}, ${text(fd, 'phone')}, ${hashPassword(password)}, ${role}, ${sql.json(permissions)}, ${text(fd, 'job_title').slice(0, 100)}, ${salary}, ${joined ? validDate(joined) : null}, ${type}, ${rate})
        RETURNING id, name, email, role, commission_type, commission_rate`;
      await audit(u.id, 'create', 'user', String(row.id), undefined, row);
      return {path: '/users', ok: `${name} যুক্ত হয়েছে`};
    });
  }
  async function save(fd: FormData) {
    'use server';
    const u = await manager();
    return attempt(async () => {
      const id = idParam(text(fd, 'user_id')), [old] = await sql`SELECT id, name, phone, role, job_title, monthly_salary, joined_on::text joined_on FROM users WHERE id = ${id || null} AND removed_at IS NULL`;
      if (!old || (old.role === 'owner' && u.role !== 'owner')) throw Error('স্টাফ পাওয়া যায়নি');
      const name = text(fd, 'name'), joined = text(fd, 'joined_on');
      if (!name) throw Error('নাম দিন');
      const salary = u.role === 'owner' ? money(text(fd, 'monthly_salary') || '0') : Number(old.monthly_salary), date = joined ? validDate(joined) : null;
      await saveCommissionRate(u, fd);
      const [row] = await sql`UPDATE users SET name = ${name}, phone = ${text(fd, 'phone')}, job_title = ${text(fd, 'job_title').slice(0, 100)}, joined_on = ${date}, monthly_salary = ${salary} WHERE id = ${id}
        RETURNING id, name, phone, role, job_title, monthly_salary, joined_on::text joined_on`;
      await audit(u.id, 'update', 'user', id, old, row);
      return {path: '/users', ok: `${name}-এর তথ্য আপডেট হয়েছে`};
    });
  }
  async function toggle(fd: FormData) {
    'use server';
    const u = await manager(), id = idParam(text(fd, 'id'));
    const [old] = await sql`SELECT id, name, email, role, active FROM users WHERE id = ${id || null} AND removed_at IS NULL`;
    if (!old || (old.role === 'owner' && u.role !== 'owner') || id === u.id) redirect('/users');
    const [row] = await sql`UPDATE users SET active = NOT active WHERE id = ${id} RETURNING id, name, email, role, active`;
    await audit(u.id, 'toggle_active', 'user', id, old, row);
    redirect('/users');
  }

  async function remove(fd: FormData) {
    'use server';
    const u = await manager();
    await finish('/users', () => deleteStaff(u, text(fd, 'id')));
  }
  async function restore(fd: FormData) {
    'use server';
    const u = await manager();
    await finish('/users', () => restoreStaff(u, text(fd, 'id')));
  }

  const details = (r: any = {}) => <>
    <Field label="নাম *"><input name="name" required defaultValue={r.name} className={inputCls}/></Field>
    <Field label="পদ"><input name="job_title" list="job-titles" defaultValue={r.job_title} placeholder="যেমন: কল এজেন্ট" className={inputCls}/></Field>
    <Field label="মোবাইল"><input name="phone" type="tel" defaultValue={r.phone} className={inputCls}/></Field>
    <Field label="যোগদানের তারিখ"><input name="joined_on" type="date" defaultValue={r.joined_on ?? ''} className={inputCls}/></Field>
    {owner && <Field label="মাসিক বেতন (৳)"><input name="monthly_salary" inputMode="decimal" defaultValue={Number(r.monthly_salary ?? 0) / 100} className={inputCls}/></Field>}
    <Field label="কমিশন"><span className="flex gap-2"><input name="commission_rate" inputMode="decimal" aria-label="কমিশন রেট" defaultValue={Number(r.commission_rate ?? 0) / 100} className={inputCls}/><select name="commission_type" aria-label="কমিশনের ধরন" defaultValue={r.commission_type ?? 'fixed'} className={inputCls}><option value="fixed">৳ / ডেলিভারি</option><option value="percent">% বিক্রয়</option></select></span></Field>
  </>;

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="স্টাফ তালিকা" subtitle="এখানে যোগ করা স্টাফ সাথে সাথে অর্ডার ফর্মের Selling Staff তালিকায় চলে আসে।" badge={`${num(rows.length)} অ্যাকাউন্ট`} action={
      <PopupButton key={q.ok ?? ''} label="➕ নতুন স্টাফ" className={btnPrimary} title="🆕 নতুন স্টাফ যোগ" subtitle="ইমেইল ও পাসওয়ার্ড দিয়ে স্টাফ অ্যাপে লগইন করবেন"><StayForm action={create}>
        <div className="grid gap-3 sm:grid-cols-2">{details()}
          <Field label="ইমেইল *"><input name="email" type="email" required autoComplete="off" className={inputCls}/></Field>
          <Field label="পাসওয়ার্ড * (অন্তত ৮ অক্ষর)"><input name="password" type="password" minLength={8} required autoComplete="new-password" className={inputCls}/></Field>
          <Field label="রোল"><select name="role" className={inputCls}><option value="staff">স্টাফ</option><option value="admin">অ্যাডমিন</option>{owner && <option value="owner">মালিক</option>}</select></Field>
          <fieldset className="text-sm"><legend className="mb-1 font-semibold text-slate-600">অ্যাডমিনের অনুমতি</legend>{PERMISSIONS.map(([k, l]) => <label key={k} className="flex items-center gap-2 py-0.5"><input type="checkbox" name={k} className="h-5 w-5"/>{l}</label>)}</fieldset></div>
        <button className={`${btnPrimary} mt-4 min-h-12 w-full`}>➕ স্টাফ যোগ করুন</button></StayForm></PopupButton>}/>
    <Notice ok={q.ok} error={q.error}/>
    <datalist id="job-titles">{['কল এজেন্ট', 'সেলস এক্সিকিউটিভ', 'ডেলিভারি কোঅর্ডিনেটর', 'অ্যাকাউন্টস', 'ম্যানেজার'].map(j => <option key={j} value={j}/>)}</datalist>
    <div className={`grid grid-cols-2 gap-3 ${owner ? 'lg:grid-cols-3' : ''}`}><Stat label="চালু স্টাফ" value={num(active.length)} sub={`মোট অ্যাকাউন্ট ${num(rows.length)}`} tone="blue" icon="👥"/>
      {owner && <Stat label="মোট মাসিক বেতন" value={taka(sum(active, (r: any) => Number(r.monthly_salary)))} sub="চালু স্টাফদের" tone="red" icon="💰"/>}
      <Stat label="কমিশন রেট বসানো" value={num(active.filter((r: any) => Number(r.commission_rate) > 0).length)} sub={`${num(active.length)} জনের মধ্যে`} tone="green" icon="🎖️"/></div>
    <Panel title="সব স্টাফ" bodyClass="!px-0 !py-0"><div className="table-wrap scroll-hint !rounded-t-none !border-0"><table className="sheet"><thead><tr><th>নাম</th><th>পদ</th><th>মোবাইল</th>{owner && <th>মাসিক বেতন</th>}<th>কমিশন</th><th>যোগদান</th><th>স্ট্যাটাস</th><th>অ্যাকশন</th></tr></thead>
      <tbody>{rows.map((r: any) => <tr key={r.id} className={r.active ? '' : 'opacity-70'}><td className="font-semibold">{r.name}<span className="block text-[13px] font-normal text-slate-600">{r.email}</span></td><td>{r.job_title || '—'}<span className="block text-[13px] text-slate-600">{ROLES[r.role]}</span></td><td>{r.phone || '—'}</td>{owner && <td>{taka(r.monthly_salary)}</td>}<td>{rateText(r.commission_type, r.commission_rate)}</td><td>{r.joined_on ? bnDate(r.joined_on) : '—'}</td>
        <td><Chip className={r.active ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-rose-200'}>{r.active ? 'চালু' : 'বন্ধ'}</Chip></td>
        <td><div className="actions">{(r.role !== 'owner' || owner) && <PopupButton key={`${r.id}${q.ok ?? ''}`} label="✏️ Edit" className="btn secondary" title={`✏️ ${r.name}`} subtitle="কমিশনের নতুন রেট এরপর ডেলিভার্ড হওয়া অর্ডারে লাগবে"><StayForm action={save}><input type="hidden" name="user_id" value={r.id}/><div className="grid gap-3 sm:grid-cols-2">{details(r)}</div><button className={`${btnPrimary} mt-4 min-h-12 w-full`}>💾 পরিবর্তন সেভ করুন</button></StayForm></PopupButton>}
          {r.id !== user.id && (r.role !== 'owner' || owner) && <form action={toggle}><input type="hidden" name="id" value={r.id}/><button className="btn secondary">{r.active ? 'বন্ধ করুন' : 'চালু করুন'}</button></form>}
          {r.id !== user.id && (r.role !== 'owner' || owner) && <form action={remove}><input type="hidden" name="id" value={r.id}/><ConfirmButton message={`${r.name}-কে মুছবেন? আর লগইন করতে পারবেন না। নামে কোনো অর্ডার বা হিসাব থাকলে সেগুলো থাকবে, পরে ফিরিয়েও আনা যাবে। কোনো হিসাব না থাকলে একেবারে মুছে যাবে।`} className="btn danger">মুছুন</ConfirmButton></form>}</div></td></tr>)}</tbody></table></div></Panel>
    {removed.length > 0 && <Panel title="🗑️ মুছে ফেলা স্টাফ" subtitle="পুরোনো অর্ডার ও হিসাবে এদের নাম আছে। ফিরিয়ে আনলে আগের সব হিসাবসহ আবার তালিকায় আসবে।"><ul className="divide-y divide-slate-100">{removed.map((r: any) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0"><b className="text-slate-800">{r.name}</b><span className="block break-all text-[13px] text-slate-600">{r.email} • {ROLES[r.role]}</span></div>
      {(r.role !== 'owner' || owner) && <form action={restore}><input type="hidden" name="id" value={r.id}/><button className="btn secondary">↩️ ফিরিয়ে আনুন</button></form>}</li>)}</ul></Panel>}
  </div></AppShell>;
}
