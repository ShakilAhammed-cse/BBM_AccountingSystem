// Booking orders with Pathao and keeping their tracking history. Server only.
import {randomBytes} from 'node:crypto';
import {sql} from './db';
import {can, digits, type User} from './domain';
import {applyOrderStatus, type Query} from './order-status';
import {effectiveStatus, type OrderStatus} from './order-meta';
import {codAmount, dhakaDate, estimatedCodFee, eventKey, eventMeta, mobile, parcelEnded, pathaoTime} from './pathao-meta';
import {PathaoError, createParcel, parcelDetails, parcelInfo, pathaoAccounts, takaToPaisa, type ParcelDetails} from './pathao';

export type Parcel = {
  transaction_id: string; account: string; token: string; state: 'booking' | 'booked' | 'failed' | 'unknown'; error: string; store_id: number; weight_grams: number;
  cod: number; consignment_id: string | null; delivery_fee: number | null; cod_fee: number | null; origin: 'app' | 'pathao' | 'linked'; status: string; rider_name: string; rider_phone: string;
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
  return p ? {...p, cod: Number(p.cod), store_id: Number(p.store_id), delivery_fee: p.delivery_fee == null ? null : Number(p.delivery_fee), cod_fee: p.cod_fee == null ? null : Number(p.cod_fee)} as Parcel : null;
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
    await setCharge(db, id, {delivery: fee, cod: estimatedCodFee(d.cod)});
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
  await syncParcel(id);
  return `অর্ডার #${d.order.order_no} পাঠাওয়ে বুক হয়েছে: ${consignmentId}`;
}

/**
 * Saves Pathao's delivery charge and COD fee, and moves the order's courier fee (their sum) with them, unless someone typed a different one since.
 * Of the order itself only courier_fee changes, and with it the total in `extra`; hand-typed prices and costs stay as they are.
 */
async function setCharge(db: Query, id: string, next: {delivery?: number | null; cod?: number | null}) {
  const [p] = await db`SELECT delivery_fee, cod_fee, origin FROM parcels WHERE transaction_id = ${id} FOR UPDATE`;
  if (!p) return;
  const num = (v: unknown) => (v == null ? null : Number(v)), was = {delivery: num(p.delivery_fee), cod: num(p.cod_fee)};
  const delivery = next.delivery ?? was.delivery, cod = next.cod ?? was.cod;
  if (delivery === was.delivery && cod === was.cod) return;
  if (delivery != null) {
    const total = delivery + (cod ?? 0), first = was.delivery == null;
    // An order typed by hand may already hold a courier fee; Pathao's first figure only fills an empty one there.
    const old = first ? 0 : was.delivery! + (was.cod ?? 0);
    await db`UPDATE transactions SET extra = extra - courier_fee + ${total}, courier_fee = ${total}
      WHERE id = ${id} AND deleted_at IS NULL AND (${first && p.origin !== 'linked'} OR courier_fee = ${old})`;
  }
  await db`UPDATE parcels SET delivery_fee = ${delivery}, cod_fee = ${cod} WHERE transaction_id = ${id}`;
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
  if (meta.order) await applyOrderStatus(db, id, meta.order, null, dhakaDate(at), ONLY_FROM[meta.order]);
  // Nothing was collected, so there is no COD fee.
  if (event === 'returned') await setCharge(db, id, {cod: 0});
}
/** The courier never takes an order back from a later status. */
const ONLY_FROM: Partial<Record<OrderStatus, OrderStatus[]>> = {shipped: ['pending', 'confirmed'], cancelled: ['pending', 'confirmed', 'shipped']};

