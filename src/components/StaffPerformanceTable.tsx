import Link from 'next/link';
import {numberBn,taka} from '@/lib/domain';
import {conversion,rateText} from '@/lib/order-meta';
import type {StaffPerformance} from '@/lib/performance';

/** Monthly staff performance chart. Pass rateAction to make the commission rate editable. */
export default function StaffPerformanceTable({rows,month,rateAction}:{rows:StaffPerformance[];month:string;rateAction?:(fd:FormData)=>Promise<void>}){
  const t=rows.reduce((a,r)=>({calls:a.calls+Number(r.calls),confirmed:a.confirmed+Number(r.confirmed),delivered:a.delivered+Number(r.delivered),returned:a.returned+Number(r.returned),commission:a.commission+Number(r.commission)}),{calls:0,confirmed:0,delivered:0,returned:0,commission:0});
  return <div className="table-wrap"><table><thead><tr><th>মাস</th><th>স্টাফের নাম</th><th>রিসিভড কল</th><th>কনফার্মড অর্ডার</th><th>ডেলিভারড অর্ডার</th><th>রিটার্ন/ক্যানসেল</th><th>কল → অর্ডার কনভার্সন</th><th>কমিশন রেট</th><th>মোট কমিশন</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id}><td>{month}</td><td><Link className="link" href={`/performance?month=${month}&staff=${r.id}`}>{r.name}</Link></td><td>{numberBn(Number(r.calls))}</td><td>{numberBn(Number(r.confirmed))}</td><td>{numberBn(Number(r.delivered))}</td><td>{numberBn(Number(r.returned))}</td><td>{conversion(Number(r.confirmed),Number(r.calls))}</td>
      <td>{rateAction?<form action={rateAction} className="rate-form"><input type="hidden" name="user_id" value={r.id}/><input name="commission_rate" defaultValue={String(Number(r.commission_rate)/100)} inputMode="decimal" aria-label="কমিশন রেট"/><select name="commission_type" defaultValue={r.commission_type}><option value="fixed">৳ / ডেলিভারি</option><option value="percent">% বিক্রয়</option></select><button className="btn secondary">সেভ</button></form>:rateText(r.commission_type,r.commission_rate)}</td>
      <td><strong>{taka(r.commission)}</strong></td></tr>)}
      {!rows.length&&<tr><td colSpan={9}>কোনো স্টাফ পাওয়া যায়নি।</td></tr>}</tbody>
    {rows.length>0&&<tfoot><tr><td colSpan={2}>মোট</td><td>{numberBn(t.calls)}</td><td>{numberBn(t.confirmed)}</td><td>{numberBn(t.delivered)}</td><td>{numberBn(t.returned)}</td><td>{conversion(t.confirmed,t.calls)}</td><td></td><td>{taka(t.commission)}</td></tr></tfoot>}
  </table></div>;
}
