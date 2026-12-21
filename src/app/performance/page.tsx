import Link from 'next/link';
import AppShell from '@/components/AppShell';
import StaffPerformanceTable from '@/components/StaffPerformanceTable';
import {requireUser} from '@/lib/auth';
import {currentMonth,monthBounds,numberBn,shortDate,taka} from '@/lib/domain';
import {conversion,rateText} from '@/lib/order-meta';
import {canManageRates,dailyPerformance,saveCommissionRate,staffPerformance} from '@/lib/performance';
import {redirect} from 'next/navigation';

export default async function Performance({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const user=await requireUser();const q=await searchParams;
  const month=/^\d{4}-\d{2}$/.test(q.month||'')?q.month!:currentMonth();
  const {start,end}=monthBounds(month);
  // Staff only ever see their own sheet.
  const selected=user.role==='staff'?user.id:(q.staff||'');
  const rows=await staffPerformance(start,end,user.role==='staff'?user.id:undefined);
  const person=selected?rows.find(r=>r.id===selected)??(await staffPerformance(start,end,selected))[0]:undefined;
  const daily=person?await dailyPerformance(person.id,start,end):[];
  const editable=canManageRates(user);

  async function saveRate(fd:FormData){
    'use server';
    const u=await requireUser();
    try{await saveCommissionRate(u,fd)}catch(e){redirect(`/performance?month=${month}&error=`+encodeURIComponent(e instanceof Error?e.message:'সংরক্ষণ ব্যর্থ'))}
    redirect(`/performance?month=${month}&rate=1`);
  }

  const dt=daily.reduce((a,r)=>({calls:a.calls+Number(r.calls||0),confirmed:a.confirmed+Number(r.confirmed),delivered:a.delivered+Number(r.delivered),commission:a.commission+Number(r.commission)}),{calls:0,confirmed:0,delivered:0,commission:0});
  return <AppShell user={user}><div className="section-title"><h1>স্টাফ পারফরম্যান্স ও কমিশন</h1><Link className="btn secondary" href="/calls">কল লগ</Link></div>
    {q.error&&<div className="notice error">{q.error}</div>}{q.rate&&<div className="notice">কমিশন রেট আপডেট হয়েছে। নতুন রেট এখন থেকে ডেলিভারড হওয়া অর্ডারে কার্যকর হবে।</div>}
    <form className="filters"><input type="month" name="month" defaultValue={month}/>{user.role!=='staff'&&<select name="staff" defaultValue={selected}><option value="">সব স্টাফ (মাসিক চার্ট)</option>{rows.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>}<button className="btn">দেখুন</button></form>

    {user.role!=='staff'&&<><h2>স্টাফ পারফরম্যান্স চার্ট (মাসিক)</h2>
      <StaffPerformanceTable rows={rows} month={month} rateAction={editable?saveRate:undefined}/>
      <p className="muted">কমিশন শুধু Delivered অর্ডারে যোগ হয়। Confirmed, Returned বা Cancelled অর্ডারে কোনো কমিশন নেই। Delivered অর্ডার পরে Returned করলে কমিশন নিজে থেকেই বাদ যায়। স্টাফের নামে ক্লিক করলে দৈনিক হিসাব দেখা যাবে।</p>
      <div className="spacer"/></>}

    {person&&<><div className="section-title"><h2>স্টাফ: {person.name}</h2><span className="muted">কমিশন রেট: {rateText(person.commission_type,person.commission_rate)}</span></div>
      <div className="grid cards"><div className="card"><h3>মোট রিসিভড কল</h3><div className="metric">{numberBn(Number(person.calls))}</div></div><div className="card"><h3>কনফার্মড অর্ডার</h3><div className="metric">{numberBn(Number(person.confirmed))}</div></div><div className="card"><h3>ডেলিভারড অর্ডার</h3><div className="metric">{numberBn(Number(person.delivered))}</div></div><div className="card"><h3>মোট কমিশন</h3><div className="metric">{taka(person.commission)}</div></div></div>
      <div className="spacer"/>
      <div className="table-wrap"><table><thead><tr><th>তারিখ</th><th>মোট রিসিভড কল</th><th>কনফার্মড অর্ডার</th><th>ডেলিভারড অর্ডার</th><th>অর্ডার কনভার্সন</th><th>কমিশন</th></tr></thead>
        <tbody>{daily.map(r=><tr key={r.date}><td>{shortDate(r.date)}</td><td>{r.calls==null?<span className="muted">এন্ট্রি নেই</span>:numberBn(Number(r.calls))}</td><td>{numberBn(Number(r.confirmed))}</td><td>{numberBn(Number(r.delivered))}</td><td>{conversion(Number(r.confirmed),Number(r.calls||0))}</td><td>{taka(r.commission)}</td></tr>)}
        {!daily.length&&<tr><td colSpan={6}>এই মাসে কোনো কল বা অর্ডার নেই।</td></tr>}</tbody>
        {daily.length>0&&<tfoot><tr><td>মোট</td><td>{numberBn(dt.calls)}</td><td>{numberBn(dt.confirmed)}</td><td>{numberBn(dt.delivered)}</td><td>{conversion(dt.confirmed,dt.calls)}</td><td>{taka(dt.commission)}</td></tr></tfoot>}
      </table></div></>}
  </AppShell>;
}
