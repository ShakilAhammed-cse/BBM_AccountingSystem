import {audit} from './audit';
import {sql} from './db';
import {digits, dollars, validDate, type User} from './domain';
import {idParam} from './pages';
import {seesDollar} from './prefs';

const count = (v: unknown, name: string, empty: boolean) => {
  const raw = digits(v).trim();
  if (empty && !raw) return null;
  if (!/^\d{1,6}$/.test(raw)) throw Error(`${name} সঠিকভাবে লিখুন`);
  return Number(raw);
};

/** Changes one call entry. Unlike a new entry, a box left empty here empties the value. Staff change only the calls of their own entry. */
export async function updateCall(user: User, fd: FormData) {
  const id = idParam(String(fd.get('id') ?? '')), staff = user.role === 'staff';
  const [old] = id ? await sql`SELECT *, date::text date FROM call_logs WHERE id = ${id} ${staff ? sql`AND user_id = ${user.id}` : sql``}` : [];
  if (!old) throw Error('এন্ট্রি পাওয়া যায়নি');
  const calls = count(fd.get('calls'), 'কল সংখ্যা', false);
  const date = staff ? old.date : validDate(fd.get('date')), person = staff ? old.user_id : idParam(String(fd.get('user_id') ?? ''));
  const confirmed = staff ? old.confirmed_orders : count(fd.get('confirmed_orders'), 'কনফার্মড অর্ডারের সংখ্যা', true);
  // Someone who cannot see the dollar cost does not lose it by saving.
  const dollar = !staff && fd.has('dollar_cost') && await seesDollar(user) ? dollars(fd.get('dollar_cost')) : old.dollar_cost;
  if (person !== old.user_id && !(person && (await sql`SELECT 1 FROM users WHERE id = ${person}`).length)) throw Error('স্টাফ পাওয়া যায়নি');
  let row;
  try {
    [row] = await sql`UPDATE call_logs SET date = ${date}, user_id = ${person}, calls = ${calls}, confirmed_orders = ${confirmed}, dollar_cost = ${dollar}, updated_at = now() WHERE id = ${id} RETURNING *`;
  } catch (e) {
    if ((e as {code?: string}).code === '23505') throw Error('ওই তারিখে এই স্টাফের এন্ট্রি আগে থেকেই আছে, সেটি এডিট করুন');
    throw e;
  }
  if (!row) throw Error('এন্ট্রি পাওয়া যায়নি');
  await audit(user.id, 'update', 'call_log', id, old, row);
}
