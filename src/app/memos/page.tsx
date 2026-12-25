import Link from 'next/link';
import AppShell from '@/components/AppShell';
import MemoUpload, {MemoFields} from '@/components/MemoUpload';
import {PopupButton, StayForm} from '@/components/Popup';
import {ConfirmButton} from '@/components/controls';
import {RangeFilter} from '@/components/ledger-ui';
import {Chip, Empty, Field, Notice, PageHeader, Panel, btnPrimary, inputCls} from '@/components/ui';
import {requireUser} from '@/lib/auth';
import {num, taka, today} from '@/lib/domain';
import {canDeleteEntries} from '@/lib/entries';
import {bnDate} from '@/lib/format';
import {MEMO_KINDS, isMemoKind, linkedTo, memoHref, type MemoKind} from '@/lib/memo-meta';
import {createMemo, deleteMemo, listMemos, memoTarget, updateMemo, type Memo, type MemoLink} from '@/lib/memos';
import {attempt, errorText, finish, idParam, rangeFrom, type Query} from '@/lib/pages';

const LIMIT = 200;
const no = (l: MemoLink) => (l.type === 'order' ? `#${l.no}` : `E${l.no}`);
/** Back to the list as it was filtered. */
const listPath = (query: string) => `/memos${query ? `?${query}` : ''}`;
const cleanBack = (fd: FormData) => { const p = new URLSearchParams(String(fd.get('back') ?? '')); p.delete('ok'); p.delete('error'); return listPath(p.toString()); };

