import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {currentMonth,monthLabel} from '@/lib/domain';
import {rateText} from '@/lib/order-meta';
import {seesDollar} from '@/lib/prefs';
import StaffSheetTable from '@/components/StaffSheetTable';

/** Section for image 2: one staff member's daily sheet ("Staff: Saikat"). */
export default async function StaffSheet({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const user=await requireUser();const q=await searchParams;
  const month=/^\d{4}-\d{2}$/.test(q.month||'')?q.month!:currentMonth();
  const people=(user.role==='staff'
    ?await sql`SELECT id,name,commission_type,commission_rate FROM users WHERE id=${user.id}`
    :await sql`SELECT id,name,commission_type,commission_rate FROM users WHERE active=true OR id IN (SELECT staff_id FROM transactions WHERE staff_id IS NOT NULL) ORDER BY (role='owner'),name`) as any[];
  // Staff only ever see their own sheet; others pick one, defaulting to the first.
  const person=user.role==='staff'?people[0]:people.find(p=>p.id===q.staff)??people[0];
  return <AppShell user={user}><div className="section-title"><h1>Staff: {person?.name??'—'}</h1><Link className="btn secondary" href={`/performance?month=${month}${person?`&staff=${person.id}`:''}`}>Staff Performance Chart</Link></div>
    <form className="filters">
      {user.role!=='staff'&&<select name="staff" defaultValue={person?.id}>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      <input type="month" name="month" defaultValue={month}/><button className="btn">দেখুন</button>
    </form>
    {person&&<p className="muted">{monthLabel(month)} · কমিশন রেট: {rateText(person.commission_type,person.commission_rate)}</p>}
    {person&&<StaffSheetTable staffId={person.id} month={month} cost={await seesDollar(user)}/>}
  </AppShell>;
}
