export type CashMove = {date: string; amount: number; in: boolean};
export type CashDay = {date: string; opening: number | null; counted: number | null; note: string};
export type CashLine = {date: string; opening: number; in: number; out: number; expected: number; counted: number | null; diff: number | null; closing: number; note: string};

/**
 * Cash book, oldest day first. A day starts with what the day before ended with, unless its own opening was typed.
 * It ends with the counted cash, or with the worked-out amount when nobody counted.
 */
export function cashBook(days: CashDay[], moves: CashMove[]): CashLine[] {
  const saved = new Map(days.map(d => [d.date, d]));
  let carry = 0;
  return [...new Set([...saved.keys(), ...moves.map(m => m.date)])].sort().map(date => {
    const day = saved.get(date), own = moves.filter(m => m.date === date), total = (into: boolean) => own.reduce((n, m) => n + (m.in === into ? m.amount : 0), 0);
    const opening = day?.opening ?? carry, expected = opening + total(true) - total(false), counted = day?.counted ?? null;
    carry = counted ?? expected;
    return {date, opening, in: total(true), out: total(false), expected, counted, diff: counted == null ? null : counted - expected, closing: carry, note: day?.note ?? ''};
  });
}
