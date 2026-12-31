import {NextRequest, NextResponse} from 'next/server';
import {buildSeries, computeTotals, reportGroup} from '@/lib/agg';
import {currentUser} from '@/lib/auth';
import {addDays, today} from '@/lib/domain';
import {buildReportWorkbook, makeExcelResponse} from '@/lib/excel';
import {TYPE_META, bnMonthLabel, isIncome} from '@/lib/format';
import {listOrders, listTxns} from '@/lib/ledger';
import {STATUS_LABEL} from '@/lib/order-meta';
import {rangeFrom} from '@/lib/pages';
import {extraSheets, type Sheet} from '@/lib/old-data';
import {idParam} from '@/lib/pages';
import {seesDollar} from '@/lib/prefs';
import {reportCharts, reportFigures, type Breakdown} from '@/lib/report-data';
import {excelGroups, leaves} from '@/lib/report-items';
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
  // ?only= holds the ticked boxes, such as "orders.delivered". Such a file also follows the shop and staff filter of the page.
  const only = p.has('only') ? leaves(excelGroups(user.role === 'owner')).filter(k => p.get('only')!.split(',').includes(k)) : undefined;
  if (only && !only.length) return NextResponse.json({error: 'কোনো হিসাব বাছা হয়নি'}, {status: 400});
  const f = {from, to, ...(only ? {shop: idParam(p.get('shop') ?? ''), sub: idParam(p.get('sub') ?? ''), staff: idParam(p.get('staff') ?? '')} : {})};
  const wants = (key: string) => !only || only.some(k => k === key || k.startsWith(`${key}.`)), part = (key: string, sub: string) => !only || only.includes(`${key}.${sub}`);
  const orders = await listOrders(f), txns = await listTxns(user, f, orders), t = computeTotals(txns);
  const calls = upto ? (await sql`SELECT min(date)::text d FROM call_logs WHERE date <= ${upto}`)[0].d as string | null : null;
  const figures = only ? reportFigures(orders, txns) : null;
  const first = from || [txns.at(-1)?.date, calls].filter(Boolean).sort()[0] || to || today(), last = to || (txns[0]?.date > today() ? txns[0].date : today());
  const month = last.slice(0, 7);
  const counted = orders.filter(o => o.counted), manualSales = txns.filter(x => x.type === 'sale' && x.source === 'manual');

  const table = (name: string, rows: Breakdown): Sheet => ({name, cols: [['নাম', 32], ['অর্ডার', 11], ['ডেলিভার্ড', 12], ['বিক্রয় (৳)', 16], ['কমিশন (৳)', 15], ['অর্ডারের নেট লাভ (৳)', 20]], money: [3, 4, 5],
    rows: rows.map(r => [r.name, r.orders, r.delivered, r.sale / 100, r.commission / 100, r.net / 100])});
  // The file made before old accounts are cleared keeps everything, the dollar cost too: only the owner can make it.
  const extra = upto ? await extraSheets({to: upto, dollar: true}) : !figures ? undefined : [
    ...(wants('by_shop') ? [table('দোকানভিত্তিক রিপোর্ট', figures.shops)] : []), ...(wants('by_sub') ? [table('সাব-দোকানভিত্তিক রিপোর্ট', figures.subShops)] : []), ...(wants('by_seller') ? [table('স্টাফভিত্তিক রিপোর্ট', figures.sellers)] : []),
    ...await extraSheets({from, to, staff: f.staff, dollar: await seesDollar(user)}, only)];

  const bytes = await buildReportWorkbook({
    only: only && [...new Set(only.map(k => k.split('.')[0]))],
    charts: figures ? reportCharts(figures, buildSeries(txns, first, last, reportGroup(first, last, p.get('group')))).filter(c => wants(c.key)) : undefined,
    meta: {from: first, to: last, label: from || to ? 'নির্বাচিত সময়' : 'সব সময়'},
    kpi: [
      {label: 'মোট বিক্রয়', value: t.sale}, {label: 'অন্য আয়', value: t.income}, {label: 'মোট ক্রয়', value: t.purchase, red: true},
      {label: 'অতিরিক্ত খরচ', value: t.expense, red: true}, {label: 'স্টাফ কমিশন', value: t.commission, red: true},
      {label: 'পরিশোধিত বেতন', value: t.salary, red: true}, {label: 'মোট ব্যয়', value: t.cost, red: true}, {label: 'নেট লাভ', value: t.profit, red: t.profit < 0},
    ],
    daily: buildSeries(txns, first, last, 'day').filter(d => d.revenue || d.cost).map(d => ({...d, date: d.period})),
    monthly: buildSeries(txns, first, last, 'month').map(m => ({...m, month: bnMonthLabel(m.period)})),
    orders: orders.filter(o => part('orders', o.status)).map(o => ({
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
    ].filter(x => part('sales', x.source)).sort((a, b) => (a.entryDate < b.entryDate ? 1 : -1)),
    expenses: txns.filter(x => !isIncome(x.type) && part('expenses', x.type)).map(x => ({entryDate: x.date, typeLabel: TYPE_META[x.type].label, category: x.category, description: `${x.ref} ${x.description}`.trim(), staffName: x.staff, paymentMethod: x.payment, amount: x.amount, source: x.source})),
    staffPerf: (wants('staff') ? await staffPerformance(first, addDays(last, 1), f.staff || undefined) : []).map(s => ({name: s.name, role: s.job_title || s.role, calls: Number(s.calls), confirmed: Number(s.confirmed), delivered: Number(s.delivered),
      commission: Number(s.commission), revenue: Number(s.revenue), pending: Number(s.pending), lost: Number(s.returned)})),
    extra,
    // Pay is monthly: the sheet covers the month the range ends in.
    salary: user.role !== 'owner' || !wants('salary') ? null : (await payroll(month)).filter(s => !f.staff || s.id === f.staff).map(s => ({name: `${s.name} (${month})`, role: s.job_title || s.role, present: s.present, leave: s.leave + s.weekend, absent: s.absent, base: s.base,
      deliveries: s.delivered, commission: s.commission, bonus: s.bonus, deduction: s.deduction, advance: s.advance, net: s.net, payable: s.payable, status: s.paid ? 'paid' : 'due'})),
  });
  return makeExcelResponse(bytes, `report-${first}-${last}.xlsx`, `হিসাব-${first}-${last}.xlsx`);
}
