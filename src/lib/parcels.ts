// Booking orders with Pathao and keeping their tracking history. Server only.
import {randomBytes} from 'node:crypto';
import {sql} from './db';
import {can, digits, type User} from './domain';
import {applyOrderStatus, type Query} from './order-status';
import {effectiveStatus} from './order-meta';
import {codAmount, dhakaDate, eventKey, eventMeta, mobile, pathaoTime} from './pathao-meta';
import {PathaoError, createParcel, parcelInfo, pathaoAccounts, takaToPaisa} from './pathao';

export type Parcel = {
  transaction_id: string; account: string; token: string; state: 'booking' | 'booked' | 'failed' | 'unknown'; error: string; store_id: number; weight_grams: number;
  cod: number; consignment_id: string | null; delivery_fee: number | null; status: string; rider_name: string; rider_phone: string;
  booked_at: string | null; checked_at: string | null; stale: boolean;
};
export type ParcelEvent = {id: number; event: string; message: string; source: string; happened_at: string};
type Json = Record<string, any>;
type Source = 'booking' | 'webhook' | 'refresh';

const COURIER = 'Pathao Courier';
const DEFAULT_GRAMS = 500;
const text = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');

export async function getParcel(id: string): Promise<Parcel | null> {
  const [p] = await sql`SELECT *, (state = 'booking' AND attempted_at < now() - interval '2 minutes') stale FROM parcels WHERE transaction_id = ${id}`;
  return p ? {...p, cod: Number(p.cod), store_id: Number(p.store_id), delivery_fee: p.delivery_fee == null ? null : Number(p.delivery_fee)} as Parcel : null;
}
export const parcelEvents = async (id: string) =>
  (await sql`SELECT id, event, message, source, happened_at FROM parcel_events WHERE transaction_id = ${id} ORDER BY happened_at DESC, id DESC`) as unknown as ParcelEvent[];

/** What would be sent to Pathao for an order, with everything still missing listed in `problems`. */
export async function bookingDraft(id: string) {
  const [t] = await sql`
    SELECT t.*, s.name shop, COALESCE(s.pathao_account, '') account, sc.name subcategory, COALESCE(sc.pathao_store_id, s.pathao_store_id) store_id,
      t.subcategory_id IS NULL AND EXISTS (SELECT 1 FROM shop_subcategories x WHERE x.shop_id = t.shop_id AND x.active) pick_store
    FROM transactions t LEFT JOIN shops s ON s.id = t.shop_id LEFT JOIN shop_subcategories sc ON sc.id = t.subcategory_id
    WHERE t.id = ${id} AND t.deleted_at IS NULL`;
  if (!t) return null;
  const status = effectiveStatus(t.order_status), phone = mobile(digits(t.phone)), address = String(t.address).trim(), customer = String(t.customer).trim();
  const problems: string[] = [];
  if (status !== 'pending' && status !== 'confirmed') problems.push('শুধু পেন্ডিং বা কনফার্ম অর্ডার পাঠাওয়ে পাঠানো যায়');
  if (customer.length < 3 || customer.length > 100) problems.push('কাস্টমারের নাম অন্তত ৩ অক্ষরের দিন');
  if (!phone) problems.push('১১ সংখ্যার সঠিক মোবাইল নম্বর দিন');
  if (address.length < 10 || address.length > 220) problems.push('পুরো ঠিকানা দিন (১০ থেকে ২২০ অক্ষর)');
  if (!pathaoAccounts().includes(t.account)) problems.push(t.account ? `${t.account} অ্যাকাউন্টের পাঠাও Key বসানো হয়নি` : `"${t.shop || 'দোকান'}" কোন পাঠাও অ্যাকাউন্টের, ঠিক করা নেই`);
  if (!t.store_id && t.pick_store) problems.push('কোন সাব-দোকান থেকে যাবে তা অর্ডারে বেছে দিন (Edit চাপুন)');
  else if (!t.store_id) problems.push(`"${t.subcategory || t.shop || 'দোকান'}"-এর পাঠাও Store ID বসানো নেই`);
  return {
    problems, order: t, status, account: String(t.account), storeId: Number(t.store_id) || 0, phone, address, customer,
    grams: Number(t.weight_grams) || DEFAULT_GRAMS, cod: codAmount(Number(t.sale), Number(t.advance), t.cod_amount),
  };
}

