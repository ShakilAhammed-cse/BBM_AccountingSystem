import {sql} from './db';
import {money, type User} from './domain';
import {audit} from './audit';
import {commissionSql, countedSql, statusSql} from './order-status';

const CONFIRMED = () => sql`count(*) FILTER (WHERE ${statusSql()} <> 'pending')::int`;

/**
 * "Confirmed orders" = every order the staff took in the period except those still
 * Pending, so Confirmed = Delivered + Returned/Cancelled + on the way.
 * Orders are counted on their order date. A number typed in the call entry replaces
 * the count for that person and day.
 */
export type StaffPerformance = {
  id: string; name: string; role: string; active: boolean;
  commission_type: string; commission_rate: number;
  job_title: string; phone: string;
  calls: number; dollar_cost: number; confirmed: number; delivered: number; pending: number; returned: number; commission: number; revenue: number;
};

export async function staffPerformance(start: string, endExclusive: string, onlyUserId?: string): Promise<StaffPerformance[]> {
  const rows = await sql`
    WITH o AS (
      SELECT t.staff_id,
        count(*) FILTER (WHERE ${statusSql()} = 'delivered')::int delivered,
        count(*) FILTER (WHERE ${statusSql()} = 'pending')::int pending,
        COALESCE(sum(t.sale) FILTER (WHERE ${countedSql()}), 0)::bigint revenue,
        count(*) FILTER (WHERE ${statusSql()} IN ('returned', 'cancelled'))::int returned,
        COALESCE(sum(${commissionSql()}), 0)::bigint commission
      FROM transactions t LEFT JOIN users su ON su.id = t.staff_id
      WHERE t.deleted_at IS NULL AND t.staff_id IS NOT NULL AND t.date >= ${start} AND t.date < ${endExclusive}
      GROUP BY t.staff_id
    ), c AS (
      SELECT user_id, sum(calls)::int calls, sum(dollar_cost)::bigint dollar_cost FROM call_logs
      WHERE date >= ${start} AND date < ${endExclusive} GROUP BY user_id
    ), od AS (
      SELECT t.staff_id, t.date, ${CONFIRMED()} n FROM transactions t
      WHERE t.deleted_at IS NULL AND t.staff_id IS NOT NULL AND t.date >= ${start} AND t.date < ${endExclusive}
      GROUP BY t.staff_id, t.date
    ), cd AS (
      SELECT user_id, date, confirmed_orders n FROM call_logs WHERE date >= ${start} AND date < ${endExclusive}
    ), f AS (
      SELECT COALESCE(cd.user_id, od.staff_id) user_id, sum(COALESCE(cd.n, od.n, 0))::int confirmed
      FROM od FULL OUTER JOIN cd ON cd.user_id = od.staff_id AND cd.date = od.date GROUP BY 1
    )
    SELECT u.id, u.name, u.role, u.active, u.commission_type, u.commission_rate, u.job_title, u.phone,
      COALESCE(c.calls, 0) calls, COALESCE(c.dollar_cost, 0)::bigint dollar_cost, COALESCE(f.confirmed, 0) confirmed, COALESCE(o.delivered, 0) delivered,
      COALESCE(o.pending, 0) pending, COALESCE(o.returned, 0) returned, COALESCE(o.commission, 0)::bigint commission, COALESCE(o.revenue, 0)::bigint revenue
    FROM users u LEFT JOIN o ON o.staff_id = u.id LEFT JOIN c ON c.user_id = u.id LEFT JOIN f ON f.user_id = u.id
    WHERE ((u.active AND u.role IN ('admin', 'staff')) OR o.staff_id IS NOT NULL OR c.user_id IS NOT NULL)
      ${onlyUserId ? sql`AND u.id = ${onlyUserId}` : sql``}
    ORDER BY u.name`;
  return rows as unknown as StaffPerformance[];
}

export type DailyPerformance = {date: string; calls: number | null; dollar_cost: number | null; confirmed: number; delivered: number; returned: number; commission: number};

/** One staff member, one row per day that has a call log entry or an order. */
export async function dailyPerformance(userId: string, start: string, endExclusive: string): Promise<DailyPerformance[]> {
  const rows = await sql`
    WITH o AS (
      SELECT t.date, ${CONFIRMED()} confirmed,
        count(*) FILTER (WHERE ${statusSql()} = 'delivered')::int delivered,
        count(*) FILTER (WHERE ${statusSql()} IN ('returned', 'cancelled'))::int returned,
        COALESCE(sum(${commissionSql()}), 0)::bigint commission
      FROM transactions t LEFT JOIN users su ON su.id = t.staff_id
      WHERE t.deleted_at IS NULL AND t.staff_id = ${userId} AND t.date >= ${start} AND t.date < ${endExclusive}
      GROUP BY t.date
    ), c AS (
      SELECT date, sum(calls)::int calls, sum(dollar_cost)::bigint dollar_cost, sum(confirmed_orders)::int typed FROM call_logs
      WHERE user_id = ${userId} AND date >= ${start} AND date < ${endExclusive} GROUP BY date
    )
    SELECT COALESCE(o.date, c.date)::text date, c.calls, c.dollar_cost, COALESCE(c.typed, o.confirmed, 0) confirmed,
      COALESCE(o.delivered, 0) delivered, COALESCE(o.returned, 0) returned, COALESCE(o.commission, 0)::bigint commission
    FROM o FULL OUTER JOIN c ON c.date = o.date
    ORDER BY 1`;
  return rows as unknown as DailyPerformance[];
}

export type StaffDay = {date: string; user_id: string; name: string; calls: number; dollar_cost: number; confirmed: number; delivered: number; commission: number; revenue: number};

/** Every staff member's activity per day, newest day first. */
export async function staffDays(start: string, endExclusive: string, onlyUserId?: string): Promise<StaffDay[]> {
  const rows = await sql`
    WITH o AS (
      SELECT t.date, t.staff_id user_id, ${CONFIRMED()} confirmed,
        count(*) FILTER (WHERE ${statusSql()} = 'delivered')::int delivered,
        COALESCE(sum(${commissionSql()}), 0)::bigint commission,
        COALESCE(sum(t.sale) FILTER (WHERE ${countedSql()}), 0)::bigint revenue
      FROM transactions t LEFT JOIN users su ON su.id = t.staff_id
      WHERE t.deleted_at IS NULL AND t.staff_id IS NOT NULL AND t.date >= ${start} AND t.date < ${endExclusive}
      GROUP BY t.date, t.staff_id
    ), c AS (
      SELECT date, user_id, calls, dollar_cost, confirmed_orders FROM call_logs WHERE date >= ${start} AND date < ${endExclusive}
    )
    SELECT COALESCE(o.date, c.date)::text date, u.id user_id, u.name, COALESCE(c.calls, 0) calls, COALESCE(c.dollar_cost, 0)::bigint dollar_cost,
      COALESCE(c.confirmed_orders, o.confirmed, 0) confirmed, COALESCE(o.delivered, 0) delivered,
      COALESCE(o.commission, 0)::bigint commission, COALESCE(o.revenue, 0)::bigint revenue
    FROM o FULL OUTER JOIN c ON c.date = o.date AND c.user_id = o.user_id
    JOIN users u ON u.id = COALESCE(o.user_id, c.user_id)
    ${onlyUserId ? sql`WHERE u.id = ${onlyUserId}` : sql``}
    ORDER BY 1 DESC, u.name`;
  return rows as unknown as StaffDay[];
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
