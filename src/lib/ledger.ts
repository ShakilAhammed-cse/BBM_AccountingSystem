import {sql} from './db';
import {effectiveStatus, isCounted, type OrderStatus} from './order-meta';
import {commissionSql, statusSql} from './order-status';
import type {TxnType} from './format';
import type {MemoKind} from './memo-meta';
import {codAmount, parcelEnded} from './pathao-meta';
import type {User} from './domain';

export type Filter = {
  from?: string; to?: string; shop?: string; staff?: string;
  /** Sub-shop. Only orders belong to one: typed entries and salaries are left out. */
  sub?: string;
  /** Limits rows to orders this user entered or sold. */
  mine?: string;
  id?: string;
  orderNo?: number; search?: string; product?: string; status?: string; limit?: number;
};

export type Order = {
  id: string; order_no: number; date: string; customer: string; phone: string; address: string; product: string;
  quantity: number | null; unit_price: number | null; purchase: number; extra: number; sale: number; delivery_charge: number;
  courier: string; courier_fee: number; other_cost: number; cod: number; advance: number; notes: string; status: OrderStatus; delivered_on: string | null;
  commission: number; net: number; staff_id: string | null; seller: string | null; shop_id: string | null; shop: string;
  consignment_id: string | null; parcel_status: string | null; parcel_state: string | null; parcel_account: string | null; parcel_origin: string | null; subcategory: string | null;
  /** COD fee inside `courier_fee`; 0 when the fee was typed by hand. */
  cod_fee: number;
  /** In the accounts: not pending, returned or cancelled. */
  counted: boolean;
};

export async function listOrders(f: Filter = {}): Promise<Order[]> {
  const like = (v: string) => `%${v}%`;
  const rows = await sql`
    SELECT t.id, t.order_no, t.date::text date, t.customer, t.phone, t.address, t.product, t.quantity, t.unit_price,
      t.purchase, t.extra, t.sale, t.profit, t.delivery_charge, t.courier, t.courier_fee, t.other_cost, t.cod_amount, t.advance, t.notes,
      t.order_status, t.delivered_on::text delivered_on, t.staff_id, t.shop_id,
      ${commissionSql()}::bigint commission, su.name seller, COALESCE(s.name, 'Unassigned') shop,
      COALESCE(p.consignment_id, NULLIF(t.consignment_no, '')) consignment_id, p.status parcel_status, p.state parcel_state, p.account parcel_account, p.origin parcel_origin,
      CASE WHEN p.delivery_fee + p.cod_fee = t.courier_fee THEN p.cod_fee ELSE 0 END cod_fee, sc.name subcategory
    FROM transactions t LEFT JOIN users su ON su.id = t.staff_id LEFT JOIN shops s ON s.id = t.shop_id
      LEFT JOIN parcels p ON p.transaction_id = t.id LEFT JOIN shop_subcategories sc ON sc.id = t.subcategory_id
    WHERE t.deleted_at IS NULL
      ${f.mine ? sql`AND (t.created_by = ${f.mine} OR t.staff_id = ${f.mine})` : sql``}
      ${f.id ? sql`AND t.id = ${f.id}` : sql``}
      ${f.from ? sql`AND t.date >= ${f.from}` : sql``} ${f.to ? sql`AND t.date <= ${f.to}` : sql``}
      ${f.shop ? sql`AND t.shop_id = ${f.shop}` : sql``}
      ${f.sub ? sql`AND t.subcategory_id = ${f.sub}` : sql``}
      ${f.staff ? (f.staff === 'none' ? sql`AND t.staff_id IS NULL` : sql`AND t.staff_id = ${f.staff}`) : sql``}
      ${f.orderNo ? sql`AND t.order_no = ${f.orderNo}` : sql``}
      ${f.search ? sql`AND (t.customer ILIKE ${like(f.search)} OR t.phone ILIKE ${like(f.search)} OR p.consignment_id ILIKE ${like(f.search)} OR t.consignment_no ILIKE ${like(f.search)})` : sql``}
      ${f.product ? sql`AND t.product ILIKE ${like(f.product)}` : sql``}
      ${f.status ? sql`AND ${statusSql()} = ${f.status}` : sql``}
    ORDER BY t.date DESC, t.created_at DESC ${f.limit ? sql`LIMIT ${f.limit}` : sql``}`;
  return rows.map((r: any) => {
    const status = effectiveStatus(r.order_status);
    const commission = Number(r.commission);
    return {...r, order_no: Number(r.order_no), purchase: Number(r.purchase), extra: Number(r.extra), sale: Number(r.sale),
      delivery_charge: Number(r.delivery_charge), courier_fee: Number(r.courier_fee), cod_fee: Number(r.cod_fee), other_cost: Number(r.other_cost), cod: codAmount(Number(r.sale), Number(r.advance), r.cod_amount), advance: Number(r.advance),
      unit_price: r.unit_price == null ? null : Number(r.unit_price),
      status, delivered_on: r.delivered_on ?? (status === 'delivered' ? r.date : null), commission, net: Number(r.profit) - commission, counted: isCounted(status)};
  });
}

/** The Pathao parcel that still has to be cancelled there when this order is cancelled here. */
export const liveParcel = (o: Order) => (o.parcel_state === 'booked' && o.consignment_id && !parcelEnded(o.parcel_status) ? {consignment: o.consignment_id, account: o.parcel_account ?? ''} : undefined);
/** An order from the Pathao app that still needs what only the shop knows. */
export const needsPrices = (o: Order) => o.parcel_origin === 'pathao' && o.status !== 'cancelled' && o.status !== 'returned' && (!o.purchase || !o.staff_id);

