'use client';
import {useState} from 'react';
import SubmitButton from '@/components/SubmitButton';

type Person = {id: string; name: string; title: string; agent: boolean};
/** Ticks for whose reports are shown together. The choice is kept until it is changed. */
export default function StaffPick({people, shown, action}: {people: Person[]; shown: string[]; action: (fd: FormData) => Promise<void>}) {
  const [on, setOn] = useState(shown);
  const quick = (label: string, ids: string[]) => <button type="button" className="btn secondary" onClick={() => setOn(ids)}>{label}</button>;
  return <form action={action} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-[17px] font-bold text-slate-800">👥 কার কার রিপোর্ট দেখবেন</h2><div className="flex gap-2">{quick('শুধু কল এজেন্ট', people.filter(p => p.agent).map(p => p.id))}{quick('সবাই', people.map(p => p.id))}</div></div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{people.map(p => <label key={p.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 ${on.includes(p.id) ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200'}`}>
      <input type="checkbox" name="staff" value={p.id} checked={on.includes(p.id)} onChange={e => setOn(e.target.checked ? [...on, p.id] : on.filter(x => x !== p.id))} className="h-5 w-5 shrink-0 accent-emerald-600"/>
      <span className="min-w-0"><b className="block truncate text-base text-slate-800">{p.name}</b><span className="block truncate text-[13px] text-slate-600">{p.title}</span></span></label>)}</div>
    <div className="mt-3 flex flex-wrap items-center gap-3">{on.length > 0 && <SubmitButton className="btn" busy="আসছে…">{`বাছাই করা ${on.length} জনের রিপোর্ট দেখুন`}</SubmitButton>}<span className="text-sm text-slate-600">{on.length ? 'বাছাই মনে থাকবে, পরে আবার বদলাতে পারবেন।' : 'অন্তত একজনকে বাছুন।'}</span></div>
  </form>;
}
