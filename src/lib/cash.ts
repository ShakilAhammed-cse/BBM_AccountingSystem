import {audit} from './audit';
import {cashBook} from './cash-math';
import {sql} from './db';
import {money, today, validDate, type User} from './domain';
import {canDeleteEntries} from './entries';
import {idParam} from './pages';

export type CashEntry = {id: string | null; ref: string; date: string; in: boolean; amount: number; title: string};
const text = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
/** A day of the cash book: never a coming one. */
function cashDate(fd: FormData) {
  const date = validDate(text(fd, 'date'));
  if (date > today()) throw Error('আগামী দিনের ক্যাশ লেখা যাবে না');
  return date;
}
function manager(user: User) { if (user.role === 'staff') throw Error('অনুমতি নেই'); }

/** The whole cash book. Cash rows of the expense and sales books come in by themselves from the first cash day on. */
export async function readCash() {
  const days = (await sql`SELECT date::text date, opening, counted, note FROM cash_days`).map((d: any) => ({date: d.date as string, opening: d.opening == null ? null : Number(d.opening), counted: d.counted == null ? null : Number(d.counted), note: d.note as string}));
  const own = await sql`SELECT id, date::text date, direction, amount, title FROM cash_entries WHERE deleted_at IS NULL ORDER BY created_at`;
  const first = [...days.map(d => d.date), ...own.map((e: any) => e.date as string)].sort()[0];
  const auto = first ? await sql`SELECT entry_no, date::text date, type, category, title, amount FROM expenses WHERE deleted_at IS NULL AND payment_method = 'Cash' AND date >= ${first} ORDER BY entry_no` : [];
  const entries: CashEntry[] = [
    ...own.map((e: any) => ({id: e.id, ref: '', date: e.date, in: e.direction === 'in', amount: Number(e.amount), title: e.title})),
    ...auto.map((e: any) => ({id: null, ref: `E${e.entry_no}`, date: e.date, in: e.type === 'sale' || e.type === 'income', amount: Number(e.amount), title: [e.category, e.title].filter(Boolean).join(' — ')})),
  ];
  return {days, entries, lines: cashBook(days, entries)};
}

/** Saves what the cash box held on one day. An empty box means "not typed". */
export async function saveCashDay(user: User, fd: FormData) {
  manager(user);
  const date = cashDate(fd), amount = (k: string) => (text(fd, k) ? money(text(fd, k)) : null);
  const opening = amount('opening'), counted = amount('counted'), note = text(fd, 'note').slice(0, 300);
  const [old] = await sql`SELECT * FROM cash_days WHERE date = ${date}`;
  if (!old && opening == null && counted == null) throw Error('দিনশেষে কত টাকা ক্যাশ আছে লিখুন');
  const [row] = await sql`INSERT INTO cash_days(date, opening, counted, note, updated_by) VALUES (${date}, ${opening}, ${counted}, ${note}, ${user.id})
    ON CONFLICT(date) DO UPDATE SET opening = excluded.opening, counted = excluded.counted, note = excluded.note, updated_by = excluded.updated_by, updated_at = now() RETURNING *`;
  await audit(user.id, old ? 'update' : 'create', 'cash_day', date, old, row);
}

/** What was typed for one cash movement. */
function entryFields(fd: FormData) {
  const direction = text(fd, 'direction'), title = text(fd, 'title').slice(0, 200), amount = money(text(fd, 'amount'));
  if (direction !== 'in' && direction !== 'out') throw Error('ক্যাশ এসেছে নাকি বের হয়েছে বেছে দিন');
  if (!amount) throw Error('সঠিক টাকার পরিমাণ দিন');
  if (!title) throw Error('কীসের টাকা লিখুন');
  return {date: cashDate(fd), direction, amount, title};
}

export async function addCashEntry(user: User, fd: FormData) {
  manager(user);
  const {date, direction, amount, title} = entryFields(fd);
  const [row] = await sql`INSERT INTO cash_entries(date, direction, amount, title, created_by) VALUES (${date}, ${direction}, ${amount}, ${title}, ${user.id}) RETURNING *`;
  await audit(user.id, 'create', 'cash_entry', row.id, undefined, row);
  return {amount, in: direction === 'in'};
}

export async function updateCashEntry(user: User, fd: FormData) {
  if (!canDeleteEntries(user)) throw Error('অনুমতি নেই');
  const id = idParam(text(fd, 'id')), {date, direction, amount, title} = entryFields(fd);
  const [old] = id ? await sql`SELECT * FROM cash_entries WHERE id = ${id} AND deleted_at IS NULL` : [];
  if (!old) throw Error('এন্ট্রি পাওয়া যায়নি');
  const [row] = await sql`UPDATE cash_entries SET date = ${date}, direction = ${direction}, amount = ${amount}, title = ${title} WHERE id = ${id} AND deleted_at IS NULL RETURNING *`;
  if (!row) throw Error('এন্ট্রি পাওয়া যায়নি');
  await audit(user.id, 'update', 'cash_entry', id, old, row);
  return date;
}

/**
 * Takes one day out of the cash book: what was typed for it and its own cash entries.
 * Entries are only hidden and the typed amounts stay in the audit history. Rows of the
 * expense and sales books are not touched, so a day that has them stays on the list.
 */
export async function deleteCashDay(user: User, rawDate: string) {
  if (!canDeleteEntries(user)) throw Error('অনুমতি নেই');
  const date = validDate(rawDate);
  const [day, hidden] = await sql.begin(async db => [
    (await db`DELETE FROM cash_days WHERE date = ${date} RETURNING *`)[0],
    [...await db`UPDATE cash_entries SET deleted_at = now() WHERE date = ${date} AND deleted_at IS NULL RETURNING *`],
  ] as const);
  if (!day && !hidden.length) throw Error('এই দিনের ক্যাশ আগেই মোছা হয়েছে, অথবা এতে শুধু অন্য খাতার এন্ট্রি আছে');
  await audit(user.id, 'delete', 'cash_day', date, {day: day ?? null, entries: hidden});
  return {stays: (await readCash()).lines.some(l => l.date === date)};
}

/** Hides an entry. The row stays in the database. */
export async function deleteCashEntry(user: User, rawId: string) {
  if (!canDeleteEntries(user)) throw Error('অনুমতি নেই');
  const id = idParam(rawId), [row] = id ? await sql`UPDATE cash_entries SET deleted_at = now() WHERE id = ${id} AND deleted_at IS NULL RETURNING *` : [];
  if (!row) throw Error('এন্ট্রি পাওয়া যায়নি');
  await audit(user.id, 'delete', 'cash_entry', id, row);
}
