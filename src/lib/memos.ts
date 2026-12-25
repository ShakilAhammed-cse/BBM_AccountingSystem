import {audit} from './audit';
import {sql} from './db';
import {today, validDate, type User} from './domain';
import {canDeleteEntries} from './entries';
import {MAX_PHOTO, MAX_THUMB, isMemoKind, linkNumbers, linkedTo, type MemoKind} from './memo-meta';
import type {Query} from './order-status';
import {idParam} from './pages';

export type MemoLink = {id: string; type: 'order' | 'entry'; no: number; text: string; amount: number};
export type Memo = {id: string; kind: MemoKind; date: string; note: string; by: string; links: MemoLink[]};
type MemoFilter = {kind?: string; order?: string; entry?: string; from?: string; to?: string; search?: string; unlinked?: boolean};

export async function listMemos(f: MemoFilter = {}): Promise<Memo[]> {
  const rows = await sql`
    SELECT m.id, m.kind, m.date::text date, m.note, u.name AS by, COALESCE(json_agg(json_build_object(
        'id', COALESCE(t.id, e.id), 'type', CASE WHEN t.id IS NULL THEN 'entry' ELSE 'order' END, 'no', COALESCE(t.order_no, e.entry_no),
        'text', CASE WHEN t.id IS NULL THEN concat_ws(' — ', NULLIF(e.category, ''), NULLIF(e.title, '')) ELSE concat_ws(' — ', NULLIF(t.product, ''), NULLIF(t.customer, '')) END,
        'amount', CASE m.kind WHEN 'purchase' THEN t.purchase WHEN 'extra' THEN t.extra - t.courier_fee - t.other_cost WHEN 'other' THEN t.other_cost ELSE e.amount END
      ) ORDER BY l.id) FILTER (WHERE l.id IS NOT NULL), '[]') links
    FROM memos m JOIN users u ON u.id = m.created_by LEFT JOIN memo_links l ON l.memo_id = m.id
      LEFT JOIN transactions t ON t.id = l.transaction_id LEFT JOIN expenses e ON e.id = l.expense_id
    WHERE m.deleted_at IS NULL ${f.kind ? sql`AND m.kind = ${f.kind}` : sql``}
      ${f.from ? sql`AND m.date >= ${f.from}` : sql``} ${f.to ? sql`AND m.date <= ${f.to}` : sql``}
      ${f.order ? sql`AND EXISTS (SELECT 1 FROM memo_links x WHERE x.memo_id = m.id AND x.transaction_id = ${f.order})` : sql``}
      ${f.entry ? sql`AND EXISTS (SELECT 1 FROM memo_links x WHERE x.memo_id = m.id AND x.expense_id = ${f.entry})` : sql``}
    GROUP BY m.id, u.name ORDER BY m.date DESC, m.created_at DESC`;
  const key = (f.search ?? '').toLowerCase();
  return (rows as unknown as Memo[]).filter(m => (!f.unlinked || (!m.links.length && m.kind !== 'general'))
    && (!key || `${m.note} ${m.links.map(l => `${l.type === 'order' ? '#' : 'E'}${l.no} ${l.text}`).join(' ')}`.toLowerCase().includes(key)));
}

/** Amounts that have a memo, as "kind:id of the order or entry". */
export async function memoKeys(): Promise<Set<string>> {
  return new Set((await sql`SELECT DISTINCT m.kind, COALESCE(l.transaction_id, l.expense_id) id FROM memos m JOIN memo_links l ON l.memo_id = m.id WHERE m.deleted_at IS NULL`).map((r: any) => `${r.kind}:${r.id}`));
}

/** The amount a page of photos belongs to. */
export async function memoTarget(kind: MemoKind, id: string): Promise<MemoLink | null> {
  const to = id ? linkedTo(kind) : null;
  if (!to) return null;
  const [r] = to === 'order'
    ? await sql`SELECT id, order_no::int AS no, concat_ws(' — ', NULLIF(product, ''), NULLIF(customer, '')) AS text, CASE ${kind} WHEN 'purchase' THEN purchase WHEN 'extra' THEN extra - courier_fee - other_cost ELSE other_cost END amount FROM transactions WHERE id = ${id} AND deleted_at IS NULL`
    : await sql`SELECT id, entry_no::int AS no, concat_ws(' — ', NULLIF(category, ''), NULLIF(title, '')) AS text, amount FROM expenses WHERE id = ${id} AND deleted_at IS NULL`;
  return r ? {id: r.id, type: to, no: Number(r.no), text: r.text, amount: Number(r.amount)} : null;
}

