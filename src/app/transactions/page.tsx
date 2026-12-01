import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {can,taka,shortDate} from '@/lib/domain';
import {audit} from '@/lib/audit';
import {revalidatePath} from 'next/cache';
import {setOrderStatus} from '@/lib/order-status';
import {redirect} from 'next/navigation';

export default async function Transactions({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const user=await requireUser();const q=await searchParams;const search=(q.search||'').trim(),from=q.from||'',to=q.to||'',product=(q.product||'').trim(),staff=q.staff||'';
  const rows=await sql`SELECT t.*,u.name creator,COALESCE(s.name,'Unassigned') shop FROM transactions t JOIN users u ON u.id=t.created_by LEFT JOIN shops s ON s.id=t.shop_id WHERE t.deleted_at IS NULL ${user.role==='staff'?sql`AND t.created_by=${user.id}`:sql``} ${search?sql`AND (t.customer ILIKE ${'%'+search+'%'} OR t.phone ILIKE ${'%'+search+'%'})`:sql``} ${from?sql`AND t.date>=${from}`:sql``} ${to?sql`AND t.date<=${to}`:sql``} ${product?sql`AND t.product ILIKE ${'%'+product+'%'}`:sql``} ${staff&&user.role!=='staff'?sql`AND t.created_by=${staff}`:sql``} ORDER BY t.date DESC,t.created_at DESC LIMIT 500`;
  const staffRows=user.role==='staff'?[]:await sql`SELECT id,name FROM users WHERE active=true ORDER BY name`;
  async function remove(fd:FormData){'use server';const u=await requireUser();if(u.role==='staff'||(u.role==='admin'&&!can(u,'delete_transactions')))redirect('/transactions?error=unauthorized');const id=String(fd.get('id'));const old=(await sql`SELECT * FROM transactions WHERE id=${id} AND deleted_at IS NULL`)[0];if(old){await sql`UPDATE transactions SET deleted_at=now(),updated_by=${u.id},updated_at=now() WHERE id=${id}`;await audit(u.id,'delete','transaction',id,old,undefined)}redirect('/transactions?deleted=1')}
  async function changeStatus(formData: FormData) {
    'use server';
    const actor = await requireUser();
    await setOrderStatus(actor, String(formData.get('id') ?? ''), formData.get('status'));
    revalidatePath('/transactions');
  }
  return <AppShell user={user}><div className="section-title"><h1>ব্যবসার রেকর্ড</h1><Link className="btn" href="/transactions/new">+ নতুন এন্ট্রি</Link></div><form className="filters"><input name="search" defaultValue={search} placeholder="নাম / মোবাইল"/><input name="from" defaultValue={from} type="date"/><input name="to" defaultValue={to} type="date"/><input name="product" defaultValue={product} placeholder="পণ্য"/>{user.role!=='staff'&&<select name="staff" defaultValue={staff}><option value="">সব স্টাফ</option>{staffRows.map((s:any)=><option value={s.id} key={s.id}>{s.name}</option>)}</select>}<button className="btn secondary">ফিল্টার</button></form><div className="table-wrap"><table><thead><tr><th>তারিখ</th><th>দোকান</th><th>নাম</th><th>পণ্য</th><th>ক্রয়মূল্য</th><th>বিক্রয়</th><th>লাভ</th><th>এন্ট্রি</th><th>অর্ডারের অবস্থা</th><th>অ্যাকশন</th></tr></thead><tbody>{rows.map((r:any)=><tr key={r.id}><td>{shortDate(r.date)}</td><td>{r.shop}</td><td>{r.customer}</td><td>{r.product}</td><td>{taka(r.purchase)}</td><td>{taka(r.sale)}</td><td>{taka(r.profit)}</td><td>{r.creator}</td><td>
      <div>{r.order_status === 'delivered' ? 'ডেলিভারি হয়েছে' : r.order_status === 'cancelled' ? 'বাতিল' : 'অবস্থা নির্ধারিত নয়'}</div>
      {can(user, 'edit_transactions') && <form className="actions" action={changeStatus}>
        <input type="hidden" name="id" value={r.id}/>
        <button className="btn secondary" name="status" value="delivered" disabled={r.order_status === 'delivered'}>ডেলিভারি</button>
        <button className="btn danger" name="status" value="cancelled" disabled={r.order_status === 'cancelled'}>বাতিল</button>
      </form>}
    </td><td><div className="actions">{(user.role==='owner'||(user.role==='admin'&&can(user,'edit_transactions')))&&<Link className="btn secondary" href={`/transactions/${r.id}/edit`}>Edit</Link>}{(user.role==='owner'||(user.role==='admin'&&can(user,'delete_transactions')))&&<form action={remove}><input type="hidden" name="id" value={r.id}/><button className="btn danger">Delete</button></form>}</div></td></tr>)}{!rows.length&&<tr><td colSpan={10}>কোনো রেকর্ড পাওয়া যায়নি।</td></tr>}</tbody></table></div></AppShell>;
}
