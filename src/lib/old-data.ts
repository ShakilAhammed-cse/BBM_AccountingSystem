// Clearing old accounts up to a date, and putting them back. Owner only. Server only.
import {sql} from './db';
import {shortDate, today, validDate, type User} from './domain';
import {STATUS_LABEL, effectiveStatus} from './order-meta';
import {statusSql, type Query} from './order-status';
import {idParam} from './pages';
import {payroll} from './payroll';
import {CONDITIONS} from './returns';

export const CONFIRM_WORDS = 'confirm delete';
export const COUNT_LABELS = {
  orders: 'অর্ডার (বিক্রয়, ক্রয়, কমিশনসহ)', expenses: 'খরচ ও সরাসরি বিক্রয় এন্ট্রি', cash_days: 'নগদ ক্যাশের দিন', cash_entries: 'ক্যাশ লেনদেন', calls: 'কল এন্ট্রি (ডলার কস্টসহ)',
  attendance: 'হাজিরা', salaries: 'মাসিক বেতন', comments: 'বেতনের মন্তব্য', targets: 'মাসের টার্গেট', memos: 'মেমো',
} as const;
export type Counts = Record<keyof typeof COUNT_LABELS, number>;
const total = (c: Counts) => Object.values(c).reduce((a, b) => a + b, 0);

/** What goes, per table. `t` is the row. A month goes only when it is over by then. */
const RULES = (upto: string, keepOpen: boolean) => {
  const day = sql`t.date <= ${upto}`, month = sql`(t.month + interval '1 month')::date <= ${upto}::date + 1`;
  const orders = sql`t.deleted_at IS NULL AND ${day} ${keepOpen ? sql`AND ${statusSql()} NOT IN ('pending', 'confirmed', 'shipped')` : sql``}`;
  return {
    orders, expenses: sql`t.deleted_at IS NULL AND ${day}`, cash_days: day, cash_entries: sql`t.deleted_at IS NULL AND ${day}`, calls: day, attendance: day,
    // Pay handed out after that date is a cost of the new accounts.
    salaries: sql`${month} AND (NOT t.paid OR COALESCE(t.paid_on, t.month) <= ${upto})`, comments: month, targets: month,
    // A memo stays while an order or entry that stays still uses it.
    memos: sql`t.deleted_at IS NULL AND ${day} AND NOT EXISTS (SELECT 1 FROM memo_links l LEFT JOIN expenses e ON e.id = l.expense_id
      WHERE l.memo_id = t.id AND ((e.deleted_at IS NULL AND e.date > ${upto}) OR EXISTS (SELECT 1 FROM transactions o WHERE o.id = l.transaction_id AND o.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = o.id AND ${orders}))))`,
  };
};
const TABLES = {
  orders: 'transactions', expenses: 'expenses', cash_days: 'cash_days', cash_entries: 'cash_entries', calls: 'call_logs', attendance: 'attendance',
  salaries: 'salaries', comments: 'salary_comments', targets: 'staff_targets', memos: 'memos',
} as const satisfies Record<keyof Counts, string>;
/** These have deleted_at: the row is hidden, so parcels, returns and memo pictures stay with it. */
const HIDDEN = new Set<string>(['transactions', 'expenses', 'cash_entries', 'memos']);
const KEYS = Object.keys(TABLES) as (keyof Counts)[];

async function count(db: Query, upto: string, keepOpen: boolean): Promise<Counts> {
  const rule = RULES(upto, keepOpen), out = {} as Counts;
  for (const k of KEYS) out[k] = Number((await db`SELECT count(*)::int n FROM ${sql(TABLES[k])} t WHERE ${rule[k]}`)[0].n);
  return out;
}

export function cutoff(raw: unknown) {
  const upto = validDate(raw);
  if (upto > today()) throw Error('আগামী দিনের তারিখ দেওয়া যাবে না');
  return upto;
}

/** Everything the owner should see before deciding. */
export async function previewOldData(upto: string, keepOpen: boolean) {
  const counts = await count(sql, upto, keepOpen), rule = RULES(upto, keepOpen);
  const [money] = await sql`SELECT COALESCE(sum(t.sale) FILTER (WHERE ${statusSql()} IN ('confirmed', 'shipped', 'delivered')), 0)::bigint sale FROM transactions t WHERE ${rule.orders}`;
  const open = (await sql`SELECT ${statusSql()} status, count(*)::int n FROM transactions t WHERE t.deleted_at IS NULL AND t.date <= ${upto} AND ${statusSql()} IN ('pending', 'confirmed', 'shipped') GROUP BY 1`)
    .map((r: any) => ({label: STATUS_LABEL[effectiveStatus(r.status)], n: Number(r.n)}));
  // The last month touched: its commission comes from its orders, so pay must be settled first.
  const month = upto.slice(0, 7), unpaid = counts.orders ? (await payroll(month)).filter(p => !p.paid && p.payable > 0).map(p => ({name: p.name, payable: p.payable})) : [];
  return {counts, total: total(counts), sale: Number(money.sale), open, month, unpaid};
}
/** Ties the button to the numbers on the screen. */
export const seenKey = (c: Counts) => KEYS.map(k => c[k]).join('-');

