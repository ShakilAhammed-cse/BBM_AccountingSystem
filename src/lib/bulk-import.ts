// Saves pasted order rows: all of them or none. Server only.
import {sql} from './db';
import {can, type User} from './domain';
import {IMPORT_LIMIT, byName, parseImport, type ImportError} from './import-rows';
import {commissionFor} from './order-meta';
import {canManageRates} from './performance';

export type ImportResult = {ok?: string; errors?: ImportError[]};
export const canImport = (user: User) => can(user, 'edit_transactions');

export async function importOrders(user: User, text: string, allowRepeats: boolean): Promise<ImportResult> {
  if (!canImport(user)) return {errors: [{line: 0, reason: 'অনুমতি নেই'}]};
  if (text.length > 2_000_000) return {errors: [{line: 0, reason: `একবারে সর্বোচ্চ ${IMPORT_LIMIT} সারি দেওয়া যায়`}]};
  const {rows, errors} = parseImport(text);
  const [shops, subs, people] = [
    (await sql`SELECT id, name FROM shops WHERE active = true`) as unknown as {id: string; name: string}[],
    (await sql`SELECT id, name, shop_id FROM shop_subcategories WHERE active = true`) as unknown as {id: string; name: string; shop_id: string}[],
    (await sql`SELECT id, name, commission_type, commission_rate FROM users WHERE active = true`) as unknown as {id: string; name: string; commission_type: string; commission_rate: string}[],
  ];
  const fail = (line: number, reason: string) => { errors.push({line, reason}); };
  const ready = rows.map(r => {
    const shop = byName(shops, r.shop), sub = r.subStore && shop ? byName(subs.filter(s => s.shop_id === shop.id), r.subStore) : undefined, staff = r.staff ? byName(people, r.staff) : undefined;
    if (!shop) fail(r.line, `চালু দোকানের তালিকায় নেই: ${r.shop}`);
    else if (r.subStore && !sub) fail(r.line, `${shop.name}-এ এই সাব-স্টোর নেই: ${r.subStore}`);
    if (r.staff && !staff) fail(r.line, `স্টাফ পাওয়া যায়নি: ${r.staff}`);
    if (r.commission != null && !canManageRates(user)) fail(r.line, 'কমিশন বসানোর অনুমতি নেই');
    if (r.commission && !r.staff) fail(r.line, 'কমিশন দিতে হলে স্টাফের নাম দিন');
    const product = r.quantity * r.unit_price, sale = product + r.delivery_charge;
    const commission = r.status !== 'delivered' ? null : r.commission ?? (staff ? commissionFor(staff.commission_type, staff.commission_rate, product) : null);
    return {line: r.line, row: {
      date: r.date, customer: r.customer, phone: r.phone, product: r.product, purchase: r.purchase, extra: r.extra + r.courier_fee + r.other_cost, sale, notes: r.notes,
      shop_id: shop?.id ?? null, created_by: user.id, staff_id: staff?.id ?? null, order_status: r.status, commission, address: r.address, quantity: r.quantity, unit_price: r.unit_price,
      delivery_charge: r.delivery_charge, courier: r.courier, courier_fee: r.courier_fee, advance: r.advance, delivered_on: r.status === 'delivered' ? r.date : null,
      subcategory_id: sub?.id ?? null, other_cost: r.other_cost, cod_amount: r.cod_amount, commission_manual: r.commission, consignment_no: r.consignment_no,
    }};
  });
  const bad = () => ({errors: errors.sort((a, b) => a.line - b.line).slice(0, 50)});
  if (errors.length || !ready.length) return bad();

  return await sql.begin(async t => {
    const tx = t as unknown as typeof sql;
    // One import at a time, so pasting twice in two tabs cannot slip past the check below.
    await tx`SELECT pg_advisory_xact_lock(hashtext('bbm-order-import'))`;
    if (!allowRepeats) {
      const same = (r: Record<string, any>) => [r.date, r.customer.trim(), r.phone, r.product.trim(), Number(r.sale)].join('|');
      const dates = ready.map(r => r.row.date).sort();
      const saved = new Map((await tx`SELECT order_no, date::text date, customer, phone, product, sale FROM transactions WHERE deleted_at IS NULL AND date BETWEEN ${dates[0]} AND ${dates.at(-1)!}`).map((r: any) => [same(r), r.order_no]));
      const seen = new Map<string, number>();
      for (const {line, row} of ready) {
        const k = same(row);
        if (saved.has(k)) fail(line, `এই অর্ডার আগেই আছে: #${saved.get(k)}`);
        else if (seen.has(k)) fail(line, `${seen.get(k)} নম্বর সারির সাথে হুবহু এক`);
        seen.set(k, line);
      }
      if (errors.length) return bad();
    }
    const saved = await tx`INSERT INTO transactions ${tx(ready.map(r => r.row) as any)} RETURNING *`;
    await tx`INSERT INTO audit_logs ${tx(saved.map((r: any) => ({actor: user.id, action: 'import', entity: 'transaction', entity_id: String(r.id), after_data: tx.json(r)})) as any)}`;
    const numbers = saved.map((r: any) => Number(r.order_no)).sort((a, b) => a - b);
    return {ok: `${saved.length}টি অর্ডার যুক্ত হয়েছে (#${numbers[0]}${numbers.length > 1 ? ` থেকে #${numbers.at(-1)}` : ''})`};
  });
}
