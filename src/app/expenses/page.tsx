import AppShell from '@/components/AppShell';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {money,taka,today} from '@/lib/domain';
import {audit} from '@/lib/audit';
import {redirect} from 'next/navigation';

export default async function Expenses(){
  const user=await requireUser(['owner','admin']);
  const rows=await sql`SELECT e.*,u.name creator,COALESCE(s.name,'Unassigned') shop FROM expenses e JOIN users u ON u.id=e.created_by LEFT JOIN shops s ON s.id=e.shop_id ORDER BY e.date DESC,e.created_at DESC LIMIT 300`;
  const shops=await sql`SELECT id,name FROM shops WHERE active=true ORDER BY name`;
  async function add(fd:FormData){
    'use server'; const u=await requireUser(['owner','admin']);
    const date=String(fd.get('date')||''),title=String(fd.get('title')||'').trim(),kind=String(fd.get('kind')||'business'),shop=String(fd.get('shop_id')||'');
    if(!title||!shop)redirect('/expenses?error=required');
    const amount=money(fd.get('amount'));const r=await sql`INSERT INTO expenses(date,title,amount,kind,shop_id,created_by) VALUES(${date},${title},${amount},${kind},${shop},${u.id}) RETURNING *`;
    await audit(u.id,'create','expense',String(r[0].id),undefined,r[0]);redirect('/expenses?created=1');
  }
  return <AppShell user={user}><div className="section-title"><h1>অন্যান্য ব্যবসায়িক খরচ</h1></div>
    <div className="card"><form action={add}><div className="form-grid"><div className="field"><label>তারিখ</label><input name="date" type="date" defaultValue={today()} required/></div><div className="field"><label>দোকান *</label><select name="shop_id" required><option value="">দোকান নির্বাচন করুন</option>{shops.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div><div className="field"><label>খরচের নাম</label><input name="title" required/></div><div className="field"><label>পরিমাণ</label><input name="amount" required/></div><div className="field"><label>ধরণ</label><select name="kind"><option value="business">Business Expense</option>{user.role==='owner'&&<option value="unaccounted">Unaccounted Expense</option>}</select></div></div><div className="spacer"/><button className="btn success">যোগ করুন</button></form></div>
    <div className="spacer"/><div className="table-wrap"><table><thead><tr><th>তারিখ</th><th>দোকান</th><th>খরচ</th><th>ধরণ</th><th>পরিমাণ</th><th>এন্ট্রি</th></tr></thead><tbody>{rows.map((r:any)=><tr key={r.id}><td>{String(r.date)}</td><td>{r.shop}</td><td>{r.title}</td><td>{r.kind}</td><td>{taka(r.amount)}</td><td>{r.creator}</td></tr>)}</tbody></table></div>
  </AppShell>;
}
