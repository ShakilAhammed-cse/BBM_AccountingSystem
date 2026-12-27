import {audit} from './audit';
import {sql} from './db';
import type {User} from './domain';
import {idParam} from './pages';
import {canManageRates} from './performance';

const FIELDS = sql`id, name, email, phone, role, active, permissions, job_title, monthly_salary, joined_on::text joined_on, commission_type, commission_rate, removed_at`;

async function target(actor: User, rawId: string) {
  if (!canManageRates(actor)) throw Error('অনুমতি নেই');
  const id = idParam(rawId), [row] = id ? await sql`SELECT ${FIELDS} FROM users WHERE id = ${id}` : [];
  if (!row || (row.role === 'owner' && actor.role !== 'owner')) throw Error('স্টাফ পাওয়া যায়নি');
  return row;
}

/**
 * Deletes a staff account. One that any order, salary, call entry or other record
 * points to is only taken off the list, so old accounts keep the name.
 */
export async function deleteStaff(actor: User, rawId: string) {
  const old = await target(actor, rawId), id = String(old.id);
  if (id === actor.id) throw Error('নিজের অ্যাকাউন্ট মোছা যায় না');
  if (old.removed_at) throw Error(`${old.name} আগেই মুছে ফেলা হয়েছে`);
  const shops = await sql`SELECT shop_id, slot FROM shop_staff WHERE user_id = ${id}`;
  let gone = true;
  try {
    await sql.begin(async db => {
      await db`DELETE FROM shop_staff WHERE user_id = ${id}`;
      await db`DELETE FROM users WHERE id = ${id}`;
    });
  } catch (e) {
    // 23503 / 23001: the database refuses (the code depends on its version), because a record still points to this person.
    if (!['23503', '23001'].includes((e as {code?: string}).code ?? '')) throw e;
    gone = false;
    await sql.begin(async db => {
      await db`UPDATE users SET active = false, removed_at = now() WHERE id = ${id}`;
      await db`DELETE FROM sessions WHERE user_id = ${id}`;
    });
  }
  await audit(actor.id, gone ? 'delete' : 'remove', 'user', id, {...old, shops: [...shops]});
  return gone ? `${old.name}-কে মুছে ফেলা হয়েছে` : `${old.name}-কে তালিকা থেকে সরানো হয়েছে। পুরোনো হিসাবে নাম থাকবে, নিচের "মুছে ফেলা স্টাফ" থেকে ফিরিয়ে আনা যাবে`;
}

/** Puts a removed staff member back, with the same login, shops and old accounts. */
export async function restoreStaff(actor: User, rawId: string) {
  const old = await target(actor, rawId);
  if (!old.removed_at) throw Error(`${old.name} তালিকাতেই আছে`);
  const [row] = await sql`UPDATE users SET active = true, removed_at = NULL WHERE id = ${old.id} RETURNING ${FIELDS}`;
  await audit(actor.id, 'restore', 'user', String(old.id), old, row);
  return `${old.name}-কে ফিরিয়ে আনা হয়েছে, আগের ইমেইল ও পাসওয়ার্ড দিয়েই লগইন করতে পারবেন`;
}
