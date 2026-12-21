import Link from 'next/link';
import AppShell from '@/components/AppShell';
import StatusSelect from '@/components/StatusSelect';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {can,taka,shortDate,digits,presetRange,DATE_PRESETS,numberBn} from '@/lib/domain';
import {audit} from '@/lib/audit';
import {revalidatePath} from 'next/cache';
import {setOrderStatus,commissionSql} from '@/lib/order-status';
import {ORDER_STATUSES,STATUS_LABEL,effectiveStatus,isOrderStatus} from '@/lib/order-meta';
import {redirect} from 'next/navigation';

const isDate=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function Transactions({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const user=await requireUser();const q=await searchParams;
  const search=(q.search||'').trim(),product=(q.product||'').trim(),staff=q.staff||'',shop=q.shop||'',range=q.range||'';
  const status=isOrderStatus(q.status)?q.status:'';
  const orderNo=digits(q.order||'').replace(/\D/g,'');
  const preset=presetRange(range);
  const from=preset?preset.from:isDate(q.from||'')?q.from!:'',to=preset?preset.to:isDate(q.to||'')?q.to!:'';
  const mine=user.role==='staff'?sql`AND (t.created_by=${user.id} OR t.staff_id=${user.id})`:sql``;
  const rows=await sql`SELECT t.*,t.date::text date,${commissionSql()} staff_commission,u.name creator,su.name seller,COALESCE(s.name,'Unassigned') shop
    FROM transactions t JOIN users u ON u.id=t.created_by LEFT JOIN users su ON su.id=t.staff_id LEFT JOIN shops s ON s.id=t.shop_id
    WHERE t.deleted_at IS NULL ${mine}
    ${orderNo?sql`AND t.order_no=${Number(orderNo)}`:sql``}
    ${search?sql`AND (t.customer ILIKE ${'%'+search+'%'} OR t.phone ILIKE ${'%'+search+'%'})`:sql``}
    ${from?sql`AND t.date>=${from}`:sql``} ${to?sql`AND t.date<=${to}`:sql``}
    ${product?sql`AND t.product ILIKE ${'%'+product+'%'}`:sql``}
    ${staff&&user.role!=='staff'?staff==='none'?sql`AND t.staff_id IS NULL`:sql`AND t.staff_id=${staff}`:sql``}
    ${shop?sql`AND t.shop_id=${shop}`:sql``}
    ${status?sql`AND COALESCE(t.order_status,'confirmed')=${status}`:sql``}
    ORDER BY t.date DESC,t.created_at DESC LIMIT 500`;
  const staffRows=user.role==='staff'?[]:await sql`SELECT id,name FROM users WHERE active=true ORDER BY name`;
  const shops=await sql`SELECT id,name FROM shops ORDER BY active DESC,name`;
  const orderIds=await sql`SELECT order_no FROM transactions t WHERE t.deleted_at IS NULL ${mine} ORDER BY order_no DESC LIMIT 300`;
  const canStatus=can(user,'edit_transactions');
  const sum=rows.reduce((a:any,r:any)=>({purchase:a.purchase+Number(r.purchase),extra:a.extra+Number(r.extra),sale:a.sale+Number(r.sale),commission:a.commission+Number(r.staff_commission),net:a.net+Number(r.profit)-Number(r.staff_commission)}),{purchase:0,extra:0,sale:0,commission:0,net:0});
  async function remove(fd:FormData){'use server';const u=await requireUser();if(u.role==='staff'||(u.role==='admin'&&!can(u,'delete_transactions')))redirect('/transactions?error=unauthorized');const id=String(fd.get('id'));const old=(await sql`SELECT * FROM transactions WHERE id=${id} AND deleted_at IS NULL`)[0];if(old){await sql`UPDATE transactions SET deleted_at=now(),updated_by=${u.id},updated_at=now() WHERE id=${id}`;await audit(u.id,'delete','transaction',id,old,undefined)}redirect('/transactions?deleted=1')}
  async function changeStatus(formData: FormData) {
    'use server';
    const actor = await requireUser();
    await setOrderStatus(actor, String(formData.get('id') ?? ''), formData.get('status'));
    revalidatePath('/transactions');
  }
  return <AppShell user={user}><div className="section-title"><h1>Order List</h1><Link className="btn" href="/transactions/new">+ নতুন এন্ট্রি</Link></div>
    <form className="filters">
      <input name="order" defaultValue={orderNo} placeholder="Order ID" list="order-ids" inputMode="numeric"/>
      <datalist id="order-ids">{orderIds.map((o:any)=><option key={o.order_no} value={o.order_no}/>)}</datalist>
      <select name="range" defaultValue={range}><option value="">সব তারিখ / কাস্টম</option>{DATE_PRESETS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
      <input name="from" defaultValue={preset?'':from} type="date" title="শুরুর তারিখ"/>
      <input name="to" defaultValue={preset?'':to} type="date" title="শেষ তারিখ"/>
      <select name="shop" defaultValue={shop}><option value="">সব দোকান</option>{shops.map((s:any)=><option value={s.id} key={s.id}>{s.name}</option>)}</select>
      <select name="status" defaultValue={status}><option value="">সব স্ট্যাটাস</option>{ORDER_STATUSES.map(s=><option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
      {user.role!=='staff'&&<select name="staff" defaultValue={staff}><option value="">সব স্টাফ</option>{staffRows.map((s:any)=><option value={s.id} key={s.id}>{s.name}</option>)}<option value="none">স্টাফ নির্ধারিত নয়</option></select>}
      <input name="search" defaultValue={search} placeholder="নাম / মোবাইল"/>
      <input name="product" defaultValue={product} placeholder="পণ্য"/>
      <div className="actions"><button className="btn secondary">ফিল্টার</button><Link className="btn secondary" href="/transactions">রিসেট</Link></div>
    </form>
    <p className="muted">মোট {numberBn(rows.length)}টি অর্ডার{preset?` · ${from} থেকে ${to}`:''}</p>
    <div className="table-wrap"><table className="sheet"><thead><tr><th>Order ID</th><th>Date</th><th>Shop</th><th>Customer Name</th><th>Mobile</th><th>Product Details</th><th>Purchase</th><th>Extra Expenses</th><th>Selling Price</th><th>Staff Commission</th><th>Net Profit</th><th>Selling Staff</th><th>Order Status</th><th>অ্যাকশন</th></tr></thead>
    <tbody>{rows.map((r:any)=>{const st=effectiveStatus(r.order_status);return <tr key={r.id}><td>#{r.order_no}</td><td>{shortDate(r.date)}</td><td>{r.shop}</td><td>{r.customer}</td><td>{r.phone}</td><td>{r.product}</td><td>{taka(r.purchase)}</td><td>{taka(r.extra)}</td><td>{taka(r.sale)}</td><td>{taka(r.staff_commission)}</td><td>{taka(Number(r.profit)-Number(r.staff_commission))}</td><td>{r.seller||<span className="muted">নির্ধারিত নয়</span>}</td>
      <td>{canStatus?<StatusSelect id={r.id} value={st} action={changeStatus}/>:<span className={`pill status ${st}`}>{STATUS_LABEL[st]}</span>}</td>
      <td><div className="actions">{(user.role==='owner'||(user.role==='admin'&&can(user,'edit_transactions')))&&<Link className="btn secondary" href={`/transactions/${r.id}/edit`}>Edit</Link>}{(user.role==='owner'||(user.role==='admin'&&can(user,'delete_transactions')))&&<form action={remove}><input type="hidden" name="id" value={r.id}/><button className="btn danger">Delete</button></form>}</div></td></tr>})}
    {!rows.length&&<tr><td colSpan={14}>কোনো রেকর্ড পাওয়া যায়নি।</td></tr>}</tbody>
    {rows.length>0&&<tfoot><tr><td colSpan={6}>মোট</td><td>{taka(sum.purchase)}</td><td>{taka(sum.extra)}</td><td>{taka(sum.sale)}</td><td>{taka(sum.commission)}</td><td>{taka(sum.net)}</td><td colSpan={3}></td></tr></tfoot>}
    </table></div></AppShell>;
}
