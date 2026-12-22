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

/** Runs a form action, then returns to `path` with a success or error message. */
export async function finish(path: string, work: () => Promise<string>): Promise<never> {
  let key = 'ok', text: string;
  try { text = await work(); } catch (e) {
    key = 'error';
    // Database messages are for the log, not the screen.
    const known = e instanceof Error && e.name !== 'PostgresError';
    if (!known) console.error(e);
    text = known ? (e as Error).message : 'সংরক্ষণ করা যায়নি, তথ্যগুলো দেখে আবার চেষ্টা করুন';
  }
  redirect(`${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(text)}`);
}

export const activeShops = async () => (await sql`SELECT id, name FROM shops WHERE active = true ORDER BY name`) as unknown as {id: string; name: string}[];
export const allShops = async () => (await sql`SELECT id, name FROM shops ORDER BY active DESC, name`) as unknown as {id: string; name: string}[];
export const activeStaff = async () => (await sql`SELECT id, name FROM users WHERE active = true ORDER BY (role = 'owner'), name`) as unknown as {id: string; name: string}[];
