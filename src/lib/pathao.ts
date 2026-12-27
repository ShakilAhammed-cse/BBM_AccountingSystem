// Client for the Pathao Courier merchant API. Server only.
// Endpoints and fields follow Pathao's own WooCommerce plugin; amounts are whole taka.
import {timingSafeEqual} from 'node:crypto';

const live = () => process.env.PATHAO_ENV === 'live';
const baseUrl = () => (process.env.PATHAO_BASE_URL || (live() ? 'https://api-hermes.pathao.com' : 'https://courier-api-sandbox.pathao.com')).replace(/\/+$/, '');
/**
 * Each shop can have its own Pathao merchant account. PATHAO_MOTOBEX_CLIENT_ID and
 * PATHAO_MOTOBEX_CLIENT_SECRET make up the account "MOTOBEX".
 */
export function pathaoAccounts(): string[] {
  return Object.keys(process.env).flatMap(k => /^PATHAO_([A-Z0-9_]+)_CLIENT_ID$/.exec(k)?.[1] ?? [])
    .filter(a => setting(a, 'CLIENT_ID') && setting(a, 'CLIENT_SECRET')).sort();
}
const setting = (account: string, name: string) => process.env[`PATHAO_${account}_${name}`]?.trim() || '';
export const pathaoConfig = () => ({
  ready: pathaoAccounts().length > 0,
  webhookReady: !!process.env.PATHAO_WEBHOOK_SECRET,
  live: live(),
});

/** `rejected` is true only when Pathao clearly refused, so nothing was booked. */
export class PathaoError extends Error {
  constructor(message: string, readonly rejected: boolean) { super(message); }
}

type Json = Record<string, any>;
const tokens = new Map<string, {value: string; until: number}>();

// The sandbox often needs about 20 seconds to answer; the live API takes well under one.
async function send(path: string, init: RequestInit): Promise<{status: number; body: Json}> {
  const res = await fetch(baseUrl() + path, {...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(live() ? 20000 : 60000),
    headers: {Accept: 'application/json', 'Content-Type': 'application/json', ...init.headers}});
  const body = await res.json().catch(() => null);
  return {status: res.status, body: body && typeof body === 'object' ? body : {}};
}

function reason(body: Json, status: number) {
  const list = body.errors && typeof body.errors === 'object' ? Object.values(body.errors).flat().filter(v => typeof v === 'string') : [];
  return (list.join(' ') || (typeof body.message === 'string' && body.message) || `HTTP ${status}`).slice(0, 300);
}

async function accessToken(account: string, fresh = false): Promise<string> {
  const id = setting(account, 'CLIENT_ID'), secret = setting(account, 'CLIENT_SECRET');
  if (!id || !secret) throw new PathaoError(`${account || 'এই দোকানের'} পাঠাও Key বসানো হয়নি`, true);
  const key = `${baseUrl()} ${id}`, known = tokens.get(key);
  if (!fresh && known && known.until > Date.now()) return known.value;
  // Accounts whose API needs the merchant login as well use the password grant.
  const username = setting(account, 'USERNAME'), password = setting(account, 'PASSWORD');
  const byPassword = !!(username && password);
  let r;
  try {
    r = await send(byPassword ? '/aladdin/api/v1/issue-token' : '/aladdin/api/v1/external/login', {method: 'POST',
      body: JSON.stringify({client_id: id, client_secret: secret, ...(byPassword ? {grant_type: 'password', username, password} : {})})});
  } catch { throw new PathaoError('পাঠাওয়ের সাথে সংযোগ হয়নি, একটু পরে আবার চেষ্টা করুন', true); }
  if (r.status >= 300 || typeof r.body.access_token !== 'string') throw new PathaoError(`পাঠাও লগইন নেয়নি: ${reason(r.body, r.status)}`, true);
  tokens.set(key, {value: r.body.access_token, until: Date.now() + Math.max(60, (Number(r.body.expires_in) || 3600) - 300) * 1000});
  return r.body.access_token;
}

async function call(account: string, path: string, init: RequestInit = {}): Promise<Json> {
  const attempt = async (fresh: boolean) => {
    const bearer = await accessToken(account, fresh);
    try { return await send(path, {...init, headers: {Authorization: `Bearer ${bearer}`}}); }
    catch { throw new PathaoError('পাঠাও থেকে উত্তর আসেনি', false); }
  };
  let r = await attempt(false);
  if (r.status === 401) r = await attempt(true);
  if (r.status >= 300) throw new PathaoError(`পাঠাও জানিয়েছে: ${reason(r.body, r.status)}`, r.status >= 400 && r.status < 500 && r.status !== 408);
  return r.body;
}

