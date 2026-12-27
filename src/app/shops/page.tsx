import AppShell from '@/components/AppShell';
import {requireUser} from '@/lib/auth';
import {can} from '@/lib/domain';
import {sql} from '@/lib/db';
import {audit} from '@/lib/audit';
import {ConfirmButton} from '@/components/controls';
import {Notice} from '@/components/ui';
import {finish} from '@/lib/pages';
import {deleteShop} from '@/lib/shops';
import {redirect} from 'next/navigation';

export default async function Shops({searchParams}:{searchParams?:Promise<Record<string,string|undefined>>}){
  const user=await requireUser(['owner','admin']);
  if(user.role==='admin'&&!can(user,'manage_staff'))redirect('/dashboard');
  const q=searchParams?await searchParams:{};
  const shops=await sql`SELECT s.id,s.name,s.address,s.phone,s.active,(SELECT json_agg(c.name ORDER BY c.name) FROM shop_subcategories c WHERE c.shop_id=s.id) subs,COALESCE(json_agg(json_build_object('id',u.id,'name',u.name,'slot',ss.slot) ORDER BY ss.slot) FILTER (WHERE u.id IS NOT NULL),'[]') staff FROM shops s LEFT JOIN shop_staff ss ON ss.shop_id=s.id LEFT JOIN users u ON u.id=ss.user_id AND u.removed_at IS NULL GROUP BY s.id ORDER BY s.active DESC,s.name`;
  const staff=await sql`SELECT id,name FROM users WHERE active=true AND role IN ('admin','staff') ORDER BY name`;
  async function save(fd:FormData){
    'use server';
    const u=await requireUser(['owner','admin']);
    if(u.role==='admin'&&!can(u,'manage_staff'))redirect('/dashboard');
    const id=String(fd.get('id')||'').trim(),name=String(fd.get('name')||'').trim(),address=String(fd.get('address')||'').trim(),phone=String(fd.get('phone')||'').trim();
    const first=String(fd.get('staff_1')||'').trim(),second=String(fd.get('staff_2')||'').trim();
    if(!name||first&&second&&first===second)redirect('/shops?error=invalid');
    const result=id?await sql`UPDATE shops SET name=${name},address=${address},phone=${phone},updated_at=now() WHERE id=${id} RETURNING *`:await sql`INSERT INTO shops(name,address,phone) VALUES(${name},${address},${phone}) RETURNING *`;
    const shopId=String(result[0].id);
    await sql`DELETE FROM shop_staff WHERE shop_id=${shopId}`;
    if(first)await sql`INSERT INTO shop_staff(shop_id,user_id,slot) VALUES(${shopId},${first},1)`;
    if(second)await sql`INSERT INTO shop_staff(shop_id,user_id,slot) VALUES(${shopId},${second},2)`;
    await audit(u.id,id?'update':'create','shop',shopId,undefined,result[0]);
    redirect('/shops?saved=1');
  }
  async function toggle(fd:FormData){
    'use server';
    const u=await requireUser(['owner','admin']);
    if(u.role==='admin'&&!can(u,'manage_staff'))redirect('/dashboard');
    const id=String(fd.get('id'));
    await sql`UPDATE shops SET active=NOT active,updated_at=now() WHERE id=${id}`;
    redirect('/shops');
  }
  async function remove(fd:FormData){
    'use server';
    const u=await requireUser(['owner','admin']);
    if(u.role==='admin'&&!can(u,'manage_staff'))redirect('/dashboard');
    await finish('/shops',()=>deleteShop(u,String(fd.get('id')??'')));
  }
  const selected=(q.edit?shops.find((s:any)=>s.id===q.edit):undefined) as any;
  return <AppShell user={user}><div className="section-title"><h1>দোকান ব্যবস্থাপনা</h1></div>
    <Notice ok={q.ok??(q.saved?'দোকান সেভ হয়েছে':undefined)} error={q.error==='invalid'?'নাম দিন, আর দুই স্টাফ আলাদা হতে হবে':q.error}/>
    <div className="card"><h2>{selected?'দোকান সম্পাদনা':'দোকান যোগ/সম্পাদনা'}</h2><form action={save}><input type="hidden" name="id" value={selected?.id||''}/><div className="form-grid">
      <div className="field"><label>নাম *</label><input name="name" defaultValue={selected?.name||''} required/></div><div className="field"><label>ঠিকানা</label><input name="address" defaultValue={selected?.address||''}/></div><div className="field"><label>ফোন</label><input name="phone" defaultValue={selected?.phone||''}/></div>
      <div className="field"><label>স্টাফ ১</label><select name="staff_1" defaultValue={selected?.staff?.find((s:any)=>s.slot===1)?.id||''}><option value="">নির্বাচন করুন</option>{staff.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div className="field"><label>স্টাফ ২</label><select name="staff_2" defaultValue={selected?.staff?.find((s:any)=>s.slot===2)?.id||''}><option value="">নির্বাচন করুন</option>{staff.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    </div><div className="spacer"/><button className="btn success">সংরক্ষণ</button></form></div>
    <div className="spacer"/><div className="table-wrap"><table><thead><tr><th>দোকান</th><th>অ্যাকশন</th><th>সাব-দোকান</th><th>ঠিকানা</th><th>স্টাফ</th><th>স্ট্যাটাস</th></tr></thead><tbody>{shops.map((s:any)=><tr key={s.id}><td>{s.name}</td><td><div className="actions"><a className="btn secondary" href={`/shops?edit=${s.id}`}>সম্পাদনা</a><form action={toggle}><input type="hidden" name="id" value={s.id}/><button className="btn secondary">{s.active?'বন্ধ করুন':'চালু করুন'}</button></form><form action={remove}><input type="hidden" name="id" value={s.id}/><ConfirmButton message={`"${s.name}" দোকানটি একেবারে মুছবেন?${s.subs?.length?` এর সাব-দোকানও মুছে যাবে: ${s.subs.join(', ')}`:''}`} className="btn danger">মুছুন</ConfirmButton></form></div></td><td className="min-w-[200px] whitespace-normal">{s.subs?.join(', ')||'—'} <a className="font-semibold underline" href="/pathao">যোগ / বদল</a></td><td>{s.address||'—'}</td><td>{(s.staff||[]).map((x:any)=>x.name).join(', ')||'—'}</td><td>{s.active?'Active':'Inactive'}</td></tr>)}</tbody></table></div>
  </AppShell>;
}
