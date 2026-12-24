// Small helpers shared by the server pages.
import {redirect} from 'next/navigation';
import {presetRange} from './domain';
import {sql} from './db';

export type Query = Record<string, string | undefined>;
const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const idParam = (v?: string) => (v && uuid.test(v) ? v : '');

/** Date range from ?range= or ?from=&to=. A half-filled range stays open on the other side. */
export function rangeFrom(q: Query, fallback = '') {
  const range = q.range ?? (q.from || q.to ? '' : fallback);
  const preset = presetRange(range);
  let from = preset?.from ?? (isDate(q.from) ? q.from! : ''), to = preset?.to ?? (isDate(q.to) ? q.to! : '');
  if (from && to && from > to) [from, to] = [to, from];
  return {range: preset ? range : '', from, to};
}

/** Text for the screen. Database and network errors carry a code: they go to the log instead. */
export function errorText(e: unknown): string {
  if (e instanceof Error && !('code' in e) && !('severity' in e)) return e.message;
  console.error(e);
  return 'সংরক্ষণ করা যায়নি, তথ্যগুলো দেখে আবার চেষ্টা করুন';
}

/** For forms in a popup: returns the error, so the popup keeps what was typed, or moves on when it worked. */
export async function attempt(work: () => Promise<{path: string; ok: string}>): Promise<{error: string}> {
  let done;
  try { done = await work(); } catch (e) { return {error: errorText(e)}; }
  redirect(`${done.path}${done.path.includes('?') ? '&' : '?'}ok=${encodeURIComponent(done.ok)}`);
}

/** Runs a form action, then returns to `path` with a success or error message. */
export async function finish(path: string, work: () => Promise<string>): Promise<never> {
  let key = 'ok', text: string;
  try { text = await work(); } catch (e) {
    key = 'error';
    text = errorText(e);
  }
  redirect(`${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(text)}`);
}

export const activeShops = async () => (await sql`SELECT id, name FROM shops WHERE active = true ORDER BY name`) as unknown as {id: string; name: string}[];
export const allShops = async () => (await sql`SELECT id, name FROM shops ORDER BY active DESC, name`) as unknown as {id: string; name: string}[];
/** Every sub-shop with its shop; `shop` limits the list to one shop. */
export const allSubShops = async (shop = '') => (await sql`SELECT c.id, c.name, s.name shop FROM shop_subcategories c JOIN shops s ON s.id = c.shop_id ${shop ? sql`WHERE s.id = ${shop}` : sql``} ORDER BY s.name, c.name`) as unknown as {id: string; name: string; shop: string}[];
export const activeStaff = async () => (await sql`SELECT id, name FROM users WHERE active = true ORDER BY (role = 'owner'), name`) as unknown as {id: string; name: string}[];
