import {sql} from './db';
import {monthBounds} from './domain';
import {statusSql} from './order-status';
import {staffPerformance} from './performance';

export type PayRow = {
  id: string; name: string; role: string; job_title: string; joined_on: string | null; monthly_salary: number;
  base: number; bonus: number; deduction: number; advance: number; net: number; commission: number; payable: number; delivered: number;
  present: number; leave: number; absent: number; weekend: number; saved: boolean; paid: boolean; paid_on: string | null; notes: string;
  comments: {id: string; author: string; message: string; date: string}[];
};

/** Net pay = basic + bonus - deduction - advance. Delivery commission is added on top. */
export async function payroll(month: string): Promise<PayRow[]> {
  const {start, end} = monthBounds(month);
  const people = await sql`
    SELECT u.id, u.name, u.role, u.job_title, u.joined_on::text joined_on, u.monthly_salary, s.id salary_id, s.amount, s.bonus,
      s.deduction, s.advance, s.paid, s.paid_on::text paid_on, s.notes
    FROM users u LEFT JOIN salaries s ON s.user_id = u.id AND s.month = ${start}
    WHERE (u.active AND u.role IN ('admin', 'staff')) OR s.id IS NOT NULL
      OR EXISTS (SELECT 1 FROM transactions t WHERE t.staff_id = u.id AND ${statusSql()} = 'delivered' AND t.deleted_at IS NULL AND t.date >= ${start} AND t.date < ${end})
    ORDER BY u.name`;
  const att = await sql`SELECT user_id, status, count(*)::int n FROM attendance WHERE date >= ${start} AND date < ${end} GROUP BY user_id, status`;
  const comments = await sql`
    SELECT id, user_id, author, message, (created_at AT TIME ZONE 'Asia/Dhaka')::date::text date
    FROM salary_comments WHERE month = ${start} ORDER BY created_at DESC`;
  const perf = new Map((await staffPerformance(start, end)).map(p => [p.id, p]));
  return people.map((p: any) => {
    const days = (status: string) => Number(att.find((a: any) => a.user_id === p.id && a.status === status)?.n ?? 0);
    const base = Number(p.amount ?? p.monthly_salary), bonus = Number(p.bonus ?? 0), deduction = Number(p.deduction ?? 0), advance = Number(p.advance ?? 0);
    const net = base + bonus - deduction - advance, commission = Number(perf.get(p.id)?.commission ?? 0);
    return {
      id: p.id, name: p.name, role: p.role, job_title: p.job_title, joined_on: p.joined_on, monthly_salary: Number(p.monthly_salary),
      base, bonus, deduction, advance, net, commission, payable: net + commission, delivered: Number(perf.get(p.id)?.delivered ?? 0),
      present: days('present'), leave: days('leave'), absent: days('absent'), weekend: days('weekend'),
      saved: !!p.salary_id, paid: !!p.paid, paid_on: p.paid_on, notes: p.notes ?? '',
      comments: comments.filter((c: any) => c.user_id === p.id) as any,
    };
  });
}
