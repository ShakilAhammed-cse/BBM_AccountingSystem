// Shared by server and client code: no server-only imports.
export const MEMO_KINDS = {purchase: 'ক্রয়মূল্যের মেমো', extra: 'Extra Expense-এর মেমো', other: 'Other Cost-এর মেমো', expense: 'খরচ খাতার মেমো', general: 'অন্য ডকুমেন্ট'} as const;
export type MemoKind = keyof typeof MEMO_KINDS;
export const isMemoKind = (v: unknown): v is MemoKind => typeof v === 'string' && Object.hasOwn(MEMO_KINDS, v);
/** What a memo of this kind is linked to. */
export const linkedTo = (k: MemoKind) => (k === 'general' ? null : k === 'expense' ? 'entry' : 'order');
/** Page with the photos behind one amount. `id` is the order, or the entry for the expense book. */
export const memoHref = (kind: MemoKind, id: string) => `/memos?kind=${kind}&${kind === 'expense' ? 'entry' : 'order'}=${id}`;

export const MAX_PHOTO = 700_000, MAX_THUMB = 60_000;

/** Numbers typed for the linked orders or entries: "12, #15 ১৮" or "E3 E4". */
export function linkNumbers(text: string): number[] {
  const parts = text.replace(/[০-৯]/g, c => String('০১২৩৪৫৬৭৮৯'.indexOf(c))).split(/[\s,;।]+/).filter(Boolean);
  return [...new Set(parts.map(p => {
    const n = /^[#Ee]?(\d{1,9})$/.exec(p)?.[1];
    if (!n || !Number(n)) throw Error(`"${p}" নম্বরটি ঠিক নেই, শুধু নম্বর লিখুন, যেমন: 12, 15`);
    return Number(n);
  }))];
}
