import {sql} from './db';
import {audit} from './audit';
import {can, digits, money, validDate, type User} from './domain';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TYPES = ['expense', 'purchase', 'income', 'sale'];

/** Saves one manual ledger entry. Orders, commission and salary reach the ledger by themselves. */
export async function createEntry(user: User, fd: FormData) {
  if (user.role === 'staff') throw Error('অনুমতি নেই');
  const text = (k: string) => String(fd.get(k) ?? '').trim();
  const [type, kind] = text('type') === 'unaccounted' ? ['expense', 'unaccounted'] : [text('type'), 'business'];
  if (!TYPES.includes(type)) throw Error('সঠিক ধরন নির্বাচন করুন');
  if (kind === 'unaccounted' && user.role !== 'owner') throw Error('অনুমতি নেই');
  let amount: number, title = text('title');
  if (type === 'sale') {
    const quantity = digits(text('quantity') || '1');
    if (!/^[1-9]\d{0,5}$/.test(quantity)) throw Error('পরিমাণ সঠিকভাবে লিখুন');
    amount = Number(quantity) * money(text('unit_price')) + (text('delivery_charge') ? money(text('delivery_charge')) : 0);
    title = [text('product'), title].filter(Boolean).join(' — ');
    if (title && Number(quantity) > 1) title += ` × ${Number(quantity)}`;
  } else amount = money(text('amount'));
  if (amount <= 0 || amount > 999999999999) throw Error('সঠিক টাকার পরিমাণ দিন');
  if (!title && !text('category')) throw Error('বিবরণ বা খাত লিখুন');
  const shop = text('shop_id'), staff = text('staff_id') || null;
  if (!uuid.test(shop)) throw Error('দোকান নির্বাচন করুন');
  if (staff && !uuid.test(staff)) throw Error('স্টাফ পাওয়া যায়নি');
  const [row] = await sql`
    INSERT INTO expenses(date, title, amount, kind, type, category, payment_method, staff_id, shop_id, created_by)
    VALUES (${validDate(text('date'))}, ${title}, ${amount}, ${kind}, ${type}, ${text('category')}, ${text('payment_method')}, ${staff}, ${shop}, ${user.id})
    RETURNING *`;
  await audit(user.id, 'create', type === 'expense' ? 'expense' : `ledger_${type}`, String(row.id), undefined, row);
  return {amount, ref: `E${row.entry_no}`};
}

export const canDeleteEntries = (user: User) => can(user, 'delete_transactions');

/** Hides a manual entry. The row stays in the database. */
export async function deleteEntry(user: User, id: string) {
  if (!canDeleteEntries(user)) throw Error('অনুমতি নেই');
  if (!uuid.test(id)) throw Error('এন্ট্রি পাওয়া যায়নি');
  const [row] = await sql`UPDATE expenses SET deleted_at = now() WHERE id = ${id} AND deleted_at IS NULL RETURNING *`;
  if (!row) throw Error('এন্ট্রি পাওয়া যায়নি');
  await audit(user.id, 'delete', 'expense', id, row, undefined);
}