/** Handles one webhook call. Returns the order's id, or null when the parcel is not ours. */
export async function receiveWebhook(data: Json): Promise<string | null> {
  const event = eventKey(data.event || data.order_status), consignment = text(data.consignment_id, 60), orderNo = text(data.merchant_order_id, 12);
  if (!event || !consignment) return null;
  const at = pathaoTime(data.updated_at || data.timestamp), fee = takaToPaisa(data.delivery_fee);
  const save = async (db: Query, id: string) => {
    await setCharge(db, id, {delivery: fee});
    await record(db, id, event, at, 'webhook', data);
    return id;
  };
  const known = await sql.begin(async tx => {
    const db = tx as unknown as Query;
    let [p] = await db`SELECT transaction_id FROM parcels WHERE consignment_id = ${consignment} FOR UPDATE`;
    // The webhook can arrive before, or instead of, the answer to the booking call.
    if (!p && /^\d{1,12}$/.test(orderNo)) {
      [p] = await db`UPDATE parcels SET consignment_id = ${consignment}, state = 'booked', error = '', booked_at = now()
        WHERE consignment_id IS NULL AND state IN ('booking', 'unknown')
          AND transaction_id = (SELECT id FROM transactions WHERE order_no = ${orderNo}::bigint) RETURNING transaction_id`;
      if (p) await db`UPDATE transactions SET courier = ${COURIER} WHERE id = ${p.transaction_id}`;
    }
    return p ? save(db, p.transaction_id) : null;
  }) as string | null;
  // Only a parcel's first update makes a new order, so parcels sent before this existed are not entered twice.
  if (known || event !== 'created') return known;

  const store = await storeOwner(text(data.store_id, 12));
  if (!store) { console.warn('pathao parcel from a store that is not set up here', text(data.store_id, 12)); return null; }
  const d = await soon(parcelDetails(store.account, consignment), 6000);
  // A parcel coming back is not a sale. Without details its number tells: deliveries start with D.
  if (d ? d.isReturn : !/^D/i.test(consignment)) return null;
  return sql.begin(async tx => {
    const db = tx as unknown as Query;
    await db`SELECT pg_advisory_xact_lock(hashtext(${consignment}))`;
    const [p] = await db`SELECT transaction_id FROM parcels WHERE consignment_id = ${consignment} FOR UPDATE`;
    return save(db, p?.transaction_id ?? await enterFromPathao(db, store, consignment, d, at));
  }) as Promise<string>;
}

/** The answer, or null when it fails or takes longer than `ms`: Pathao drops a webhook that takes over 10 seconds. */
const soon = <T,>(work: Promise<T>, ms: number): Promise<T | null> => Promise.race([
  work.catch(e => { console.error('pathao details', e instanceof Error ? e.message : e); return null; }), new Promise<null>(done => setTimeout(done, ms, null)),
]);

type Store = {store: number; shop: string; sub: string | null; account: string};
/** The shop or sub-shop that sends from this Pathao store. */
async function storeOwner(store: string): Promise<Store | null> {
  if (!/^[1-9]\d{0,11}$/.test(store)) return null;
  const [r] = await sql`
    SELECT s.id shop, c.id sub, s.pathao_account account, c.active AND s.active live, 1 own FROM shop_subcategories c JOIN shops s ON s.id = c.shop_id WHERE c.pathao_store_id = ${store}::bigint AND s.pathao_account <> ''
    UNION ALL SELECT s.id, NULL, s.pathao_account, s.active, 2 FROM shops s WHERE s.pathao_store_id = ${store}::bigint AND s.pathao_account <> ''
    ORDER BY live DESC, own LIMIT 1`;
  return r ? {store: Number(store), shop: r.shop, sub: r.sub, account: r.account} : null;
}

const NO_DETAILS = 'পাঠাও অ্যাপের অর্ডার (তথ্য আসেনি)';
/** An order's own columns from Pathao's details. The form multiplies unit price by quantity, so both must give the exact sale. */
function orderFields(d: ParcelDetails) {
  const sale = d.collect ?? 0, even = sale % d.quantity === 0;
  return {customer: d.customer, phone: d.phone, address: d.address, product: `${d.product || 'পাঠাও পার্সেল'}${even ? '' : ` × ${d.quantity}`}`, quantity: even ? d.quantity : 1, unit: even ? sale / d.quantity : sale, sale, grams: d.grams};
}

