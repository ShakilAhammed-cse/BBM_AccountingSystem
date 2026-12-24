import {audit} from './audit';
import {sql} from './db';
import {can, num, type User} from './domain';
import {idParam} from './pages';

/** Deletes a shop added by mistake. One with any order (hidden ones too) or expense is refused, so no account loses its shop. */
export async function deleteShop(user: User, rawId: string) {
  if (!can(user, 'manage_staff')) throw Error('অনুমতি নেই');
  const id = idParam(rawId);
  const [shop] = id ? await sql`SELECT * FROM shops WHERE id = ${id}` : [];
  if (!shop) throw Error('দোকান পাওয়া যায়নি');
  const [used] = await sql`SELECT (SELECT count(*)::int FROM transactions WHERE shop_id = ${id} OR subcategory_id IN (SELECT id FROM shop_subcategories WHERE shop_id = ${id})) orders, (SELECT count(*)::int FROM expenses WHERE shop_id = ${id}) entries`;
  if (used.orders || used.entries) {
    const what = [used.orders && `${num(used.orders)}টি অর্ডার`, used.entries && `${num(used.entries)}টি খাতার এন্ট্রি`].filter(Boolean).join(' ও ');
    throw Error(`"${shop.name}" মোছা যাবে না, এর নামে ${what} আছে। আর ব্যবহার না করলে "বন্ধ করুন" চাপুন।`);
  }
  const staff = await sql`SELECT user_id, slot FROM shop_staff WHERE shop_id = ${id}`, subs = await sql`SELECT * FROM shop_subcategories WHERE shop_id = ${id}`;
  // The database itself refuses this if an order arrives in between.
  await sql.begin(async db => {
    await db`DELETE FROM shop_subcategories WHERE shop_id = ${id}`;
    await db`DELETE FROM shops WHERE id = ${id}`;
  });
  await audit(user.id, 'delete', 'shop', id, {...shop, staff: [...staff], subcategories: [...subs]});
  return `"${shop.name}" দোকানটি মুছে ফেলা হয়েছে`;
}

/** Deletes a sub-shop that no order uses. */
export async function deleteSubShop(user: User, rawId: string) {
  if (!can(user, 'manage_staff')) throw Error('অনুমতি নেই');
  const id = idParam(rawId);
  const [sub] = id ? await sql`SELECT * FROM shop_subcategories WHERE id = ${id}` : [];
  if (!sub) throw Error('সাব-দোকান পাওয়া যায়নি');
  const [{n}] = await sql`SELECT count(*)::int n FROM transactions WHERE subcategory_id = ${id}`;
  if (n) throw Error(`"${sub.name}" মোছা যাবে না, এর নামে ${num(n)}টি অর্ডার আছে। আর ব্যবহার না করলে "চালু" টিক তুলে সেভ করুন।`);
  await sql`DELETE FROM shop_subcategories WHERE id = ${id}`;
  await audit(user.id, 'delete', 'subcategory', id, sub);
  return `"${sub.name}" সাব-দোকানটি মুছে ফেলা হয়েছে`;
}