export async function clearOldData(user: User, fd: FormData) {
  if (user.role !== 'owner') throw Error('শুধু মালিক এই কাজ করতে পারেন');
  const upto = cutoff(fd.get('upto')), keepOpen = fd.get('open') !== 'delete';
  if (fd.get('saved') !== 'on') throw Error('আগে এক্সেল ফাইল নামিয়ে খুলে দেখুন, তারপর টিক দিন');
  if (String(fd.get('confirm') ?? '').trim().toLowerCase().replace(/\s+/g, ' ') !== CONFIRM_WORDS) throw Error(`মুছতে হলে ঘরে ঠিক এভাবে লিখুন: ${CONFIRM_WORDS}`);
  return sql.begin(async t => {
    const db = t as unknown as Query;
    await db`SELECT pg_advisory_xact_lock(hashtext('old-data'))`;
    const counts = await count(db, upto, keepOpen), rule = RULES(upto, keepOpen);
    if (!total(counts)) throw Error('এই তারিখ পর্যন্ত মোছার মতো কোনো হিসাব নেই');
    if (seenKey(counts) !== fd.get('seen')) throw Error('এর মধ্যে হিসাবে বদল হয়েছে। পাতাটি রিফ্রেশ করে নতুন সংখ্যা দেখে আবার করুন, কিছুই মোছা হয়নি');
    const [reset] = await db`INSERT INTO data_resets(upto, counts, created_by) VALUES (${upto}, ${sql.json(counts)}, ${user.id}) RETURNING id`;
    // Memos first: their rule looks at the orders and entries that are still there.
    for (const k of ['memos', ...KEYS.filter(x => x !== 'memos')] as (keyof Counts)[]) {
      const tbl = TABLES[k];
      const done = HIDDEN.has(tbl)
        ? await db`WITH x AS (UPDATE ${sql(tbl)} t SET deleted_at = now() WHERE ${rule[k]} RETURNING t.id)
            INSERT INTO data_reset_rows(reset_id, tbl, data) SELECT ${reset.id}, ${tbl}, jsonb_build_object('id', x.id) FROM x RETURNING 1`
        : await db`WITH x AS (DELETE FROM ${sql(tbl)} t WHERE ${rule[k]} RETURNING to_jsonb(t) j)
            INSERT INTO data_reset_rows(reset_id, tbl, data, user_id, by_id) SELECT ${reset.id}, ${tbl}, x.j, (x.j->>'user_id')::uuid, COALESCE(x.j->>'created_by', x.j->>'updated_by')::uuid FROM x RETURNING 1`;
      // Any difference undoes everything.
      if (done.length !== counts[k]) throw Error('সব এন্ট্রি মেলেনি, তাই কিছুই মোছা হয়নি। আবার চেষ্টা করুন');
    }
    await db`INSERT INTO audit_logs(actor, action, entity, entity_id, after_data) VALUES (${user.id}, 'clear', 'old_data', ${reset.id}, ${sql.json({upto, keepOpen, ...counts})})`;
    return `${shortDate(upto)} পর্যন্ত ${total(counts)}টি এন্ট্রি মুছে ফেলা হয়েছে`;
  });
}

export async function listResets() {
  return (await sql`SELECT r.id, r.upto::text upto, r.counts, r.created_at, r.restored_at, u.name FROM data_resets r JOIN users u ON u.id = r.created_by ORDER BY r.created_at DESC`)
    .map((r: any) => ({id: r.id as string, upto: r.upto as string, total: total(r.counts), name: r.name as string, at: new Date(r.created_at) as Date, restored: !!r.restored_at}));
}

