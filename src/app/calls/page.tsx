import {errorText,idParam} from '@/lib/pages';
import AppShell from '@/components/AppShell';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {audit} from '@/lib/audit';
import {addDays,monthDays,digits,dollars,usd,numberBn,shortDate,today,validDate,currentMonth,monthBounds,monthLabel} from '@/lib/domain';
import {statusSql} from '@/lib/order-status';
import {conversion} from '@/lib/order-meta';
import {redirect} from 'next/navigation';

export default async function CallLog({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const user=await requireUser();const q=await searchParams;
  // The calendar sends a full date: "এই দিন দেখুন" shows that day, "পুরো মাস দেখুন" its month. Links use month (and day).
  let chosen='';try{chosen=q.date?validDate(q.date):''}catch{}
  const month=chosen?chosen.slice(0,7):/^\d{4}-\d{2}$/.test(q.month||'')?q.month!:currentMonth();
  const whole=monthBounds(month);
  // A day the month does not have (31 in February) shows the whole month.
  const picked=chosen?(q.view==='month'?'':chosen):/^\d{1,2}$/.test(q.day||'')?`${month}-${q.day!.padStart(2,'0')}`:'';
  const day=monthDays(month).includes(picked)?picked:'';
  const start=day||whole.start,end=day?addDays(day,1):whole.end;
  const boxDate=chosen||day||(month===currentMonth()?today():whole.start);
  const isStaff=user.role==='staff';
  const staffFilter=isStaff?user.id:(q.staff||'');
  const people=isStaff?[{id:user.id,name:user.name}]:await sql`SELECT id,name FROM users WHERE active=true ORDER BY (role='owner'),name`;

  // One row per date and staff that has a call entry or an order.
  const rows=await sql`
    WITH o AS (
      SELECT t.date,t.staff_id user_id,count(*) FILTER (WHERE ${statusSql()}<>'pending')::int confirmed FROM transactions t
      WHERE t.deleted_at IS NULL AND t.staff_id IS NOT NULL AND t.date>=${start} AND t.date<${end}
      ${staffFilter?sql`AND t.staff_id=${staffFilter}`:sql``} GROUP BY t.date,t.staff_id
    ), c AS (
      SELECT date,user_id,calls,dollar_cost,confirmed_orders FROM call_logs WHERE date>=${start} AND date<${end}
      ${staffFilter?sql`AND user_id=${staffFilter}`:sql``}
    )
    SELECT COALESCE(c.date,o.date)::text date,COALESCE(c.user_id,o.user_id) user_id,u.name,c.calls,c.dollar_cost,COALESCE(o.confirmed,0) listed,c.confirmed_orders typed,COALESCE(c.confirmed_orders,o.confirmed,0) confirmed
    FROM c FULL OUTER JOIN o ON o.date=c.date AND o.user_id=c.user_id
    JOIN users u ON u.id=COALESCE(c.user_id,o.user_id)
    ORDER BY 1 DESC,u.name`;
  const total=rows.reduce((a:any,r:any)=>({calls:a.calls+Number(r.calls||0),dollar:a.dollar+Number(r.dollar_cost||0),confirmed:a.confirmed+Number(r.confirmed)}),{calls:0,dollar:0,confirmed:0});

  async function save(fd:FormData){
    'use server';
    const u=await requireUser();
    let date:string,userId:string,calls:number,dollar:number|null,confirmed:number|null;
    try{
      date=validDate(fd.get('date'));
      userId=u.role==='staff'?u.id:String(fd.get('user_id')||'');
      const raw=digits(fd.get('calls')).trim();
      if(!/^\d{1,6}$/.test(raw))throw Error('কল সংখ্যা সঠিকভাবে লিখুন');
      calls=Number(raw);
      // Business cost: staff neither see nor write it.
      dollar=u.role==='staff'?null:dollars(fd.get('dollar_cost'));
      const orders=u.role==='staff'?'':digits(fd.get('confirmed_orders')).trim();
      if(!/^\d{0,6}$/.test(orders))throw Error('কনফার্মড অর্ডারের সংখ্যা সঠিকভাবে লিখুন');
      confirmed=orders?Number(orders):null;
      if(!userId)throw Error('স্টাফ নির্বাচন করুন');
      if(!(await sql`SELECT 1 FROM users WHERE id=${userId}`).length)throw Error('স্টাফ পাওয়া যায়নি');
    }catch(e){redirect('/calls?error='+encodeURIComponent(errorText(e)))}
    const old=(await sql`SELECT * FROM call_logs WHERE date=${date} AND user_id=${userId}`)[0];
    // An empty dollar or order box keeps what is already written.
    const [row]=await sql`INSERT INTO call_logs(date,user_id,calls,dollar_cost,confirmed_orders,created_by) VALUES(${date},${userId},${calls},${dollar},${confirmed},${u.id})
      ON CONFLICT(date,user_id) DO UPDATE SET calls=excluded.calls,dollar_cost=COALESCE(excluded.dollar_cost,call_logs.dollar_cost),confirmed_orders=COALESCE(excluded.confirmed_orders,call_logs.confirmed_orders),updated_at=now() RETURNING *`;
    await audit(u.id,old?'update':'create','call_log',String(row.id),old,row);
    redirect(`/calls?month=${date.slice(0,7)}&saved=1`);
  }
  /** Drops the typed order count, so the order list is counted again. */
  async function useList(fd:FormData){
    'use server';
    const u=await requireUser(['owner','admin']);
    const date=validDate(fd.get('date')),userId=idParam(String(fd.get('user_id')||''));
    const old=userId?(await sql`SELECT * FROM call_logs WHERE date=${date} AND user_id=${userId}`)[0]:undefined;
    if(old){
      const [row]=await sql`UPDATE call_logs SET confirmed_orders=NULL,updated_at=now() WHERE id=${old.id} RETURNING *`;
      await audit(u.id,'update','call_log',String(row.id),old,row);
    }
    redirect(`/calls?month=${date.slice(0,7)}&saved=1`);
  }

  return <AppShell user={user}><div className="section-title"><h1>দৈনিক কল লগ</h1></div>
    {q.error&&<div className="notice error">{q.error}</div>}{q.saved&&<div className="notice">এন্ট্রি সংরক্ষণ হয়েছে।</div>}
    <div className="card"><h2>কল এন্ট্রি</h2><form action={save}><div className="form-grid">
      <div className="field"><label>তারিখ *</label><input type="date" name="date" defaultValue={today()} required/></div>
      <div className="field"><label>স্টাফের নাম *</label><select name="user_id" required defaultValue={isStaff?user.id:''}>{!isStaff&&<option value="">স্টাফ নির্বাচন করুন</option>}{people.map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div className="field"><label>মোট রিসিভড কল *</label><input name="calls" inputMode="numeric" placeholder="যেমন: ৫০" required/></div>
      {!isStaff&&<div className="field"><label htmlFor="confirmed_orders">কনফার্মড অর্ডার</label><input id="confirmed_orders" name="confirmed_orders" inputMode="numeric" placeholder="যেমন: ৫"/></div>}
      {!isStaff&&<div className="field"><label htmlFor="dollar_cost">ডলার কস্ট ($)</label><input id="dollar_cost" name="dollar_cost" inputMode="decimal" placeholder="যেমন: 12.50"/></div>}
    </div><p className="muted">একই দিনের একই স্টাফের জন্য আবার এন্ট্রি দিলে আগের সংখ্যাটি নতুন সংখ্যা দিয়ে আপডেট হবে।{!isStaff&&' কনফার্মড অর্ডার খালি রাখলে অর্ডার লিস্ট থেকে নিজে গোনা হবে। আগে লেখা অর্ডার বা ডলার কস্ট খালি রাখলে বদলাবে না।'}</p><button className="btn success">সংরক্ষণ করুন</button></form></div>
    <div className="spacer"/>
    <form className="filters"><input key={boxDate} type="date" name="date" defaultValue={boxDate} aria-label="তারিখ (দিন, মাস, সাল)"/>{!isStaff&&<select name="staff" defaultValue={staffFilter}><option value="">সব স্টাফ</option>{people.map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}<button className={day?'btn':'btn secondary'}>এই দিন দেখুন</button><button name="view" value="month" className={day?'btn secondary':'btn'}>পুরো মাস দেখুন</button></form>
    <p className="mb-2 font-semibold">{day?`${shortDate(day)} তারিখের হিসাব`:`${monthLabel(month)} পুরো মাসের হিসাব`}</p>
    <div className="table-wrap"><table><thead><tr><th>তারিখ</th><th>স্টাফের নাম</th><th>মোট কল</th>{!isStaff&&<th>ডলার কস্ট</th>}<th>কনফার্মড অর্ডার</th><th>কনভার্সন রেট</th></tr></thead>
      <tbody>{rows.map((r:any)=><tr key={r.date+r.user_id}><td>{shortDate(r.date)}</td><td>{r.name}</td><td>{r.calls==null?<span className="muted">এন্ট্রি নেই</span>:numberBn(Number(r.calls))}</td>{!isStaff&&<td>{r.dollar_cost==null?'—':usd(r.dollar_cost)}</td>}<td>{numberBn(Number(r.confirmed))}{!isStaff&&r.typed!=null&&Number(r.typed)!==Number(r.listed)&&<form action={useList} className="text-[13px] text-slate-600"><input type="hidden" name="date" value={r.date}/><input type="hidden" name="user_id" value={r.user_id}/>লিস্টে {numberBn(Number(r.listed))} · <button className="py-1 font-semibold underline">লিস্ট থেকে নিন</button></form>}</td><td>{conversion(Number(r.confirmed),Number(r.calls||0))}</td></tr>)}
      {!rows.length&&<tr><td colSpan={isStaff?5:6}>{day?'এই দিনে':'এই মাসে'} কোনো এন্ট্রি নেই।</td></tr>}</tbody>
      {rows.length>0&&<tfoot><tr><td colSpan={2}>মোট</td><td>{numberBn(total.calls)}</td>{!isStaff&&<td>{usd(total.dollar)}</td>}<td>{numberBn(total.confirmed)}</td><td>{conversion(total.confirmed,total.calls)}</td></tr></tfoot>}
    </table></div>
  </AppShell>;
}