export type NewParcel = {
  store_id: number; merchant_order_id: string; recipient_name: string; recipient_phone: string; recipient_address: string;
  item_quantity: number; item_weight: number; item_description: string; amount_to_collect: number; special_instruction: string;
};
/** 48 = normal delivery, 2 = parcel. */
export async function createParcel(account: string, p: NewParcel) {
  const {data} = await call(account, '/aladdin/api/v1/orders', {method: 'POST', body: JSON.stringify({...p, delivery_type: 48, item_type: 2})});
  if (!data?.consignment_id) throw new PathaoError('পাঠাও Consignment ID দেয়নি', false);
  return {consignmentId: String(data.consignment_id), fee: takaToPaisa(data.delivery_fee), status: String(data.order_status ?? '')};
}
export async function parcelInfo(account: string, consignmentId: string): Promise<Json> {
  const {data} = await call(account, `/aladdin/api/v1/orders/${encodeURIComponent(consignmentId)}/info`);
  if (!data || typeof data !== 'object') throw new PathaoError('পাঠাও পার্সেলের তথ্য দেয়নি', false);
  return data;
}
export type ParcelDetails = {
  delivery: number | null; codFee: number | null; collect: number | null; isReturn: boolean; customer: string; phone: string; address: string; product: string; quantity: number; grams: number | null; note: string; merchantOrderId: string;
};
/** Everything Pathao knows about one parcel: its charges, customer and goods. Not in Pathao's published API, so callers must manage without it. */
export async function parcelDetails(account: string, consignmentId: string): Promise<ParcelDetails> {
  const {data: d} = await call(account, `/aladdin/api/v1/orders/${encodeURIComponent(consignmentId)}`);
  if (!d || typeof d !== 'object' || String(d.order_consignment_id ?? '') !== consignmentId) throw new PathaoError('পাঠাও পার্সেলের তথ্য দেয়নি', false);
  const text = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
  const codFee = takaToPaisa(d.cod_fee), total = takaToPaisa(d.total_fee), grams = Math.round(Number(d.total_weight) * 1000), quantity = Number(d.item_quantity);
  return {
    // The total also holds discounts and additional charges, so everything except the COD fee counts as delivery.
    delivery: total != null && codFee != null && total >= codFee ? total - codFee : takaToPaisa(d.delivery_fee), codFee,
    collect: takaToPaisa(d.order_amount), isReturn: d.order_type_id != null && Number(d.order_type_id) !== 1,
    customer: text(d.recipient_name, 100), phone: text(d.recipient_phone, 20), address: text(d.recipient_address, 300), product: text(d.item_description, 500) || text(d.order_description, 500),
    quantity: Number.isInteger(quantity) && quantity > 0 && quantity < 1e6 ? quantity : 1, grams: grams >= 500 && grams <= 10000 ? grams : null,
    note: text(d.delivery_instruction, 300), merchantOrderId: text(d.merchant_order_id, 60),
  };
}
export async function listStores(account: string): Promise<{id: number; name: string; address: string}[]> {
  const {data} = await call(account, '/aladdin/api/v1/stores');
  const rows: Json[] = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
  return rows.filter(s => Number(s.store_id) > 0).map(s => ({id: Number(s.store_id), name: String(s.store_name ?? ''), address: String(s.store_address ?? '')}));
}

export function takaToPaisa(value: unknown): number | null {
  const n = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(n) && n >= 0 && n < 1e7 ? Math.round(n * 100) : null;
}

/** Pathao sends the saved webhook secret itself in X-PATHAO-Signature. */
export function validSignature(given: string | null): boolean {
  const secret = process.env.PATHAO_WEBHOOK_SECRET;
  if (!secret || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
/** Fixed public value Pathao expects back from every webhook endpoint (not a secret; it is in Pathao's plugin). */
export const integrationHeader = () => ({'X-Pathao-Merchant-Webhook-Integration-Secret': process.env.PATHAO_INTEGRATION_SECRET || 'f3992ecc-59da-4cbe-a049-a13da2018d51'});
