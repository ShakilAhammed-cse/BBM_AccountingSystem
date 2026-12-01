import {sql} from './db';
import {can, type User} from './domain';

export async function setOrderStatus(user: User, id: string, status: FormDataEntryValue | null) {
  if (!can(user, 'edit_transactions')) return;
  if (status !== 'delivered' && status !== 'cancelled') return;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return;

  await sql.begin(async tx => {
    const [order] = await tx`
      SELECT order_status FROM transactions
      WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE
    `;
    if (!order || order.order_status === status) return;

    await tx`UPDATE transactions SET order_status = ${status} WHERE id = ${id}`;
    await tx`
      INSERT INTO audit_logs(actor, action, entity, entity_id, before_data, after_data)
      VALUES (${user.id}, 'update', 'transaction', ${id},
        ${tx.json({order_status: order.order_status})}, ${tx.json({order_status: status})})
    `;
  });
}
