import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {currentMonth,monthBounds,monthDays,monthLabel,numberBn,shortDate,taka} from '@/lib/domain';
import {conversion,rateText} from '@/lib/order-meta';
import {dailyPerformance} from '@/lib/performance';

/** Section for image 2: one staff member's daily sheet ("Staff: Saikat"). */
export default async function StaffSheet({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const user=await requireUser();const q=await searchParams;
  const month=/^\d{4}-\d{2}$/.test(q.month||'')?q.month!:currentMonth();
  const {start,end}=monthBounds(month);
  const people=(user.role==='staff'
    ?await sql`SELECT id,name,commission_type,commission_rate FROM users WHERE id=${user.id}`
    :await sql`SELECT id,name,commission_type,commission_rate FROM users WHERE active=true OR id IN (SELECT staff_id FROM transactions WHERE staff_id IS NOT NULL) ORDER BY (role='owner'),name`) as any[];
  // Staff only ever see their own sheet; others pick one, defaulting to the first.
  const person=user.role==='staff'?people[0]:people.find(p=>p.id===q.staff)??people[0];
  const byDate=new Map((person?await dailyPerformance(person.id,start,end):[]).map(r=>[r.date,r]));
  const days=monthDays(month).map(date=>{const r=byDate.get(date);return {date,calls:r?.calls??null,confirmed:Number(r?.confirmed||0),delivered:Number(r?.delivered||0),commission:Number(r?.commission||0)}});
  const t=days.reduce((a,r)=>({calls:a.calls+Number(r.calls||0),confirmed:a.confirmed+r.confirmed,delivered:a.delivered+r.delivered,commission:a.commission+r.commission}),{calls:0,confirmed:0,delivered:0,commission:0});

  return <AppShell user={user}><div className="section-title"><h1>Staff: {person?.name??'—'}</h1><Link className="btn secondary" href={`/performance?month=${month}`}>Monthly Chart</Link></div>
    <form className="filters">
      {user.role!=='staff'&&<select name="staff" defaultValue={person?.id}>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      <input type="month" name="month" defaultValue={month}/><button className="btn">দেখুন</button>
    </form>
    {person&&<p className="muted">{monthLabel(month)} · কমিশন রেট: {rateText(person.commission_type,person.commission_rate)}</p>}
    <div className="table-wrap"><table className="sheet"><thead><tr><th>Date</th><th>Total Received Calls</th><th>Confirmed Order</th><th>Delivered Order</th><th>Order Conversion</th><th>Commission</th></tr></thead>
      <tbody>{days.map(r=><tr key={r.date} className={r.calls==null&&!r.confirmed?'empty':''}><td>{shortDate(r.date)}</td><td>{r.calls==null?'—':numberBn(Number(r.calls))}</td><td>{numberBn(r.confirmed)}</td><td>{numberBn(r.delivered)}</td><td>{conversion(r.confirmed,Number(r.calls||0))}</td><td>{taka(r.commission)}</td></tr>)}</tbody>
      <tfoot><tr><td>Total</td><td>{numberBn(t.calls)}</td><td>{numberBn(t.confirmed)}</td><td>{numberBn(t.delivered)}</td><td>{conversion(t.confirmed,t.calls)}</td><td>{taka(t.commission)}</td></tr></tfoot>
    </table></div>
  </AppShell>;
}
