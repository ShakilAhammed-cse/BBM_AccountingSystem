import AppShell from '@/components/AppShell';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {taka} from '@/lib/domain';
import {commissionTotal} from '@/lib/performance';
import {commissionSql} from '@/lib/order-status';

const currentMonth=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date()).slice(0,7);
function nextMonth(month:string){const d=new Date(`${month}-01T00:00:00Z`);d.setUTCMonth(d.getUTCMonth()+1);return d.toISOString().slice(0,10)}

export default async function Reports({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const user=await requireUser(['owner','admin']);const q=await searchParams;const month=/^\d{4}-\d{2}$/.test(q.month||'')?q.month!:currentMonth();const start=`${month}-01`,end=nextMonth(month),shopId=q.shop||'';
  const shops=await sql`SELECT id,name FROM shops WHERE active=true OR id=${shopId||null} ORDER BY name`;
  const filter=shopId?sql`AND t.shop_id=${shopId}`:sql``;
  const totals=(await sql`SELECT count(*)::int orders,COALESCE(sum(sale),0)::bigint sales,COALESCE(sum(purchase+extra),0)::bigint direct_cost,COALESCE(sum(profit),0)::bigint gross_profit FROM transactions t WHERE t.deleted_at IS NULL AND t.date>=${start} AND t.date<${end} ${filter}`)[0];
  const expense=(await sql`SELECT COALESCE(sum(amount),0)::bigint expenses FROM expenses e WHERE e.date>=${start} AND e.date<${end} ${shopId?sql`AND e.shop_id=${shopId}`:sql``}`)[0];
  const salary=(await sql`SELECT COALESCE(sum(s.amount),0)::bigint salaries FROM salaries s WHERE s.month=${start} ${shopId?sql`AND s.user_id IN (SELECT user_id FROM shop_staff WHERE shop_id=${shopId})`:sql``}`)[0];
  const commission=await commissionTotal(start,end,shopId||undefined);
  const net=Number(totals.gross_profit)-Number(expense.expenses)-Number(salary.salaries)-commission;
  const byShop=await sql`SELECT s.id,s.name,COUNT(t.id)::int orders,COALESCE(SUM(t.sale),0)::bigint sales,COALESCE(SUM(t.profit),0)::bigint profit FROM shops s LEFT JOIN transactions t ON t.shop_id=s.id AND t.deleted_at IS NULL AND t.date>=${start} AND t.date<${end} WHERE s.active=true GROUP BY s.id,s.name ORDER BY sales DESC`;
  return <AppShell user={user}><div className="section-title"><h1>রিপোর্ট</h1></div>
    <form className="filters"><input name="month" type="month" defaultValue={month}/><select name="shop" defaultValue={shopId}><option value="">সব দোকান</option>{shops.map((s:any)=><option value={s.id} key={s.id}>{s.name}</option>)}</select><button className="btn">দেখুন</button></form>
    <div className="grid cards"><div className="card"><h3>মোট অর্ডার</h3><div className="metric">{totals.orders}</div></div><div className="card"><h3>মোট বিক্রয়</h3><div className="metric">{taka(totals.sales)}</div></div><div className="card"><h3>মোট খরচ</h3><div className="metric">{taka(Number(totals.direct_cost)+Number(expense.expenses)+commission)}</div></div><div className="card"><h3>নেট লাভ</h3><div className="metric">{taka(net)}</div></div></div>
    <div className="spacer"/><p className="muted">নির্বাচিত মাস: {month} · বেতন: {taka(salary.salaries)} · স্টাফ কমিশন: {taka(commission)}</p><h2>দোকানভিত্তিক রিপোর্ট</h2><div className="table-wrap"><table><thead><tr><th>দোকান</th><th>অর্ডার</th><th>বিক্রয়</th><th>লেনদেনের লাভ</th></tr></thead><tbody>{byShop.map((r:any)=><tr key={r.id}><td>{r.name}</td><td>{r.orders}</td><td>{taka(r.sales)}</td><td>{taka(r.profit)}</td></tr>)}</tbody></table></div>
    <div className="spacer"/><h2>স্টাফভিত্তিক রিপোর্ট</h2><StaffReport start={start} end={end}/>
  </AppShell>;
}

async function StaffReport({start,end}:{start:string;end:string}){
  const rows=await sql`SELECT COALESCE(su.name,'স্টাফ নির্ধারিত নয়') name,count(*)::int orders,count(*) FILTER (WHERE t.order_status='delivered')::int delivered,COALESCE(sum(t.sale),0)::bigint sales,COALESCE(sum(t.profit),0)::bigint profit,COALESCE(sum(${commissionSql()}),0)::bigint commission FROM transactions t LEFT JOIN users su ON su.id=t.staff_id WHERE t.deleted_at IS NULL AND t.date>=${start} AND t.date<${end} GROUP BY su.name ORDER BY sales DESC`;
  return <div className="table-wrap"><table><thead><tr><th>বিক্রয়কারী স্টাফ</th><th>অর্ডার</th><th>ডেলিভারড</th><th>বিক্রয়</th><th>লাভ</th><th>কমিশন</th></tr></thead><tbody>{rows.map((r:any)=><tr key={r.name}><td>{r.name}</td><td>{r.orders}</td><td>{r.delivered}</td><td>{taka(r.sales)}</td><td>{taka(r.profit)}</td><td>{taka(r.commission)}</td></tr>)}</tbody></table></div>;
}
