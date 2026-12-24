// Monthly targets per staff member. Server only.
import {audit} from './audit';
import {sql} from './db';
import {digits, type User} from './domain';
import {canManageRates} from './performance';

export type Target = {user_id: string; calls: number; orders: number; deliveries: number};
export const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export async function targetsFor(month: string): Promise<Map<string, Target>> {
  const rows = (await sql`SELECT user_id, calls, orders, deliveries FROM staff_targets WHERE month = ${`${month}-01`}`) as unknown as Target[];
  return new Map(rows.map(r => [r.user_id, r]));
}

/** Saves every target on the form in one go. */
export async function saveTargets(user: User, fd: FormData) {
  if (!canManageRates(user)) throw Error('অনুমতি নেই');
  const month = fd.get('month');
  if (!isMonth(month)) throw Error('সঠিক মাস দিন');
  const count = (name: string) => {
    const v = digits(fd.get(name) ?? '').trim() || '0';
    if (!/^\d{1,6}$/.test(v)) throw Error('টার্গেটে শুধু পূর্ণ সংখ্যা লিখুন');
    return Number(v);
  };
  const people = new Set((await sql`SELECT id FROM users`).map((u: any) => String(u.id)));
  const before = await targetsFor(month);
  const rows = fd.getAll('user').map(String).filter(id => people.has(id)).map(id => ({user_id: id, calls: count(`calls-${id}`), orders: count(`orders-${id}`), deliveries: count(`deliveries-${id}`)}));
  const changed = rows.filter(r => { const o = before.get(r.user_id) ?? {calls: 0, orders: 0, deliveries: 0}; return o.calls !== r.calls || o.orders !== r.orders || o.deliveries !== r.deliveries; });
  if (!changed.length) return;
  await sql`INSERT INTO staff_targets ${sql(changed.map(r => ({...r, month: `${month}-01`, updated_by: user.id})))}
    ON CONFLICT (user_id, month) DO UPDATE SET calls = EXCLUDED.calls, orders = EXCLUDED.orders, deliveries = EXCLUDED.deliveries, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await audit(user.id, 'update', 'staff_targets', month, changed.map(r => before.get(r.user_id) ?? null), changed);
}
