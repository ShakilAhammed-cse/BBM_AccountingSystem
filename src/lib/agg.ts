// Pure sums over ledger rows. Every amount is paisa.
import {addDays} from './domain';
import {bnMonthLabel, bnShortDate, type TxnType} from './format';

export type Flat = {date: string; type: TxnType; amount: number};
export type Totals = Record<TxnType, number> & {revenue: number; cost: number; profit: number; margin: number};

export function computeTotals(rows: Flat[]): Totals {
  const t = {sale: 0, income: 0, purchase: 0, expense: 0, commission: 0, salary: 0, revenue: 0, cost: 0, profit: 0, margin: 0};
  for (const r of rows) t[r.type] += r.amount;
  t.revenue = t.sale + t.income;
  t.cost = t.purchase + t.expense + t.commission + t.salary;
  t.profit = t.revenue - t.cost;
  t.margin = t.revenue > 0 ? (t.profit / t.revenue) * 100 : 0;
  return t;
}

export type Group = 'day' | 'month';
export function listPeriods(from: string, to: string, group: Group): string[] {
  const out: string[] = [];
  if (group === 'day') {
    for (let d = from; d <= to && out.length < 1500; d = addDays(d, 1)) out.push(d);
    return out;
  }
  let [y, m] = from.split('-').map(Number);
  for (let k = from.slice(0, 7); k <= to.slice(0, 7) && out.length < 600;) {
    out.push(k);
    if (++m > 12) { m = 1; y++; }
    k = `${y}-${String(m).padStart(2, '0')}`;
  }
  return out;
}

/** Days for a short range and months for a long one, unless one was asked for. */
export const reportGroup = (from: string, to: string, asked?: string | null): Group => (asked === 'day' || asked === 'month' ? asked : listPeriods(from, to, 'day').length > 62 ? 'month' : 'day');

/** Totals of every day or month in the range, empty ones included. */
export function buildSeries(rows: Flat[], from: string, to: string, group: Group) {
  const buckets = new Map<string, Flat[]>(listPeriods(from, to, group).map(p => [p, []]));
  for (const r of rows) buckets.get(group === 'month' ? r.date.slice(0, 7) : r.date)?.push(r);
  return [...buckets].map(([period, list]) => ({period, label: group === 'month' ? bnMonthLabel(period) : bnShortDate(period), ...computeTotals(list)}));
}

export function groupSum<T>(rows: T[], key: (r: T) => string | null | undefined, amount: (r: T) => number) {
  const map = new Map<string, {name: string; amount: number; count: number}>();
  for (const r of rows) {
    const name = key(r);
    if (!name) continue;
    const cur = map.get(name) ?? {name, amount: 0, count: 0};
    cur.amount += amount(r);
    cur.count++;
    map.set(name, cur);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

export const sum = <T>(rows: T[], pick: (r: T) => number) => rows.reduce((a, r) => a + pick(r), 0);
/** The equally long range just before this one. */
export function previousRange(from: string, to: string) {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  return {from: addDays(from, -days), to: addDays(from, -1), days};
}
