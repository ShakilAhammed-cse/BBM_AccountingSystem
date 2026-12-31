// Choices kept in the settings table: who sees the dollar cost, and what each manager wants on the screen. Server only.
import {audit} from './audit';
import {sql} from './db';
import type {User} from './domain';

const read = async (id: string) => (await sql`SELECT value FROM settings WHERE id = ${id}`)[0]?.value as Record<string, unknown> | undefined;

export const DOLLAR_LEVELS = {
  none: 'লুকানো: কেউ দেখবে না, আমিও না', owner: 'শুধু আমি (মালিক) দেখব', managers: 'আমি ও অ্যাডমিন দেখবে', all: 'সবাই দেখবে, স্টাফ শুধু নিজেরটা',
} as const;
export type DollarLevel = keyof typeof DOLLAR_LEVELS;
const isLevel = (v: unknown): v is DollarLevel => typeof v === 'string' && Object.hasOwn(DOLLAR_LEVELS, v);

/** Until the owner chooses, it stays as it was: owner and admins. */
export async function dollarLevel(): Promise<DollarLevel> {
  const v = (await read('dollar_cost'))?.show;
  return isLevel(v) ? v : 'managers';
}
/** The one rule every page asks before showing or saving a dollar cost. */
export async function seesDollar(user: User) {
  const level = await dollarLevel();
  return level === 'all' || (level === 'managers' && user.role !== 'staff') || (level === 'owner' && user.role === 'owner');
}
export async function saveDollarLevel(user: User, level: unknown) {
  if (user.role !== 'owner') throw Error('শুধু মালিক এটি বদলাতে পারেন');
  if (!isLevel(level)) throw Error('একটি অপশন বেছে দিন');
  const old = await dollarLevel();
  await sql`INSERT INTO settings(id, value) VALUES ('dollar_cost', ${sql.json({show: level})}) ON CONFLICT(id) DO UPDATE SET value = excluded.value`;
  if (old !== level) await audit(user.id, 'update', 'setting', 'dollar_cost', {show: old}, {show: level});
}

/** staff: whose performance is shown (null = not chosen yet). hidden: parts of the report page that are switched off. */
export type View = {staff: string[] | null; hidden: string[]};
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 500) : null);
export async function getView(user: User): Promise<View> {
  const v = await read(`view:${user.id}`);
  return {staff: list(v?.staff), hidden: list(v?.hidden) ?? []};
}
export async function saveView(user: User, change: Partial<View>) {
  if (user.role === 'staff') throw Error('অনুমতি নেই');
  await sql`INSERT INTO settings(id, value) VALUES (${`view:${user.id}`}, ${sql.json(change as never)}) ON CONFLICT(id) DO UPDATE SET value = settings.value || excluded.value`;
}