/** Books one order. `again` is needed when an earlier attempt may already have reached Pathao. */
export async function bookParcel(user: User, id: string, again = false): Promise<string> {
  if (!can(user, 'edit_transactions')) throw Error('অনুমতি নেই');
  const d = await bookingDraft(id);
  if (!d) throw Error('অর্ডার পাওয়া যায়নি');
  if (d.problems.length) throw Error(d.problems.join('। '));

  // Claims the order first, so two clicks can never book it twice.
  const claimed = await sql`
    INSERT INTO parcels(transaction_id, account, token, state, store_id, weight_grams, cod, created_by)
    VALUES (${id}, ${d.account}, ${randomBytes(16).toString('hex')}, 'booking', ${d.storeId}, ${d.grams}, ${d.cod}, ${user.id})
    ON CONFLICT (transaction_id) DO UPDATE SET state = 'booking', error = '', account = EXCLUDED.account, store_id = EXCLUDED.store_id, weight_grams = EXCLUDED.weight_grams,
      cod = EXCLUDED.cod, created_by = EXCLUDED.created_by, attempted_at = now()
    WHERE parcels.state = 'failed'
      OR (${again} AND (parcels.state = 'unknown' OR (parcels.state = 'booking' AND parcels.attempted_at < now() - interval '2 minutes')))
    RETURNING transaction_id`;
  if (!claimed.length) {
    const p = await getParcel(id);
    throw Error(p?.state === 'booked' ? 'এই অর্ডার আগেই পাঠাওয়ে বুক হয়েছে' : p?.state === 'booking' ? 'বুকিং চলছে, একটু পরে দেখুন' : 'আগের চেষ্টার ফল জানা যায়নি। আগে পাঠাও প্যানেল দেখুন');
  }

  let result;
  try {
    result = await createParcel(d.account, {
      store_id: d.storeId, merchant_order_id: String(d.order.order_no), recipient_name: d.customer, recipient_phone: d.phone, recipient_address: d.address,
      item_quantity: Number(d.order.quantity) || 1, item_weight: d.grams / 1000, item_description: String(d.order.product).slice(0, 250),
      amount_to_collect: d.cod / 100, special_instruction: '',
    });
  } catch (e) {
    const rejected = e instanceof PathaoError && e.rejected, message = e instanceof PathaoError ? e.message : 'পাঠাও থেকে উত্তর আসেনি';
    if (!(e instanceof PathaoError)) console.error(e);
    await sql`UPDATE parcels SET state = ${rejected ? 'failed' : 'unknown'}, error = ${message} WHERE transaction_id = ${id} AND state = 'booking'`;
    throw Error(rejected ? message : `${message}। অর্ডারটি বুক হয়েছে কি না পাঠাও প্যানেলে দেখে নিন`);
  }

  const {consignmentId, fee} = result;
  try { await sql.begin(async tx => {
    const db = tx as unknown as Query;
    await tx`UPDATE parcels SET state = 'booked', error = '', consignment_id = ${consignmentId}, booked_at = COALESCE(booked_at, now()),
      status = CASE WHEN status = '' THEN 'booked' ELSE status END WHERE transaction_id = ${id}`;
    await setFee(db, id, fee);
    await tx`UPDATE transactions SET courier = ${COURIER} WHERE id = ${id}`;
    await tx`INSERT INTO parcel_events(transaction_id, event, source, happened_at) VALUES (${id}, 'booked', 'booking', now())`;
    await tx`INSERT INTO audit_logs(actor, action, entity, entity_id, after_data) VALUES (${user.id}, 'create', 'parcel', ${id},
      ${sql.json({order_no: d.order.order_no, consignment_id: consignmentId, delivery_fee: fee, cod: d.cod, account: d.account, store_id: d.storeId})})`;
  }); } catch (e) {
    // Pathao has the parcel, so it must never look free to book again.
    console.error('pathao parcel booked but not saved', d.order.order_no, consignmentId, e);
    await sql`UPDATE parcels SET state = 'unknown', error = ${`Consignment ${consignmentId}`} WHERE transaction_id = ${id} AND state = 'booking'`;
    throw Error(`পাঠাওয়ে বুক হয়েছে (${consignmentId}), কিন্তু অ্যাপে সেভ হয়নি। আবার পাঠাবেন না`);
  }
  return `অর্ডার #${d.order.order_no} পাঠাওয়ে বুক হয়েছে: ${consignmentId}`;
}