export type Txn = {
  key: string; ref: string; date: string; type: TxnType; category: string; description: string; amount: number;
  staff_id: string | null; staff: string | null; payment: string; source: 'auto' | 'manual';
  /** Set on manual entries, which can be deleted. */
  entryId: string | null; unaccounted: boolean;
  /** The amount a memo photo can be linked to. */
  memo: {kind: MemoKind; id: string} | null;
};

/** An order's own ledger rows. For a counted order they add up to its net profit. */
export function orderTxns(o: Order): Txn[] {
  const row = (type: TxnType, category: string, amount: number, memo?: MemoKind): Txn => ({
    key: `${o.id}-${category}`, ref: `#${o.order_no}`, date: o.date, type, category, amount,
    description: `${o.product}${o.customer ? ` — ${o.customer}` : ''}`, staff_id: o.staff_id, staff: o.seller,
    payment: '', source: 'auto', entryId: null, unaccounted: false, memo: memo ? {kind: memo, id: o.id} : null,
  });
  // A returned parcel earns nothing, but Pathao's charge is still paid.
  if (o.status === 'returned' && o.parcel_state === 'booked' && o.courier_fee > 0) return [row('expense', 'রিটার্ন পার্সেলের কুরিয়ার চার্জ', o.courier_fee)];
  if (!o.counted) return [];
  return [
    row('sale', 'অর্ডার বিক্রয়', o.sale),
    row('purchase', 'পণ্যের ক্রয়মূল্য', o.purchase, 'purchase'),
    row('expense', 'কুরিয়ার চার্জ', o.courier_fee),
    row('expense', 'অর্ডারের অতিরিক্ত খরচ', o.extra - o.courier_fee - o.other_cost, 'extra'),
    row('expense', 'অর্ডারের অন্যান্য খরচ', o.other_cost, 'other'),
    row('commission', 'ডেলিভারি কমিশন', o.commission),
  ].filter(t => t.amount !== 0);
}

const DEFAULT_CATEGORY: Record<string, string> = {expense: 'অতিরিক্ত খরচ', purchase: 'পণ্য ক্রয়', income: 'অন্য আয়', sale: 'সরাসরি বিক্রয়'};

/**
 * The main ledger: rows worked out from orders and paid salaries, plus manual entries.
 * Nothing is stored twice, so changing an order's status changes the ledger at once.
 */
export async function listTxns(user: User, f: Pick<Filter, 'from' | 'to' | 'shop' | 'sub' | 'staff'> = {}, orders?: Order[]): Promise<Txn[]> {
  const range = (col: any) => sql`${f.from ? sql`AND ${col} >= ${f.from}` : sql``} ${f.to ? sql`AND ${col} <= ${f.to}` : sql``}`;
  const manual = f.sub ? [] : await sql`
    SELECT e.id, e.entry_no, e.date::text date, e.type, e.kind, e.category, e.title, e.amount, e.payment_method, e.staff_id, u.name staff
    FROM expenses e LEFT JOIN users u ON u.id = e.staff_id
    WHERE e.deleted_at IS NULL ${range(sql`e.date`)}
      ${f.shop ? sql`AND e.shop_id = ${f.shop}` : sql``} ${f.staff ? sql`AND e.staff_id = ${f.staff}` : sql``}
    ORDER BY e.date DESC, e.entry_no DESC`;
  const paidOn = sql`COALESCE(s.paid_on, s.month)`;
  const owner = user.role === 'owner';
  // Filtering by staff would show an admin that person's pay, so only the owner gets salary rows then.
  const salaries = f.sub || (f.staff && !owner) ? [] : await sql`
    SELECT s.id, ${paidOn}::text date, to_char(s.month, 'YYYY-MM') AS month, s.user_id, u.name,
      (s.amount + s.bonus - s.deduction - s.advance)::bigint amount
    FROM salaries s JOIN users u ON u.id = s.user_id
    WHERE s.paid ${range(paidOn)} ${f.staff ? sql`AND s.user_id = ${f.staff}` : sql``}
      ${f.shop ? sql`AND s.user_id IN (SELECT user_id FROM shop_staff WHERE shop_id = ${f.shop})` : sql``}`;
  const rows: Txn[] = [
    ...(orders ?? await listOrders(f)).flatMap(orderTxns),
    ...manual.map((e: any): Txn => ({
      key: e.id, ref: `E${e.entry_no}`, date: e.date, type: e.type,
      category: e.category || (e.kind === 'unaccounted' ? 'হিসাব-বহির্ভূত খরচ' : DEFAULT_CATEGORY[e.type]),
      description: e.title, amount: Number(e.amount), staff_id: e.staff_id, staff: e.staff, payment: e.payment_method,
      source: 'manual', entryId: e.id, unaccounted: e.kind === 'unaccounted', memo: e.type === 'expense' || e.type === 'purchase' ? {kind: 'expense', id: e.id} : null,
    })),
    // Only the owner sees whose salary it is, as on the salary page.
    ...salaries.map((s: any): Txn => ({
      key: s.id, ref: 'বেতন', date: s.date, type: 'salary', category: 'মাসিক বেতন',
      description: owner ? `${s.month} মাসের বেতন — ${s.name}` : `${s.month} মাসের বেতন`, amount: Number(s.amount),
      staff_id: owner ? s.user_id : null, staff: owner ? s.name : null, payment: '', source: 'auto', entryId: null, unaccounted: false, memo: null,
    })),
  ];
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
