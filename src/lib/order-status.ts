import {sql} from './db';
import {can, type User} from './domain';
import {commissionFor, isOrderStatus} from './order-meta';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Commission of one order row, in paisa. Needs aliases `t` (transactions) and
 * `su` (LEFT JOIN users su ON su.id = t.staff_id). Only Delivered orders earn
 * commission; the amount fixed at delivery wins, otherwise the staff's current rate.
 */
export const commissionSql = () => sql`(CASE WHEN t.order_status = 'delivered' THEN COALESCE(t.commission,
  CASE WHEN su.commission_type = 'percent' THEN round(t.sale * su.commission_rate / 10000.0)::bigint
       ELSE COALESCE(su.commission_rate, 0) END) ELSE 0 END)`;

type Query = (strings: TemplateStringsArray, ...values: any[]) => PromiseLike<any[]>;

/** Commission to fix on an order at the moment it becomes Delivered. */
export async function commissionSnapshot(staffId: string | null | undefined, sale: number, db: Query = sql) {
  if (!staffId) return null;
  const [staff] = await db`SELECT commission_type, commission_rate FROM users WHERE id = ${staffId}`;
  if (!staff) return null;
  return commissionFor(staff.commission_type, staff.commission_rate, sale);
}

export async function setOrderStatus(user: User, id: string, status: FormDataEntryValue | null) {
  if (!can(user, 'edit_transactions')) return;
  if (!isOrderStatus(status)) return;
  if (!uuid.test(id)) return;

  await sql.begin(async tx => {
    const [order] = await tx`
      SELECT order_status, commission, staff_id, sale FROM transactions
      WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE
    `;
    if (!order || (order.order_status ?? 'confirmed') === status) return;

    // Delivered fixes the commission at today's rate; leaving Delivered removes it.
    const commission = status === 'delivered' ? await commissionSnapshot(order.staff_id, Number(order.sale), tx as unknown as Query) : null;
    await tx`UPDATE transactions SET order_status = ${status}, commission = ${commission}, status_updated_at = now() WHERE id = ${id}`;
    await tx`
      INSERT INTO audit_logs(actor, action, entity, entity_id, before_data, after_data)
      VALUES (${user.id}, 'update', 'transaction', ${id},
        ${tx.json({order_status: order.order_status, commission: order.commission})},
        ${tx.json({order_status: status, commission})})
    `;
  });
}