/** Saves Pathao's charge and moves the order's courier fee with it, unless someone typed a different fee since. */
async function setFee(db: Query, id: string, fee: number | null) {
  if (fee == null) return;
  const [p] = await db`SELECT delivery_fee FROM parcels WHERE transaction_id = ${id} FOR UPDATE`;
  if (!p || (p.delivery_fee != null && Number(p.delivery_fee) === fee)) return;
  await db`UPDATE transactions SET extra = extra - courier_fee + ${fee}, courier_fee = ${fee}
    WHERE id = ${id} AND deleted_at IS NULL AND (${p.delivery_fee == null} OR courier_fee = ${p.delivery_fee ?? 0})`;
  await db`UPDATE parcels SET delivery_fee = ${fee} WHERE transaction_id = ${id}`;
}

/** Adds one history row and, when it is the newest one, moves the parcel and the order along. */
async function record(db: Query, id: string, event: string, at: Date, source: Source, data: Json) {
  const meta = eventMeta(event);
  // Rider details on pickup events belong to the pickup rider, not the delivery rider.
  if (!event.includes('pickup')) {
    const name = text(data.rider_name ?? data.rider?.name, 100), phone = text(data.rider_phone ?? data.rider?.phone, 20);
    if (name || phone) await db`UPDATE parcels SET rider_name = ${name}, rider_phone = ${phone} WHERE transaction_id = ${id}`;
  }
  const message = text(data.reason ?? data.message, 300);
  const [added] = await db`INSERT INTO parcel_events(transaction_id, event, message, source, happened_at, payload)
    VALUES (${id}, ${event}, ${message}, ${source}, ${at}, ${sql.json(data)}) ON CONFLICT DO NOTHING RETURNING id`;
  if (!added || meta.note) return;
  const rows = await db`SELECT id, event FROM parcel_events WHERE transaction_id = ${id} AND event <> 'booked' ORDER BY happened_at DESC, id DESC`;
  const newest = rows.find(r => !eventMeta(r.event).note);
  // A late, older update is kept in the history but must not move the order back.
  if (!newest || String(newest.id) !== String(added.id)) return;
  await db`UPDATE parcels SET status = ${event} WHERE transaction_id = ${id}`;
  if (meta.order) await applyOrderStatus(db, id, meta.order, null, dhakaDate(at), meta.order === 'shipped' ? ['pending', 'confirmed'] : undefined);
}

/** Handles one webhook call. Returns false when the parcel is not ours. */
export async function receiveWebhook(data: Json): Promise<boolean> {
  const event = eventKey(data.event || data.order_status), consignment = text(data.consignment_id, 60), orderNo = text(data.merchant_order_id, 12);
  if (!event || !consignment) return false;
  return sql.begin(async tx => {
    const db = tx as unknown as Query;
    let [p] = await db`SELECT transaction_id FROM parcels WHERE consignment_id = ${consignment} FOR UPDATE`;
    // The webhook can arrive before, or instead of, the answer to the booking call.
    if (!p && /^\d{1,12}$/.test(orderNo)) {
      [p] = await db`UPDATE parcels SET consignment_id = ${consignment}, state = 'booked', error = '', booked_at = now()
        WHERE consignment_id IS NULL AND state IN ('booking', 'unknown')
          AND transaction_id = (SELECT id FROM transactions WHERE order_no = ${orderNo}::bigint) RETURNING transaction_id`;
      if (p) await db`UPDATE transactions SET courier = ${COURIER} WHERE id = ${p.transaction_id}`;
    }
    if (!p) return false;
    await setFee(db, p.transaction_id, takaToPaisa(data.delivery_fee));
    await record(db, p.transaction_id, event, pathaoTime(data.updated_at || data.timestamp), 'webhook', data);
    return true;
  }) as Promise<boolean>;
}

/** Asks Pathao for the current status when a webhook is late. */
export async function refreshParcel(id: string): Promise<string> {
  const p = await getParcel(id);
  if (!p?.consignment_id) throw Error('এই অর্ডার এখনো পাঠাওয়ে বুক হয়নি');
  const info = await parcelInfo(p.account, p.consignment_id);
  const event = eventKey(info.order_status_slug || info.order_status);
  await sql.begin(async tx => {
    const db = tx as unknown as Query;
    const [now] = await db`UPDATE parcels SET checked_at = now() WHERE transaction_id = ${id} RETURNING status`;
    await setFee(db, id, takaToPaisa(info.delivery_fee));
    // "Pending" is what a parcel is called before pickup, so it is news only for a parcel without updates.
    if (event && event !== now.status && !(event === 'pending' && eventMeta(now.status).step === 1)) await record(db, id, event, pathaoTime(info.updated_at), 'refresh', info);
  });
  return event && event !== p.status && eventMeta(event).label !== eventMeta(p.status).label ? `Updated: ${eventMeta(event).label}` : 'Already up to date';
}
