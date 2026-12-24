import {sql} from './db';
import {can, today, type User} from './domain';
import {commissionFor, effectiveStatus, isOrderStatus, type OrderStatus} from './order-meta';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** An order's status (alias `t`). Must agree with effectiveStatus: no saved status means an old, delivered order. */
export const statusSql = () => sql`COALESCE(t.order_status, 'delivered')`;

/**
 * Commission of one order row, in paisa. Needs aliases `t` (transactions) and
 * `su` (LEFT JOIN users su ON su.id = t.staff_id). Only Delivered orders earn
 * commission (a percent rate leaves the delivery charge out); the amount fixed at delivery wins, otherwise the staff's current rate.
 */
export const commissionSql = () => sql`(CASE WHEN ${statusSql()} = 'delivered' THEN COALESCE(t.commission,
  CASE WHEN su.commission_type = 'percent' THEN round((t.sale - t.delivery_charge) * su.commission_rate / 10000.0)::bigint
       ELSE COALESCE(su.commission_rate, 0) END) ELSE 0 END)`;

/** True for orders (alias `t`) that are in the accounts. */
export const countedSql = () => sql`${statusSql()} IN ('confirmed', 'shipped', 'delivered')`;

export type Query = (strings: TemplateStringsArray, ...values: any[]) => PromiseLike<any[]>;

/** Commission to fix on an order at the moment it becomes Delivered. */
export async function commissionSnapshot(staffId: string | null | undefined, sale: number, db: Query = sql) {
  if (!staffId) return null;
  const [staff] = await db`SELECT commission_type, commission_rate FROM users WHERE id = ${staffId}`;
  if (!staff) return null;
  return commissionFor(staff.commission_type, staff.commission_rate, sale);
}

/** Changes an order's status inside a transaction. Without an actor the change came from the courier. */
export async function applyOrderStatus(tx: Query, id: string, status: OrderStatus, actor: string | null, deliveredDate = today(), only?: readonly OrderStatus[]) {
  const [order] = await tx`
    SELECT order_status, delivered_on::text delivered_on, commission, commission_manual, staff_id, sale, delivery_charge FROM transactions
    WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE
  `;
  if (!order) return;
  const old = effectiveStatus(order.order_status);
  if (old === status || (only && !only.includes(old))) return;

  // Delivered fixes the commission at today's rate; leaving Delivered removes it.
  const manual = order.commission_manual == null ? null : Number(order.commission_manual);
  const commission = status === 'delivered' ? manual ?? await commissionSnapshot(order.staff_id, Number(order.sale) - Number(order.delivery_charge), tx) : null;
  const deliveredOn = status === 'delivered' ? deliveredDate : null;
  await tx`UPDATE transactions SET order_status = ${status}, commission = ${commission},
    delivered_on = ${deliveredOn}, status_updated_at = now() WHERE id = ${id}`;
  await tx`
    INSERT INTO audit_logs(actor, action, entity, entity_id, before_data, after_data)
    VALUES (${actor}, 'update', 'transaction', ${id},
      ${sql.json({order_status: order.order_status, commission: order.commission, delivered_on: order.delivered_on})},
      ${sql.json({order_status: status, commission, delivered_on: deliveredOn, ...(actor ? {} : {source: 'pathao'})})})
  `;
}

export async function setOrderStatus(user: User, id: string, status: FormDataEntryValue | null) {
  if (!can(user, 'edit_transactions')) return;
  if (!isOrderStatus(status)) return;
  if (!uuid.test(id)) return;
  await sql.begin(tx => applyOrderStatus(tx as unknown as Query, id, status, user.id));
}

/** Moves an order to another selling staff member. A delivered order takes that person's rate, unless its commission was typed by hand. */
export async function setOrderStaff(user: User, id: string, staff: string) {
  if (!can(user, 'edit_transactions') || !uuid.test(id) || !uuid.test(staff)) return;
  await sql.begin(async t => {
    const tx = t as unknown as Query;
    const [order] = await tx`SELECT order_status, staff_id, commission, commission_manual, sale, delivery_charge FROM transactions WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE`;
    if (!order || order.staff_id === staff || !(await tx`SELECT 1 FROM users WHERE id = ${staff}`).length) return;
    const commission = effectiveStatus(order.order_status) !== 'delivered' ? null
      : order.commission_manual ?? await commissionSnapshot(staff, Number(order.sale) - Number(order.delivery_charge), tx);
    await tx`UPDATE transactions SET staff_id = ${staff}, commission = ${commission}, updated_by = ${user.id}, updated_at = now(), version = version + 1 WHERE id = ${id}`;
    await tx`INSERT INTO audit_logs(actor, action, entity, entity_id, before_data, after_data) VALUES (${user.id}, 'update', 'transaction', ${id},
      ${sql.json({staff_id: order.staff_id, commission: order.commission})}, ${sql.json({staff_id: staff, commission: commission == null ? null : Number(commission)})})`;
  });
}
