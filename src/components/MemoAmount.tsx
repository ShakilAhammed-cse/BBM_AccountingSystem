import Link from 'next/link';
import {taka} from '@/lib/domain';
import {MEMO_KINDS, memoHref, type MemoKind} from '@/lib/memo-meta';

/** An amount that opens its memo photo, or the place to add one. */
export default function MemoAmount({kind, id, amount, memos, prefix = ''}: {kind: MemoKind; id: string; amount: number; memos?: Set<string>; prefix?: string}) {
  const has = memos?.has(`${kind}:${id}`);
  if (!memos || (!amount && !has)) return <>{prefix}{taka(amount)}</>;
  const title = has ? `${MEMO_KINDS[kind]} দেখুন` : `${MEMO_KINDS[kind]} যোগ করুন`;
  return <Link prefetch={false} href={memoHref(kind, id)} title={title} aria-label={`${taka(amount)}, ${title}`} className={`inline-flex items-center gap-1 whitespace-nowrap underline underline-offset-4 ${has ? 'decoration-2' : 'decoration-dotted'}`}>{prefix}{taka(amount)}<span aria-hidden className={has ? '' : 'opacity-40 grayscale'}>{has ? '🖼️' : '📷'}</span></Link>;
}
