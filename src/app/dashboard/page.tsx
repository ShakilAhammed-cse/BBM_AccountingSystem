import AppShell from '@/components/AppShell';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {taka,numberBn,today,shortDate,currentMonth,monthBounds} from '@/lib/domain';
import Link from 'next/link';
import StaffPerformanceTable from '@/components/StaffPerformanceTable';
import {staffPerformance} from '@/lib/performance';

export default async function Dashboard(){
  const user=await requireUser(); const mine=user.role==='staff';
  const summary=await sql`SELECT COALESCE(sum(sale),0)::bigint sale,COALESCE(sum(purchase),0)::bigint purchase,COALESCE(sum(extra),0)::bigint extra,COALESCE(sum(profit),0)::bigint profit,count(*)::int count FROM transactions WHERE deleted_at IS NULL ${mine?sql`AND created_by=${user.id}`:sql``}`;
  const daily=await sql`SELECT COALESCE(sum(sale),0)::bigint sale,COALESCE(sum(profit),0)::bigint profit,count(*)::int count FROM transactions WHERE deleted_at IS NULL AND date=${today()} ${mine?sql`AND created_by=${user.id}`:sql``}`;
  const recent=await sql`SELECT t.id,t.date::text date,t.order_no,t.customer,t.product,t.sale,t.profit,COALESCE(s.name,'Unassigned') shop FROM transactions t LEFT JOIN shops s ON s.id=t.shop_id WHERE t.deleted_at IS NULL ${mine?sql`AND t.created_by=${user.id}`:sql``} ORDER BY t.created_at DESC LIMIT 8`;
  const s=summary[0],d=daily[0];
  const month=currentMonth();const {start,end}=monthBounds(month);
  const perf=await staffPerformance(start,end,mine?user.id:undefined);
  return <AppShell user={user}><div className="section-title"><h1>ড্যাশবোর্ড</h1><span className="muted">আজ: {shortDate(today())}</span></div>
    <div className="grid cards"><div className="card"><h3>মোট বিক্রয়</h3><div className="metric">{taka(s.sale)}</div></div><div className="card"><h3>মোট ক্রয়মূল্য</h3><div className="metric">{taka(s.purchase)}</div></div><div className="card"><h3>অতিরিক্ত খরচ</h3><div className="metric">{taka(s.extra)}</div></div><div className="card"><h3>মোট লাভ</h3><div className="metric">{taka(s.profit)}</div></div></div>
    <div className="spacer"/><div className="grid cards"><div className="card"><h3>মোট লেনদেন</h3><div className="metric">{numberBn(Number(s.count))}</div></div><div className="card"><h3>আজকের বিক্রয়</h3><div className="metric">{taka(d.sale)}</div></div><div className="card"><h3>আজকের লাভ</h3><div className="metric">{taka(d.profit)}</div></div><div className="card"><h3>আজকের এন্ট্রি</h3><div className="metric">{numberBn(Number(d.count))}</div></div></div>
    <div className="spacer"/><div className="section-title"><h2>Staff Performance Chart (এই মাস)</h2><Link className="btn secondary" href="/performance">বিস্তারিত</Link></div><StaffPerformanceTable rows={perf} month={month}/>
    <div className="spacer"/><h2>সাম্প্রতিক লেনদেন</h2><div className="table-wrap"><table><thead><tr><th>Order ID</th><th>তারিখ</th><th>দোকান</th><th>নাম</th><th>পণ্য</th><th>বিক্রয়</th><th>লাভ</th></tr></thead><tbody>{recent.map((r:any)=><tr key={r.id}><td>#{r.order_no}</td><td>{shortDate(r.date)}</td><td>{r.shop}</td><td>{r.customer}</td><td>{r.product}</td><td>{taka(r.sale)}</td><td>{taka(r.profit)}</td></tr>)}</tbody></table></div>
  </AppShell>;
}