/** Enters a parcel that was placed in the Pathao app: on the order already typed here for it, or as a new order. Returns the order's id. */
async function enterFromPathao(db: Query, store: Store, consignment: string, d: ParcelDetails | null, at: Date): Promise<string> {
  const [owner] = await db`SELECT id FROM users WHERE role = 'owner' ORDER BY active DESC, created_at LIMIT 1`;
  const phone = mobile(d?.phone ?? ''), grams = d?.grams ?? DEFAULT_GRAMS, cod = d?.collect ?? 0;
  const addParcel = (id: string, origin: string) => db`
    INSERT INTO parcels(transaction_id, account, token, state, store_id, weight_grams, cod, consignment_id, created_by, booked_at, origin)
    VALUES (${id}, ${store.account}, ${randomBytes(16).toString('hex')}, 'booked', ${store.store}, ${grams}, ${cod}, ${consignment}, ${owner.id}, ${at}, ${origin})
    ON CONFLICT (transaction_id) DO UPDATE SET state = 'booked', error = '', account = EXCLUDED.account, store_id = EXCLUDED.store_id, weight_grams = EXCLUDED.weight_grams, cod = EXCLUDED.cod,
      consignment_id = EXCLUDED.consignment_id, booked_at = EXCLUDED.booked_at, origin = EXCLUDED.origin`;

  // The same order may have been typed here first: same shop and phone, and its order number or its COD amount.
  if (phone) {
    const typed = (await db`SELECT t.id, t.order_no, t.phone, t.sale, t.advance, t.cod_amount FROM transactions t LEFT JOIN parcels p ON p.transaction_id = t.id
      WHERE t.deleted_at IS NULL AND t.shop_id = ${store.shop} AND t.order_status IN ('pending', 'confirmed') AND t.created_at > now() - interval '3 days'
        AND t.consignment_no IN ('', ${consignment}) AND (p.transaction_id IS NULL OR (p.state IN ('failed', 'unknown') AND p.consignment_id IS NULL)) FOR UPDATE OF t`)
      .filter(t => mobile(digits(t.phone)) === phone && (String(t.order_no) === d!.merchantOrderId || codAmount(Number(t.sale), Number(t.advance), t.cod_amount) === cod));
    if (typed.length === 1) {
      await addParcel(typed[0].id, 'linked');
      await db`UPDATE transactions SET courier = ${COURIER} WHERE id = ${typed[0].id}`;
      await db`INSERT INTO audit_logs(actor, action, entity, entity_id, after_data) VALUES (NULL, 'create', 'parcel', ${typed[0].id}, ${sql.json({source: 'pathao', order_no: String(typed[0].order_no), consignment_id: consignment})})`;
      return typed[0].id;
    }
  }
  const f = d ? orderFields(d) : {customer: NO_DETAILS, phone: '', address: '', product: NO_DETAILS, quantity: 1, unit: 0, sale: 0, grams: null};
  const note = [d?.merchantOrderId && `পাঠাও Order ID: ${d.merchantOrderId}`, d?.note].filter(Boolean).join(' • ');
  const [t] = await db`
    INSERT INTO transactions(date, customer, phone, product, purchase, extra, sale, notes, shop_id, subcategory_id, created_by, order_status, status_updated_at, address, quantity, unit_price, courier, weight_grams)
    VALUES (${dhakaDate(at)}, ${f.customer}, ${f.phone}, ${f.product}, 0, 0, ${f.sale}, ${note}, ${store.shop}, ${store.sub}, ${owner.id}, 'confirmed', now(), ${f.address}, ${f.quantity}, ${f.unit}, ${COURIER}, ${f.grams})
    RETURNING id, order_no`;
  await addParcel(t.id, 'pathao');
  await db`INSERT INTO audit_logs(actor, action, entity, entity_id, after_data) VALUES (NULL, 'create', 'transaction', ${t.id}, ${sql.json({source: 'pathao', order_no: String(t.order_no), consignment_id: consignment, sale: f.sale})})`;
  return t.id;
}

/** Brings Pathao's own figures over: its charges, what it collects and, for an order from the Pathao app that nobody has edited yet, the order's details. */
export async function syncParcel(id: string): Promise<boolean> {
  const p = await getParcel(id);
  if (!p?.consignment_id) return false;
  const d = await soon(parcelDetails(p.account, p.consignment_id), 15000);
  if (!d) return false;
  await sql.begin(async tx => {
    const db = tx as unknown as Query;
    const [now] = await db`SELECT status FROM parcels WHERE transaction_id = ${id} FOR UPDATE`, ended = parcelEnded(now.status);
    await setCharge(db, id, {delivery: d.delivery, cod: now.status === 'returned' ? 0 : d.codFee});
    if (!ended && d.collect != null) await db`UPDATE parcels SET cod = ${d.collect} WHERE transaction_id = ${id}`;
    if (p.origin !== 'pathao') return;
    const f = orderFields(d);
    // Version 1 means nobody has saved this order by hand; after that only people change it.
    await db`UPDATE transactions SET customer = ${f.customer}, phone = ${f.phone}, address = ${f.address}, product = ${f.product}, quantity = ${f.quantity}, unit_price = ${f.unit}, sale = ${f.sale}, weight_grams = ${f.grams}
      WHERE id = ${id} AND deleted_at IS NULL AND version = 1 AND updated_by IS NULL AND (${!ended} OR product = ${NO_DETAILS})`;
  });
  return true;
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
    await setCharge(db, id, {delivery: takaToPaisa(info.delivery_fee)});
    // "Pending" is what a parcel is called before pickup, so it is news only for a parcel without updates.
    if (event && event !== now.status && !(event === 'pending' && eventMeta(now.status).step === 1)) await record(db, id, event, pathaoTime(info.updated_at), 'refresh', info);
  });
  await syncParcel(id);
  return event && event !== p.status && eventMeta(event).label !== eventMeta(p.status).label ? `Updated: ${eventMeta(event).label}` : 'Already up to date';
}