export default async function Memos({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(['owner', 'admin']), q = await searchParams, kind = isMemoKind(q.kind) ? q.kind : '';
  const {range, from, to} = rangeFrom(q), search = (q.q || '').trim(), unlinked = q.links === 'none';
  // Opened from an amount: only that amount's photos.
  const target = kind ? await memoTarget(kind, idParam(linkedTo(kind) === 'entry' ? q.entry : q.order)) : null;
  const memos = target && kind ? await listMemos({kind, [target.type]: target.id}) : await listMemos({kind, from, to, search, unlinked});
  const query = target && kind ? memoHref(kind, target.id).split('?')[1] : new URLSearchParams(Object.entries({range, from: range ? '' : from, to: range ? '' : to, kind, q: search, links: unlinked ? 'none' : ''}).filter(([, v]) => v)).toString();

  async function upload(fd: FormData): Promise<{error: string} | {ok: true}> { 'use server'; const u = await requireUser(['owner', 'admin']); try { await createMemo(u, fd); return {ok: true}; } catch (e) { return {error: errorText(e)}; } }
  async function save(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); return attempt(async () => { await updateMemo(u, fd); return {path: cleanBack(fd), ok: 'মেমো আপডেট হয়েছে'}; }); }
  async function remove(fd: FormData) { 'use server'; const u = await requireUser(['owner', 'admin']); await finish(cleanBack(fd), async () => { await deleteMemo(u, String(fd.get('id'))); return 'মেমো মুছে ফেলা হয়েছে'; }); }

  const tools = (m: Memo) => <div className="flex flex-wrap gap-2">
    <PopupButton key={JSON.stringify([m.kind, m.date, m.note, m.links.map(l => l.id)])} label="✏️ লিংক / তথ্য বদলান" className="btn secondary" title="মেমোর তথ্য" subtitle={MEMO_KINDS[m.kind]}><StayForm action={save}><div className="space-y-3"><input type="hidden" name="id" value={m.id}/><input type="hidden" name="back" value={query}/><MemoFields kind={m.kind} links={m.links.map(no).join(', ')} date={m.date} note={m.note}/><button className={`${btnPrimary} w-full`}>💾 সেভ করুন</button></div></StayForm></PopupButton>
    {canDeleteEntries(user) && <form action={remove}><input type="hidden" name="id" value={m.id}/><input type="hidden" name="back" value={query}/><ConfirmButton message="এই মেমোর ছবিটি মুছবেন?" className="btn danger">মুছুন</ConfirmButton></form>}
  </div>;
  const links = (m: Memo) => m.links.length ? <ul className="space-y-1">{m.links.map(l => <li key={l.id} className="text-sm"><Link href={l.type === 'order' ? `/transactions/${l.id}` : `/expenses?q=E${l.no}&range=`} className="font-mono font-bold underline">{no(l)}</Link> {l.text} • <b>{taka(l.amount)}</b></li>)}</ul> : m.kind === 'general' ? null : <Chip className="bg-amber-50 text-amber-900 ring-amber-300">এখনো লিংক করা হয়নি</Chip>;

  if (target && kind) return <AppShell user={user}><div className="max-w-4xl space-y-5">
    <PageHeader title={`${no(target)} • ${MEMO_KINDS[kind]}`} subtitle={target.text} badge={taka(target.amount)} action={<><Link href={target.type === 'order' ? `/transactions?order=${target.no}` : `/expenses?q=E${target.no}&range=`} className="btn secondary">← {target.type === 'order' ? 'অর্ডারে ফিরুন' : 'খরচ খাতায় ফিরুন'}</Link><Link href="/memos" className="btn secondary">সব মেমো</Link></>}/>
    <Notice ok={q.ok} error={q.error}/>
    {memos.map(m => <Panel key={m.id} title={`মেমো • ${bnDate(m.date)}`} subtitle={[m.note, `আপলোড: ${m.by}`].filter(Boolean).join(' • ')}><div className="space-y-3">
      <a href={`/api/memos/${m.id}`} target="_blank" rel="noreferrer" title="পুরো ছবি খুলুন"><img src={`/api/memos/${m.id}`} alt={`${no(target)} এর ${MEMO_KINDS[kind]}`} className="mx-auto max-h-[80vh] w-auto max-w-full rounded-xl ring-1 ring-slate-200"/></a>
      {m.links.length > 1 && <div><p className="text-sm font-bold">এই মেমোর সাথে আরও লিংক করা আছে:</p>{links(m)}</div>}{tools(m)}</div></Panel>)}
    <Panel title={memos.length ? '➕ আরও ছবি যোগ করুন' : '📷 এই টাকার মেমো এখনো নেই, ছবি যোগ করুন'}><MemoUpload action={upload} back={`/memos?${query}`} kind={kind} links={no(target)} date={today()}/></Panel>
  </div></AppShell>;

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="মেমো ও ডকুমেন্ট" subtitle="মেমোর ছবি তুলে রাখুন। অর্ডার বা খরচের সাথে লিংক করলে সেখানকার টাকায় চাপলেই ছবি খুলবে।" badge={`${num(memos.length)} মেমো`} action={
      <PopupButton key={`${q.ok ?? ''}${memos[0]?.id ?? ''}`} label="📷 মেমোর ছবি যোগ করুন" className={btnPrimary} title="📷 নতুন মেমো" subtitle="ছবি নিজে থেকেই ছোট হয়ে সেভ হবে"><MemoUpload action={upload} back="/memos" kind={kind || 'purchase'} date={today()}/></PopupButton>}/>
    <Notice ok={q.ok} error={q.error}/>
    <RangeFilter path="/memos" {...{range, from, to, search}}>
      <Field label="কীসের মেমো"><select name="kind" defaultValue={kind} className={inputCls}><option value="">সব মেমো</option>{(Object.keys(MEMO_KINDS) as MemoKind[]).map(k => <option key={k} value={k}>{MEMO_KINDS[k]}</option>)}</select></Field>
      <Field label="লিংক"><select name="links" defaultValue={unlinked ? 'none' : ''} className={inputCls}><option value="">সব</option><option value="none">লিংক করা হয়নি</option></select></Field>
    </RangeFilter>
    <Panel title="মেমোর ছবি" subtitle={memos.length > LIMIT ? `সর্বশেষ ${num(LIMIT)}টি দেখাচ্ছে, বাকিগুলো দেখতে ফিল্টার দিন` : 'ছবিতে চাপলে বড় হয়ে খুলবে'}>{!memos.length ? <Empty text="কোনো মেমো নেই"/> : <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{memos.slice(0, LIMIT).map(m => <li key={m.id} className="space-y-2 rounded-2xl border border-slate-200 p-3">
      <a href={`/api/memos/${m.id}`} target="_blank" rel="noreferrer"><img src={`/api/memos/${m.id}?small=1`} loading="lazy" alt={`${MEMO_KINDS[m.kind]}, ${bnDate(m.date)}`} className="h-56 w-full rounded-xl bg-slate-100 object-contain"/></a>
      <p className="font-bold">{MEMO_KINDS[m.kind]}<span className="block text-sm font-normal text-slate-600">{[bnDate(m.date), m.note].filter(Boolean).join(' • ')}</span></p>{links(m)}{tools(m)}</li>)}</ul>}</Panel>
  </div></AppShell>;
}
