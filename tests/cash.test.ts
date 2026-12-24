import test from 'node:test';
import assert from 'node:assert/strict';
import {cashBook} from '../src/lib/cash-math';

const day = (date: string, opening: number | null, counted: number | null) => ({date, opening, counted, note: ''});
test('a day starts with the counted cash of the day before', () => {
  const [a, b] = cashBook([day('2026-12-02', null, null), day('2026-12-01', 5000, 5900)], [{date: '2026-12-01', amount: 2000, in: true}, {date: '2026-12-01', amount: 1000, in: false}, {date: '2026-12-02', amount: 300, in: false}]);
  assert.deepEqual([a.expected, a.diff, a.closing], [6000, -100, 5900]);
  assert.deepEqual([b.opening, b.expected, b.diff, b.closing], [5900, 5600, null, 5600]);
});
test('days without entries are skipped and a typed opening wins', () => {
  const lines = cashBook([day('2026-12-01', 100, null), day('2026-12-10', 700, 0)], []);
  assert.deepEqual(lines.map(l => [l.opening, l.closing, l.diff]), [[100, 100, null], [700, 0, -700]]);
});
