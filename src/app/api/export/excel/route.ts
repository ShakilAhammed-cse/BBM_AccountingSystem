import {NextRequest, NextResponse} from 'next/server';
import {buildSeries, computeTotals} from '@/lib/agg';
import {currentUser} from '@/lib/auth';
import {addDays, today} from '@/lib/domain';
import {buildReportWorkbook, makeExcelResponse} from '@/lib/excel';
import {TYPE_META, bnMonthLabel, isIncome} from '@/lib/format';
import {listOrders, listTxns} from '@/lib/ledger';
import {STATUS_LABEL} from '@/lib/order-meta';
import {rangeFrom} from '@/lib/pages';
import {oldDataSheets} from '@/lib/old-data';
import {payroll} from '@/lib/payroll';
import {staffPerformance} from '@/lib/performance';
import {sql} from '@/lib/db';

export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || user.role === 'staff') return NextResponse.json({error: 'Unauthorized'}, {status: 403});
  const p = req.nextUrl.searchParams;
  // Everything up to a date, with the books only this file has: made before old accounts are cleared.
  const upto = p.get('scope') === 'upto' ? rangeFrom({to: p.get('to') || undefined}).to : '';
  if (p.get('scope') === 'upto' && (!upto || user.role !== 'owner')) return NextResponse.json({error: 'Unauthorized'}, {status: 403});
  const {from, to} = upto ? {from: '', to: upto} : p.get('scope') === 'all' ? {from: '', to: ''} : rangeFrom({from: p.get('from') || undefined, to: p.get('to') || undefined}, 'this_month');
  const orders = await listOrders({from, to}), txns = await listTxns(user, {from, to}, orders), t = computeTotals(txns);
  const calls = upto ? (await sql`SELECT min(date)::text d FROM call_logs WHERE date <= ${upto}`)[0].d as string | null : null;
  const first = from || [txns.at(-1)?.date, calls].filter(Boolean).sort()[0] || to || today(), last = to || (txns[0]?.date > today() ? txns[0].date : today());
  const month = last.slice(0, 7);
  const counted = orders.filter(o => o.counted), manualSales = txns.filter(x => x.type === 'sale' && x.source === 'manual');

  const bytes = await buildReportWorkbook({
    meta: {from: first, to: last, label: from || to ? 'নির্বাচিত সময়' : 'সব সময়'},
    kpi: [
      {label: 'মোট বিক্রয়', value: t.sale}, {label: 'অন্য আয়', value: t.income}, {label: 'মোট ক্রয়', value: t.purchase, red: true},
      {label: 'অতিরিক্ত খরচ', value: t.expense, red: true}, {label: 'স্টাফ কমিশন', value: t.commission, red: true},
      {label: 'পরিশোধিত বেতন', value: t.salary, red: true}, {label: 'মোট ব্যয়', value: t.cost, red: true}, {label: 'নেট লাভ', value: t.profit, red: t.profit < 0},
    ],
    daily: buildSeries(txns, first, last, 'day').filter(d => d.revenue || d.cost).map(d => ({...d, date: d.period})),
    monthly: buildSeries(txns, first, last, 'month').map(m => ({...m, month: bnMonthLabel(m.period)})),
    orders: orders.map(o => ({
      orderDate: o.date, orderNo: `#${o.order_no}`, customerName: o.customer, customerPhone: o.phone, customerAddress: o.address, productName: o.product,
      quantity: o.quantity ?? 1, unitPrice: o.unit_price ?? o.sale - o.delivery_charge, totalAmount: o.sale, deliveryCharge: o.delivery_charge,
      courier: o.courier, courierFee: o.courier_fee, advancePaid: o.advance, staffName: o.seller, status: o.status, statusLabel: STATUS_LABEL[o.status],
      deliveredOn: o.delivered_on, note: o.notes, shop: o.shop, subStore: o.subcategory, consignmentId: o.consignment_id, purchase: o.purchase,
      extraExpense: o.extra - o.courier_fee - o.other_cost, otherCost: o.other_cost, cod: o.cod, commission: o.commission, net: o.net,
    })),
    sales: [
      ...counted.map(o => ({entryDate: o.date, orderNo: `#${o.order_no}`, customerName: o.customer, productName: o.product, quantity: o.quantity ?? 1, staffName: o.seller, amount: o.sale,
        outcome: STATUS_LABEL[o.status], costs: o.purchase + o.extra, commission: o.commission, net: o.net, paymentMethod: '', source: 'auto'})),
      ...manualSales.map(m => ({entryDate: m.date, orderNo: m.ref, customerName: null, productName: m.description, quantity: null, staffName: m.staff, amount: m.amount,
        outcome: 'সরাসরি বিক্রয়', costs: 0, commission: 0, net: m.amount, paymentMethod: m.payment, source: 'manual'})),
    ].sort((a, b) => (a.entryDate < b.entryDate ? 1 : -1)),
    expenses: txns.filter(x => !isIncome(x.type)).map(x => ({entryDate: x.date, typeLabel: TYPE_META[x.type].label, category: x.category, description: `${x.ref} ${x.description}`.trim(), staffName: x.staff, paymentMethod: x.payment, amount: x.amount, source: x.source})),
    staffPerf: (await staffPerformance(first, addDays(last, 1))).map(s => ({name: s.name, role: s.job_title || s.role, calls: Number(s.calls), confirmed: Number(s.confirmed), delivered: Number(s.delivered),
      commission: Number(s.commission), revenue: Number(s.revenue), pending: Number(s.pending), lost: Number(s.returned)})),
    extra: upto ? await oldDataSheets(upto) : undefined,
    // Pay is monthly: the sheet covers the month the range ends in.
    salary: user.role !== 'owner' ? null : (await payroll(month)).map(s => ({name: `${s.name} (${month})`, role: s.job_title || s.role, present: s.present, leave: s.leave + s.weekend, absent: s.absent, base: s.base,
      deliveries: s.delivered, commission: s.commission, bonus: s.bonus, deduction: s.deduction, advance: s.advance, net: s.net, payable: s.payable, status: s.paid ? 'paid' : 'due'})),
  });
  return makeExcelResponse(bytes, `report-${first}-${last}.xlsx`, `হিসাব-${first}-${last}.xlsx`);
}