function details(user: User, fd: FormData) {
  if (user.role === 'staff') throw Error('অনুমতি নেই');
  const text = (k: string) => String(fd.get(k) ?? '').trim(), kind = text('kind');
  if (!isMemoKind(kind)) throw Error('কীসের মেমো বেছে দিন');
  return {kind, date: text('date') ? validDate(text('date')) : today(), note: text('note').slice(0, 300), numbers: linkedTo(kind) ? linkNumbers(text('links')) : []};
}
/** Ids behind the typed numbers. One wrong number stops the save, so a memo never lands on the wrong order. */
async function targets(kind: MemoKind, numbers: number[]) {
  if (!numbers.length) return [];
  const order = linkedTo(kind) === 'order';
  const rows = order ? await sql`SELECT id, order_no::int AS no FROM transactions WHERE deleted_at IS NULL AND order_no IN ${sql(numbers)}`
    : await sql`SELECT id, entry_no::int AS no FROM expenses WHERE deleted_at IS NULL AND type IN ('expense', 'purchase') AND entry_no IN ${sql(numbers)}`;
  const missing = numbers.filter(n => !rows.some((r: any) => Number(r.no) === n));
  if (missing.length) throw Error(order ? `এই নম্বরে কোনো অর্ডার নেই: ${missing.map(n => `#${n}`).join(', ')}` : `খরচ খাতায় এই এন্ট্রি নেই: ${missing.map(n => `E${n}`).join(', ')}`);
  return rows.map((r: any) => r.id as string);
}
async function link(db: Query, memo: string, kind: MemoKind, ids: string[]) {
  for (const id of ids) {
    if (linkedTo(kind) === 'order') await db`INSERT INTO memo_links(memo_id, transaction_id) VALUES (${memo}, ${id})`;
    else await db`INSERT INTO memo_links(memo_id, expense_id) VALUES (${memo}, ${id})`;
  }
}
async function picture(v: FormDataEntryValue | null, max: number) {
  if (!(v instanceof File) || !v.size) throw Error('ছবি পাওয়া যায়নি, আবার বেছে দিন');
  if (v.size > max) throw Error('ছবিটি বেশি বড়');
  const data = Buffer.from(await v.arrayBuffer());
  if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw Error('এটি ছবির ফাইল নয়');
  return data;
}

/** Saves one photo as a memo. The browser has already made it a small JPEG. */
export async function createMemo(user: User, fd: FormData) {
  const d = details(user, fd), ids = await targets(d.kind, d.numbers);
  const photo = await picture(fd.get('photo'), MAX_PHOTO), thumb = await picture(fd.get('thumb'), MAX_THUMB);
  return sql.begin(async t => {
    const db = t as unknown as Query;
    const [memo] = await db`INSERT INTO memos(kind, date, note, created_by) VALUES (${d.kind}, ${d.date}, ${d.note}, ${user.id}) RETURNING *`;
    await db`INSERT INTO memo_photos(memo_id, photo, thumb) VALUES (${memo.id}, ${photo}, ${thumb})`;
    await link(db, memo.id, d.kind, ids);
    await db`INSERT INTO audit_logs(actor, action, entity, entity_id, after_data) VALUES (${user.id}, 'create', 'memo', ${memo.id}, ${sql.json({...memo, links: ids} as never)})`;
    return memo.id as string;
  });
}

/** Changes what a memo is about. The photo itself stays. */
export async function updateMemo(user: User, fd: FormData) {
  const d = details(user, fd), ids = await targets(d.kind, d.numbers), id = idParam(String(fd.get('id') ?? ''));
  await sql.begin(async t => {
    const db = t as unknown as Query;
    const [old] = id ? await db`SELECT * FROM memos WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE` : [];
    if (!old) throw Error('মেমো পাওয়া যায়নি');
    const before = (await db`SELECT COALESCE(transaction_id, expense_id) id FROM memo_links WHERE memo_id = ${id}`).map(r => r.id);
    const [row] = await db`UPDATE memos SET kind = ${d.kind}, date = ${d.date}, note = ${d.note} WHERE id = ${id} RETURNING *`;
    await db`DELETE FROM memo_links WHERE memo_id = ${id}`;
    await link(db, id, d.kind, ids);
    await db`INSERT INTO audit_logs(actor, action, entity, entity_id, before_data, after_data) VALUES (${user.id}, 'update', 'memo', ${id}, ${sql.json({...old, links: before} as never)}, ${sql.json({...row, links: ids} as never)})`;
  });
}

/** Hides a memo. The photo stays in the database. */
export async function deleteMemo(user: User, rawId: string) {
  if (!canDeleteEntries(user)) throw Error('অনুমতি নেই');
  const id = idParam(rawId), [row] = id ? await sql`UPDATE memos SET deleted_at = now() WHERE id = ${id} AND deleted_at IS NULL RETURNING *` : [];
  if (!row) throw Error('মেমো পাওয়া যায়নি');
  await audit(user.id, 'delete', 'memo', id, row);
}

export async function memoPhoto(rawId: string, small: boolean): Promise<Buffer | null> {
  const id = idParam(rawId);
  if (!id) return null;
  const [row] = await sql`SELECT ${small ? sql`p.thumb` : sql`p.photo`} AS data FROM memo_photos p JOIN memos m ON m.id = p.memo_id WHERE m.id = ${id} AND m.deleted_at IS NULL`;
  return row?.data ?? null;
}
