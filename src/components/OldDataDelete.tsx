'use client';
import {useState, type ReactNode} from 'react';
import {StayForm} from '@/components/Popup';

/** The delete button stays off until the box is ticked and the words are typed. The server checks both again. */
export default function OldDataDelete({action, words, label, children}: {action: (fd: FormData) => Promise<{error: string}>; words: string; label: string; children: ReactNode}) {
  const [typed, setTyped] = useState(''), [saved, setSaved] = useState(false);
  const ready = saved && typed.trim().toLowerCase().replace(/\s+/g, ' ') === words;
  return <StayForm action={action} className="space-y-4">
    {children}
    <label className="flex min-h-11 items-center gap-3 text-base font-semibold text-slate-800"><input type="checkbox" name="saved" checked={saved} onChange={e => setSaved(e.target.checked)} className="h-6 w-6 shrink-0 accent-rose-600"/>এক্সেল ফাইল নামিয়েছি এবং খুলে দেখেছি</label>
    <label className="mt-3 block text-base text-slate-800">মুছতে চাইলে নিচের ঘরে লিখুন: <b className="select-all rounded bg-rose-100 px-2 py-0.5 text-rose-800">{words}</b>
      <input name="confirm" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="mt-2 block w-full max-w-md rounded-xl border-2 border-rose-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-rose-500"/></label>
    <button disabled={!ready} className="mt-4 min-h-12 rounded-xl bg-rose-700 px-5 py-2.5 text-base font-bold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">{label}</button>
  </StayForm>;
}
