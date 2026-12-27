import {monthBounds, monthDays, numberBn, shortDate, taka, usd} from '@/lib/domain';
import {conversion} from '@/lib/order-meta';
import {dailyPerformance} from '@/lib/performance';

/** Image 2: one staff member's sheet, one row per day of the month. `cost` adds the dollar cost, for managers only. */
export default async function StaffSheetTable({staffId, month, cost}: {staffId: string; month: string; cost: boolean}) {
  const {start, end} = monthBounds(month);
  const byDate = new Map((await dailyPerformance(staffId, start, end)).map(r => [r.date, r]));
  const days = monthDays(month).map(date => {
    const r = byDate.get(date);
    return {date, calls: r?.calls ?? null, dollar: r?.dollar_cost ?? null, confirmed: Number(r?.confirmed || 0), delivered: Number(r?.delivered || 0), commission: Number(r?.commission || 0)};
  });
  const t = days.reduce((a, r) => ({calls: a.calls + Number(r.calls || 0), dollar: a.dollar + Number(r.dollar || 0), confirmed: a.confirmed + r.confirmed, delivered: a.delivered + r.delivered, commission: a.commission + r.commission}), {calls: 0, dollar: 0, confirmed: 0, delivered: 0, commission: 0});
  return <div className="table-wrap"><table className="sheet"><thead><tr><th>Date</th><th>Total Received Calls</th>{cost && <th>Dollar Cost</th>}<th>Confirmed Order</th><th>Delivered Order</th><th>Order Conversion</th><th>Commission</th></tr></thead>
    <tbody>{days.map(r => <tr key={r.date} className={r.calls == null && !r.confirmed ? 'empty' : ''}><td>{shortDate(r.date)}</td><td>{r.calls == null ? '—' : numberBn(Number(r.calls))}</td>{cost && <td>{r.dollar == null ? '—' : usd(r.dollar)}</td>}<td>{numberBn(r.confirmed)}</td><td>{numberBn(r.delivered)}</td><td>{conversion(r.confirmed, Number(r.calls || 0))}</td><td>{taka(r.commission)}</td></tr>)}</tbody>
    <tfoot><tr><td>Total</td><td>{numberBn(t.calls)}</td>{cost && <td>{usd(t.dollar)}</td>}<td>{numberBn(t.confirmed)}</td><td>{numberBn(t.delivered)}</td><td>{conversion(t.confirmed, t.calls)}</td><td>{taka(t.commission)}</td></tr></tfoot>
  </table></div>;
}
