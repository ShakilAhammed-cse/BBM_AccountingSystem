import {sql} from './db';
import {money, type User} from './domain';
import {audit} from './audit';
import {commissionSql} from './order-status';

/**
 * "Confirmed orders" = every order the staff took in the period (any status),
 * so Confirmed = Delivered + Returned/Cancelled + still pending.
 * Orders are counted on their order date.
 */
export type StaffPerformance = {
  id: string; name: string; role: string; active: boolean;
  commission_type: string; commission_rate: number;
  calls: number; confirmed: number; delivered: number; pending: number; returned: number; commission: number;
};

export async function staffPerformance(start: string, endExclusive: string, onlyUserId?: string): Promise<StaffPerformance[]> {
  const rows = await sql`
    WITH o AS (
      SELECT t.staff_id,
        count(*)::int confirmed,
        count(*) FILTER (WHERE t.order_status = 'delivered')::int delivered,
        count(*) FILTER (WHERE COALESCE(t.order_status, 'confirmed') = 'confirmed')::int pending,
        count(*) FILTER (WHERE t.order_status IN ('returned', 'cancelled'))::int returned,
        COALESCE(sum(${commissionSql()}), 0)::bigint commission
      FROM transactions t LEFT JOIN users su ON su.id = t.staff_id
      WHERE t.deleted_at IS NULL AND t.staff_id IS NOT NULL AND t.date >= ${start} AND t.date < ${endExclusive}
      GROUP BY t.staff_id
    ), c AS (
      SELECT user_id, sum(calls)::int calls FROM call_logs
      WHERE date >= ${start} AND date < ${endExclusive} GROUP BY user_id
    )
    SELECT u.id, u.name, u.role, u.active, u.commission_type, u.commission_rate,
      COALESCE(c.calls, 0) calls, COALESCE(o.confirmed, 0) confirmed, COALESCE(o.delivered, 0) delivered,
      COALESCE(o.pending, 0) pending, COALESCE(o.returned, 0) returned, COALESCE(o.commission, 0)::bigint commission
    FROM users u LEFT JOIN o ON o.staff_id = u.id LEFT JOIN c ON c.user_id = u.id
    WHERE ((u.active AND u.role IN ('admin', 'staff')) OR o.staff_id IS NOT NULL OR c.user_id IS NOT NULL)
      ${onlyUserId ? sql`AND u.id = ${onlyUserId}` : sql``}
    ORDER BY u.name`;
  return rows as unknown as StaffPerformance[];
}

export type DailyPerformance = {date: string; calls: number | null; confirmed: number; delivered: number; returned: number; commission: number};

/** One staff member, one row per day that has a call log entry or an order. */
export async function dailyPerformance(userId: string, start: string, endExclusive: string): Promise<DailyPerformance[]> {
  const rows = await sql`
    WITH o AS (
      SELECT t.date, count(*)::int confirmed,
        count(*) FILTER (WHERE t.order_status = 'delivered')::int delivered,
        count(*) FILTER (WHERE t.order_status IN ('returned', 'cancelled'))::int returned,
        COALESCE(sum(${commissionSql()}), 0)::bigint commission
      FROM transactions t LEFT JOIN users su ON su.id = t.staff_id
      WHERE t.deleted_at IS NULL AND t.staff_id = ${userId} AND t.date >= ${start} AND t.date < ${endExclusive}
      GROUP BY t.date
    ), c AS (
      SELECT date, sum(calls)::int calls FROM call_logs
      WHERE user_id = ${userId} AND date >= ${start} AND date < ${endExclusive} GROUP BY date
    )
    SELECT COALESCE(o.date, c.date)::text date, c.calls, COALESCE(o.confirmed, 0) confirmed,
      COALESCE(o.delivered, 0) delivered, COALESCE(o.returned, 0) returned, COALESCE(o.commission, 0)::bigint commission
    FROM o FULL OUTER JOIN c ON c.date = o.date
    ORDER BY 1`;
  return rows as unknown as DailyPerformance[];
}

/** Total delivery commission per staff for the period, used by salary and reports. */
export async function commissionTotal(start: string, endExclusive: string, shopId?: string) {
  const [row] = await sql`
    SELECT COALESCE(sum(${commissionSql()}), 0)::bigint commission
    FROM transactions t LEFT JOIN users su ON su.id = t.staff_id
    WHERE t.deleted_at IS NULL AND t.date >= ${start} AND t.date < ${endExclusive}
      ${shopId ? sql`AND t.shop_id = ${shopId}` : sql``}`;
  return Number(row.commission);
}

export function canManageRates(user: User) {
  return user.role === 'owner' || (user.role === 'admin' && user.permissions.manage_staff === true);
}

/** Sets a staff member's commission rate. Takes effect for orders delivered from now on. */
export async function saveCommissionRate(actor: User, fd: FormData) {
  if (!canManageRates(actor)) throw Error('অনুমতি নেই');
  const id = String(fd.get('user_id') || '');
  const type = fd.get('commission_type') === 'percent' ? 'percent' : 'fixed';
  const rate = money(fd.get('commission_rate') || '0');
  if (type === 'percent' && rate > 10000) throw Error('শতকরা হার ১০০% এর বেশি হতে পারে না');
  const [old] = await sql`SELECT id, name, commission_type, commission_rate FROM users WHERE id = ${id}`;
  if (!old) throw Error('স্টাফ পাওয়া যায়নি');
  const [row] = await sql`UPDATE users SET commission_type = ${type}, commission_rate = ${rate} WHERE id = ${id}
    RETURNING id, name, commission_type, commission_rate`;
  await audit(actor.id, 'update_commission_rate', 'user', id, old, row);
}
