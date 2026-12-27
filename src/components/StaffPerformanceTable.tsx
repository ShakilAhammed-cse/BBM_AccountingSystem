import Link from 'next/link';
import {monthLabel,numberBn,taka,usd} from '@/lib/domain';
import {conversion} from '@/lib/order-meta';
import type {StaffPerformance} from '@/lib/performance';

/** Image 1: "Staff Performance Chart (Monthly)", same columns as the paper chart. `cost` adds the dollar cost, for managers only. */
export default function StaffPerformanceTable({rows,month,label=monthLabel(month),cost}:{rows:StaffPerformance[];month:string;label?:string;cost:boolean}){
  const t=rows.reduce((a,r)=>({calls:a.calls+Number(r.calls),dollar:a.dollar+Number(r.dollar_cost),confirmed:a.confirmed+Number(r.confirmed),delivered:a.delivered+Number(r.delivered),commission:a.commission+Number(r.commission)}),{calls:0,dollar:0,confirmed:0,delivered:0,commission:0});
  return <div className="table-wrap"><table className="sheet"><thead><tr><th>Date</th><th>Staff Name</th><th>Received Calls</th>{cost&&<th>Dollar Cost</th>}<th>Confirmed Order</th><th>Delivered Order</th><th>Call to Order Conversion</th><th>Commission</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id}><td>{label}</td><td><Link className="link" href={`/performance?month=${month}&staff=${r.id}#sheet`}>{r.name}</Link></td><td>{numberBn(Number(r.calls))}</td>{cost&&<td>{usd(r.dollar_cost)}</td>}<td>{numberBn(Number(r.confirmed))}</td><td>{numberBn(Number(r.delivered))}</td><td>{conversion(Number(r.confirmed),Number(r.calls))}</td><td>{taka(r.commission)}</td></tr>)}
      {!rows.length&&<tr><td colSpan={cost?8:7}>কোনো স্টাফ পাওয়া যায়নি।</td></tr>}</tbody>
    {rows.length>0&&<tfoot><tr><td colSpan={2}>Total</td><td>{numberBn(t.calls)}</td>{cost&&<td>{usd(t.dollar)}</td>}<td>{numberBn(t.confirmed)}</td><td>{numberBn(t.delivered)}</td><td>{conversion(t.confirmed,t.calls)}</td><td>{taka(t.commission)}</td></tr></tfoot>}
  </table></div>;
}