/** Puts one clearing back. Where the same day was typed again since, the newer one stays. */
export async function restoreOldData(user: User, rawId: string) {
  if (user.role !== 'owner') throw Error('শুধু মালিক এই কাজ করতে পারেন');
  const id = idParam(rawId);
  return sql.begin(async t => {
    const db = t as unknown as Query;
    const [reset] = id ? await db`SELECT upto::text upto, restored_at FROM data_resets WHERE id = ${id} FOR UPDATE` : [];
    if (!reset) throw Error('এই হিসাব পাওয়া যায়নি');
    if (reset.restored_at) throw Error('এই হিসাব আগেই ফিরিয়ে আনা হয়েছে');
    let back = 0;
    for (const tbl of Object.values(TABLES)) {
      const rows = sql`SELECT data FROM data_reset_rows WHERE reset_id = ${id} AND tbl = ${tbl}`;
      back += (HIDDEN.has(tbl)
        ? await db`UPDATE ${sql(tbl)} t SET deleted_at = NULL FROM (${rows}) r WHERE t.id = (r.data->>'id')::uuid AND t.deleted_at IS NOT NULL RETURNING 1`
        : await db`INSERT INTO ${sql(tbl)} SELECT (jsonb_populate_record(NULL::${sql(tbl)}, r.data)).* FROM (${rows}) r ON CONFLICT DO NOTHING RETURNING 1`).length;
    }
    const [{n}] = await db`SELECT count(*)::int n FROM data_reset_rows WHERE reset_id = ${id}`, skipped = Number(n) - back;
    await db`UPDATE data_resets SET restored_at = now(), restored_by = ${user.id} WHERE id = ${id}`;
    await db`INSERT INTO audit_logs(actor, action, entity, entity_id, after_data) VALUES (${user.id}, 'restore', 'old_data', ${id}, ${sql.json({back, skipped})})`;
    return `${shortDate(reset.upto)} পর্যন্ত ${back}টি এন্ট্রি ফিরে এসেছে${skipped ? `। ${skipped}টি আসেনি, কারণ একই দিনের নতুন এন্ট্রি আগে থেকেই আছে` : ''}`;
  });
}

