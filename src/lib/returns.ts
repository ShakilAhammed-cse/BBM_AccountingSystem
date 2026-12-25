import {audit} from './audit';
import {sql} from './db';
import {can, digits, today, validDate, type User} from './domain';
import {listOrders, type Filter} from './ledger';
import {effectiveStatus} from './order-meta';
import {applyOrderStatus, type Query} from './order-status';
import {idParam} from './pages';

export const CONDITIONS = {waiting: 'এখনো হাতে আসেনি', good: 'ভালো আছে', damaged: 'নষ্ট / সমস্যা'} as const;
export type Condition = keyof typeof CONDITIONS;
export const isCondition = (v: unknown): v is Condition => typeof v === 'string' && Object.hasOwn(CONDITIONS, v);

/** Every returned or cancelled order with what is known about its goods, newest first. */
export async function listReturns(f: Pick<Filter, 'shop' | 'sub' | 'staff'>) {
  const orders = [...await listOrders({...f, status: 'returned'}), ...await listOrders({...f, status: 'cancelled'})];
  const info = new Map((await sql`SELECT t.id, r.condition, r.received_on::text received_on, r.note, COALESCE((t.status_updated_at AT TIME ZONE 'Asia/Dhaka')::date, t.date)::text returned_on
    FROM transactions t LEFT JOIN order_returns r ON r.transaction_id = t.id WHERE t.order_status IN ('returned', 'cancelled') AND t.deleted_at IS NULL`).map((r: any) => [r.id as string, r]));
  return orders.map(o => {
    const r: any = info.get(o.id);
    return {
      ...o,
      // A cancelled order may never have been sent, so nothing is said about its goods until someone writes it.
      condition: (r?.condition ?? (o.status === 'returned' ? 'waiting' : null)) as Condition | null, received_on: (r?.received_on ?? null) as string | null, return_note: (r?.note ?? '') as string, returned_on: (r?.returned_on ?? o.date) as string};
  }).sort((a, b) => (a.returned_on < b.returned_on ? 1 : a.returned_on > b.returned_on ? -1 : b.order_no - a.order_no));
}

/** Orders that can still be marked as returned. */
export const returnableOrders = async () => (await sql`SELECT order_no, product, customer FROM transactions WHERE deleted_at IS NULL AND order_status IS DISTINCT FROM 'returned' AND order_status IS DISTINCT FROM 'cancelled' ORDER BY order_no DESC LIMIT 500`)
  .map((o: any) => `#${o.order_no} — ${o.product} — ${o.customer}`);

function details(fd: FormData) {
  const condition = String(fd.get('condition') ?? ''), day = String(fd.get('received_on') ?? '').trim();
  if (!isCondition(condition)) throw Error('পণ্যের অবস্থা বেছে দিন');
  return {condition, received_on: condition === 'waiting' ? null : day ? validDate(day) : today(), note: String(fd.get('note') ?? '').trim().slice(0, 300)};
}
const store = (db: Query, id: string, d: ReturnType<typeof details>, user: User) => db`
  INSERT INTO order_returns(transaction_id, condition, received_on, note, updated_by) VALUES (${id}, ${d.condition}, ${d.received_on}, ${d.note}, ${user.id})
  ON CONFLICT(transaction_id) DO UPDATE SET condition = excluded.condition, received_on = excluded.received_on, note = excluded.note, updated_by = excluded.updated_by, updated_at = now() RETURNING *`;

/** Marks an order as returned from its number and notes the state of the goods. */
export async function addReturn(user: User, fd: FormData) {
  if (!can(user, 'edit_transactions')) throw Error('অনুমতি নেই');
  const no = /^#?\s*(\d{1,12})(?:\D|$)/.exec(digits(fd.get('order')).trim())?.[1], d = details(fd);
  if (!no) throw Error('অর্ডার নম্বর লিখুন');
  return sql.begin(async t => {
    const db = t as unknown as Query;
    const [o] = await db`SELECT id, order_no, product, customer, order_status FROM transactions WHERE order_no = ${no}::bigint AND deleted_at IS NULL FOR UPDATE`;
    if (!o) throw Error(`#${no} নম্বরে কোনো অর্ডার নেই`);
    const status = effectiveStatus(o.order_status);
    if (status === 'returned') throw Error(`অর্ডার #${no} আগে থেকেই রিটার্ন লিস্টে আছে`);
    if (status === 'cancelled') throw Error(`অর্ডার #${no} বাতিল করা, আগে থেকেই এই লিস্টে আছে`);
    await applyOrderStatus(db, o.id, 'returned', user.id);
    await store(db, o.id, d, user);
    return `অর্ডার #${no} (${[o.product, o.customer].filter(Boolean).join(', ')}) রিটার্ন লিস্টে যোগ হয়েছে`;
  });
}

export async function saveReturn(user: User, fd: FormData) {
  if (!can(user, 'edit_transactions')) throw Error('অনুমতি নেই');
  const id = idParam(String(fd.get('id') ?? '')), d = details(fd);
  const [o] = id ? await sql`SELECT order_no FROM transactions WHERE id = ${id} AND order_status IN ('returned', 'cancelled') AND deleted_at IS NULL` : [];
  if (!o) throw Error('রিটার্ন অর্ডার পাওয়া যায়নি');
  const [old] = await sql`SELECT * FROM order_returns WHERE transaction_id = ${id}`, [row] = await store(sql as unknown as Query, id, d, user);
  await audit(user.id, old ? 'update' : 'create', 'order_return', id, old, row);
  return `অর্ডার #${o.order_no}: ${CONDITIONS[d.condition]}`;
}
