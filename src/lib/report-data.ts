// Figures behind the charts and tables of the report page, shared with its Excel file.
import {groupSum, sum, type buildSeries} from './agg';
import type {ChartSheet} from './excel-charts';
import type {Order, Txn} from './ledger';

export type Breakdown = {name: string; orders: number; delivered: number; sale: number; commission: number; net: number}[];
export function reportFigures(orders: Order[], txns: Txn[]) {
  const by = (key: (o: Order) => string): Breakdown => groupSum(orders, key, () => 1).map(g => {
    const all = orders.filter(o => key(o) === g.name), ok = all.filter(o => o.counted);
    return {name: g.name, orders: all.length, delivered: all.filter(o => o.status === 'delivered').length, sale: sum(ok, o => o.sale), commission: sum(ok, o => o.commission), net: sum(ok, o => o.net)};
  }).sort((a, b) => b.sale - a.sale);
  return {
    costs: groupSum(txns.filter(x => x.type !== 'sale' && x.type !== 'income'), x => x.category, x => x.amount),
    products: groupSum(orders.filter(o => o.counted), o => o.product, o => o.sale).slice(0, 8),
    shops: by(o => o.shop), subShops: by(o => `${o.shop} → ${o.subcategory ?? 'সাব-দোকান দেওয়া নেই'}`), sellers: by(o => o.seller ?? 'নির্ধারিত নয়'),
  };
}
export type Series = ReturnType<typeof buildSeries>;

/** The five charts of the report page as Excel charts, under the keys of the picker. */
export function reportCharts(f: ReturnType<typeof reportFigures>, series: Series): (ChartSheet & {key: string})[] {
  const tk = (v: number) => v / 100, times = series.map(p => p.label), positive = f.costs.filter(c => c.amount > 0).slice(0, 8);
  const bars = (key: string, name: string, color: string, rows: {name: string; v: number}[]) => ({key, name, kind: 'bar' as const, labels: rows.map(r => r.name), series: [{name: 'বিক্রয়', color, values: rows.map(r => tk(r.v))}]});
  return [
    {key: 'chart_income', name: 'আয় বনাম ব্যয়', kind: 'column', labels: times, series: [{name: 'আয়', color: '10B981', values: series.map(p => tk(p.revenue))}, {name: 'ব্যয়', color: 'EF4444', values: series.map(p => tk(p.cost))}]},
    {key: 'chart_profit', name: 'লাভের প্রবণতা', kind: 'line', labels: times, series: [{name: 'লাভ', color: '0EA5E9', values: series.map(p => tk(p.profit))}]},
    {key: 'chart_costs', name: 'ব্যয়ের খাত', kind: 'pie', labels: positive.map(c => c.name), series: [{name: 'ব্যয়', color: 'EF4444', values: positive.map(c => tk(c.amount))}]},
    bars('chart_sellers', 'স্টাফ অনুযায়ী বিক্রয়', '10B981', f.sellers.map(s => ({name: s.name, v: s.sale}))),
    bars('chart_products', 'টপ প্রোডাক্ট', '6366F1', f.products.map(p => ({name: p.name, v: p.amount}))),
  ];
}