export type Sheet = {name: string; cols: [title: string, width: number][]; rows: (string | number | null)[][]; money?: number[]};
/** Books the normal Excel report does not have, within the dates. `keys` are those of the picker; without them all are made. */
export async function extraSheets(f: {from?: string; to?: string; staff?: string; dollar: boolean}, keys?: string[]): Promise<Sheet[]> {
  const tk = (v: unknown) => (v == null ? null : Number(v) / 100), ATT: Record<string, string> = {present: 'উপস্থিত', leave: 'ছুটি', absent: 'অনুপস্থিত', weekend: 'সাপ্তাহিক ছুটি'};
  const dates = (col: string) => sql`${f.from ? sql`AND ${sql(col)} >= ${f.from}` : sql``} ${f.to ? sql`AND ${sql(col)} <= ${f.to}` : sql``}`;
  // Monthly rows are dated the first of the month: a range that starts inside a month still takes that month.
  const months = (col: string) => sql`${f.from ? sql`AND ${sql(col)} >= ${f.from.slice(0, 7) + '-01'}` : sql``} ${f.to ? sql`AND ${sql(col)} <= ${f.to}` : sql``}`;
  const one = f.staff ? sql`AND u.id = ${f.staff}` : sql``;
  const make: Record<string, () => Promise<Sheet>> = {
    cash: async () => ({name: 'নগদ ক্যাশ', cols: [['তারিখ', 13], ['দিনের শুরুতে (৳)', 18], ['গুনে পাওয়া (৳)', 18], ['মন্তব্য', 40]],
      rows: (await sql`SELECT date::text date, opening, counted, note FROM cash_days WHERE true ${dates('date')} ORDER BY cash_days.date`).map((d: any) => [d.date, tk(d.opening), tk(d.counted), d.note])}),
    cash_entries: async () => ({name: 'ক্যাশ লেনদেন', cols: [['তারিখ', 13], ['ধরন', 14], ['পরিমাণ (৳)', 16], ['কীসের টাকা', 40]],
      rows: (await sql`SELECT date::text date, direction, amount, title FROM cash_entries WHERE deleted_at IS NULL ${dates('date')} ORDER BY cash_entries.date, created_at`).map((e: any) => [e.date, e.direction === 'in' ? 'এসেছে' : 'বের হয়েছে', tk(e.amount), e.title])}),
    calls: async () => ({name: 'কল লগ', cols: [['তারিখ', 13], ['স্টাফ', 24], ['মোট কল', 12], ...(f.dollar ? [['ডলার কস্ট ($)', 16] as [string, number]] : []), ['কনফার্মড অর্ডার', 18]],
      rows: (await sql`SELECT c.date::text date, u.name, c.calls, c.dollar_cost, c.confirmed_orders FROM call_logs c JOIN users u ON u.id = c.user_id WHERE true ${dates('c.date')} ${one} ORDER BY c.date, u.name`)
        .map((c: any) => [c.date, c.name, Number(c.calls), ...(f.dollar ? [tk(c.dollar_cost)] : []), c.confirmed_orders == null ? null : Number(c.confirmed_orders)])}),
    attendance: async () => ({name: 'হাজিরা', cols: [['তারিখ', 13], ['স্টাফ', 24], ['অবস্থা', 16], ['মন্তব্য', 40]],
      rows: (await sql`SELECT a.date::text date, u.name, a.status, a.note FROM attendance a JOIN users u ON u.id = a.user_id WHERE true ${dates('a.date')} ${one} ORDER BY a.date, u.name`).map((a: any) => [a.date, a.name, ATT[a.status] ?? a.status, a.note])}),
    salaries: async () => ({name: 'সব মাসের বেতন', cols: [['মাস', 11], ['স্টাফ', 24], ['মূল বেতন', 14], ['বোনাস', 12], ['কর্তন', 12], ['অগ্রিম', 12], ['পরিশোধ', 14], ['পরিশোধের তারিখ', 18], ['মন্তব্য', 40]],
      rows: (await sql`SELECT to_char(s.month, 'YYYY-MM') AS month, u.name, s.amount, s.bonus, s.deduction, s.advance, s.paid, s.paid_on::text paid_on, s.notes FROM salaries s JOIN users u ON u.id = s.user_id WHERE true ${months('s.month')} ${one} ORDER BY s.month, u.name`)
        .map((s: any) => [s.month, s.name, tk(s.amount), tk(s.bonus), tk(s.deduction), tk(s.advance), s.paid ? 'পরিশোধিত' : 'বাকি', s.paid_on, s.notes])}),
    salary_notes: async () => ({name: 'বেতনের মন্তব্য', cols: [['মাস', 11], ['স্টাফ', 24], ['লিখেছেন', 20], ['মন্তব্য', 60]],
      rows: (await sql`SELECT to_char(c.month, 'YYYY-MM') AS month, u.name, c.author, c.message FROM salary_comments c JOIN users u ON u.id = c.user_id WHERE true ${months('c.month')} ${one} ORDER BY c.month, c.created_at`).map((c: any) => [c.month, c.name, c.author, c.message])}),
    targets: async () => ({name: 'টার্গেট', cols: [['মাস', 11], ['স্টাফ', 24], ['কল', 10], ['অর্ডার', 10], ['ডেলিভারি', 12]],
      rows: (await sql`SELECT to_char(g.month, 'YYYY-MM') AS month, u.name, g.calls, g.orders, g.deliveries FROM staff_targets g JOIN users u ON u.id = g.user_id WHERE true ${months('g.month')} ${one} ORDER BY g.month, u.name`).map((g: any) => [g.month, g.name, Number(g.calls), Number(g.orders), Number(g.deliveries)])}),
    returns: async () => ({name: 'রিটার্ন পণ্য', cols: [['অর্ডার', 12], ['পণ্য', 36], ['অবস্থা', 20], ['হাতে এসেছে', 14], ['মন্তব্য', 40]],
      rows: (await sql`SELECT t.order_no, t.product, r.condition, r.received_on::text received_on, r.note FROM order_returns r JOIN transactions t ON t.id = r.transaction_id WHERE t.deleted_at IS NULL ${dates('t.date')} ${f.staff ? sql`AND t.staff_id = ${f.staff}` : sql``} ORDER BY t.order_no`)
        .map((b: any) => [`#${b.order_no}`, b.product, CONDITIONS[b.condition as keyof typeof CONDITIONS], b.received_on, b.note])}),
    memos: async () => ({name: 'মেমো', cols: [['তারিখ', 13], ['মন্তব্য', 50], ['কোন অর্ডার / এন্ট্রি', 40]],
      rows: (await sql`SELECT m.date::text date, m.note, string_agg(COALESCE('#' || t.order_no, 'E' || e.entry_no), ', ') used FROM memos m LEFT JOIN memo_links l ON l.memo_id = m.id LEFT JOIN transactions t ON t.id = l.transaction_id LEFT JOIN expenses e ON e.id = l.expense_id
        WHERE m.deleted_at IS NULL ${dates('m.date')} GROUP BY m.id ORDER BY m.date`).map((m: any) => [m.date, m.note, m.used])}),
  };
  const out: Sheet[] = [];
  for (const k of Object.keys(make)) if (!keys || keys.includes(k)) out.push(await make[k]());
  return out;
}
