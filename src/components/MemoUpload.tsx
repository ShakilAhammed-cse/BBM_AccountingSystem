'use client';
import {useRouter} from 'next/navigation';
import {useEffect, useRef, useState} from 'react';
import {Field, btnPrimary, inputCls} from '@/components/ui';
import {MAX_PHOTO, MAX_THUMB, MEMO_KINDS, linkedTo, type MemoKind} from '@/lib/memo-meta';

const toJpeg = (img: HTMLImageElement, side: number, quality: number) => new Promise<Blob>((done, fail) => {
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  c.toBlob(b => (b ? done(b) : fail(Error('ছবিটি তৈরি করা যায়নি'))), 'image/jpeg', quality);
});
async function shrink(img: HTMLImageElement, side: number, max: number) {
  for (let i = 0; i < 6; i++) {
    const b = await toJpeg(img, side * 0.85 ** i, 0.8 - i * 0.05);
    if (b.size <= max) return b;
  }
  throw Error('ছবিটি ছোট করা যায়নি');
}
/** Phone photos are several MB. A memo stays readable at 1600 pixels, which takes about a tenth of that. */
async function prepare(file: File) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    try { await img.decode(); } catch { throw Error(`"${file.name}" ছবিটি খোলা যাচ্ছে না, JPG বা PNG ছবি দিন`); }
    return {photo: await shrink(img, 1600, MAX_PHOTO), thumb: await shrink(img, 360, MAX_THUMB)};
  } finally { URL.revokeObjectURL(url); }
}

/** Kind of memo and the numbers it is linked to. */
export function MemoFields({kind: first = 'purchase', links = '', date, note = ''}: {kind?: MemoKind; links?: string; date: string; note?: string}) {
  const [kind, setKind] = useState<MemoKind>(first), to = linkedTo(kind);
  return <>
    <Field label="কীসের মেমো *"><select name="kind" value={kind} onChange={e => setKind(e.target.value as MemoKind)} className={inputCls}>{Object.entries(MEMO_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
    {to && <Field label={to === 'order' ? 'কোন অর্ডারের (Order ID)' : 'খরচ খাতার কোন এন্ট্রি (E নম্বর)'} hint="একাধিক হলে কমা দিয়ে লিখুন। এখন না জানলে খালি রেখে পরে বসাতে পারবেন।"><input key={to} name="links" autoComplete="off" defaultValue={linkedTo(first) === to ? links : ''} placeholder={to === 'order' ? 'যেমন: 12, 15' : 'যেমন: E3, E4'} className={inputCls}/></Field>}
    <Field label="মেমোর তারিখ"><input type="date" name="date" defaultValue={date} className={inputCls}/></Field>
    <Field label="মন্তব্য / দোকানের নাম"><input name="note" maxLength={300} defaultValue={note} className={inputCls}/></Field>
  </>;
}

type Pending = {file: File; url: string};
export default function MemoUpload({action, back, ...fields}: {action: (fd: FormData) => Promise<{error: string} | {ok: true}>; back: string; kind?: MemoKind; links?: string; date: string}) {
  const router = useRouter(), [photos, setPhotos] = useState<Pending[]>([]), [busy, setBusy] = useState(''), [error, setError] = useState('');
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), []);
  const pick = (list: FileList | null) => {
    const added = [...(list ?? [])].map(file => ({file, url: URL.createObjectURL(file)}));
    urls.current.push(...added.map(a => a.url));
    setPhotos(p => [...p, ...added].slice(0, 20)); setError('');
  };
  async function save(form: HTMLFormElement) {
    if (busy) return;
    if (!photos.length) return setError('আগে মেমোর ছবি তুলুন বা বেছে নিন');
    const base = new FormData(form), total = photos.length;
    let left = photos, saved = 0;
    setError('');
    try {
      for (const p of photos) {
        setBusy(`${saved + 1}/${total} ছবি সেভ হচ্ছে…`);
        const {photo, thumb} = await prepare(p.file), fd = new FormData();
        for (const k of ['kind', 'links', 'date', 'note']) fd.set(k, base.get(k) ?? '');
        fd.set('photo', photo, 'memo.jpg'); fd.set('thumb', thumb, 'thumb.jpg');
        const r = await action(fd);
        if ('error' in r) throw Error(r.error);
        saved++; left = left.filter(x => x !== p);
      }
    } catch (e) {
      // What is saved leaves the list, so pressing save again does not store it twice.
      setPhotos(left); setBusy('');
      setError(`${saved ? `${saved}টি ছবি সেভ হয়েছে, বাকিগুলো হয়নি। ` : ''}${e instanceof Error && !('digest' in e) && e.name !== 'TypeError' ? e.message : 'সেভ করা যায়নি, ইন্টারনেট দেখে আবার চেষ্টা করুন'}`);
      if (saved) router.refresh();
      return;
    }
    setPhotos([]); setBusy('');
    router.push(`${back}${back.includes('?') ? '&' : '?'}ok=${encodeURIComponent(`${saved}টি মেমোর ছবি সেভ হয়েছে`)}`);
    router.refresh();
  }
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); void save(e.currentTarget); }}><fieldset disabled={!!busy} className="min-w-0 space-y-3">
    <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-emerald-400 bg-emerald-50 p-4 text-center font-bold text-emerald-800 focus-within:ring-2 focus-within:ring-emerald-500"><span aria-hidden className="text-4xl">📷</span>মেমোর ছবি তুলুন বা বেছে নিন<span className="text-sm font-normal">একসাথে একাধিক ছবি দেওয়া যায়</span>
      <input type="file" accept="image/*" multiple className="sr-only" onChange={e => { pick(e.target.files); e.target.value = ''; }}/></label>
    {photos.length > 0 && <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{photos.map((p, i) => <li key={p.url} className="relative"><img src={p.url} alt={`বাছাই করা ছবি ${i + 1}`} className="h-28 w-full rounded-xl object-cover ring-1 ring-slate-200"/><button type="button" aria-label={`ছবি ${i + 1} বাদ দিন`} onClick={() => setPhotos(photos.filter(x => x !== p))} className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-white">✕</button></li>)}</ul>}
    <MemoFields {...fields}/>
    <button className={`${btnPrimary} min-h-12 w-full`}>{busy || '💾 মেমো সেভ করুন'}</button></fieldset>
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-200">⚠️ {error}</p>}
  </form>;
}
