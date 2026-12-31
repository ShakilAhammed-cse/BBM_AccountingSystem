'use client';
import {useEffect, useState} from 'react';
import {Dialog} from '@/components/Popup';
import SubmitButton from '@/components/SubmitButton';
import {leaves, type Group} from '@/lib/report-items';

const box = 'h-5 w-5 shrink-0 accent-emerald-600';
/** Tick boxes in groups. A line with parts ticks or clears all its parts. */
function Boxes({groups, on, set}: {groups: Group[]; on: string[]; set: (keys: string[]) => void}) {
  const put = (keys: string[], add: boolean) => set(add ? [...new Set([...on, ...keys])] : on.filter(k => !keys.includes(k)));
  // A plain function, not a component: as one it would be rebuilt on every tick and lose the keyboard focus.
  const line = (label: string, keys: string[], bold = false) => {
    const n = keys.filter(k => on.includes(k)).length;
    return <label key={label} className={`flex min-h-10 cursor-pointer items-center gap-3 text-base ${bold ? 'font-bold text-slate-900' : 'text-slate-800'}`}><input type="checkbox" className={box} checked={n === keys.length} ref={el => { if (el) el.indeterminate = n > 0 && n < keys.length; }} onChange={() => put(keys, n < keys.length)}/>{label}</label>;
  };
  const all = leaves(groups);
  return <>
    <div className="mb-3 flex gap-2"><button type="button" className="btn secondary" onClick={() => set(all)}>সব বাছুন</button><button type="button" className="btn secondary" onClick={() => set([])}>সব বাদ দিন</button></div>
    <div className="grid gap-4 sm:grid-cols-2">{groups.map(g => <section key={g.title} className="rounded-xl border border-slate-200 px-4 py-3">
      {line(g.title, leaves([g]), true)}
      <div className="border-t border-slate-100 pt-1">{g.items.map(i => <div key={i.key}>{line(i.label, leaves([{title: '', items: [i]}]))}
        {i.subs && <div className="ml-8 grid grid-cols-2 gap-x-3">{i.subs.map(s => line(s.label, [`${i.key}.${s.key}`]))}</div>}</div>)}</div></section>)}</div>
  </>;
}

/** Popup for choosing what goes into the Excel file. The last choice is offered again on this device. */
export function ExcelPicker({groups, query, note, className}: {groups: Group[]; query: string; note?: string; className?: string}) {
  const [open, setOpen] = useState(false), [on, setOn] = useState<string[]>([]);
  useEffect(() => {
    try { const all = leaves(groups), old = JSON.parse(localStorage.getItem('excel-pick') ?? '[]'); if (Array.isArray(old)) setOn(old.filter(k => all.includes(k))); } catch { /* start empty */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const set = (keys: string[]) => { setOn(keys); try { localStorage.setItem('excel-pick', JSON.stringify(keys)); } catch { /* not kept */ } };
  return <><button type="button" className={className} onClick={() => setOpen(true)}>⬇️ এক্সেল ডাউনলোড (বেছে নিন)</button>
    <Dialog wide title="এক্সেলে কী কী চান" subtitle="টিক দেওয়া হিসাবগুলোই ফাইলে আসবে, প্রতিটা আলাদা শিটে" open={open} onClose={() => setOpen(false)}>
      {note && <p className="mb-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900">{note}</p>}
      <Boxes groups={groups} on={on} set={set}/>
      <div className="sticky -bottom-4 -mx-5 -mb-4 mt-4 border-t border-slate-200 bg-white px-5 py-3">{on.length ? <a className="btn min-h-12" download href={`/api/export/excel?${query}&only=${on.join(',')}`}>⬇️ ডাউনলোড করুন</a> : <p className="py-3 text-base font-semibold text-slate-600">অন্তত একটা হিসাবে টিক দিন।</p>}</div>
    </Dialog></>;
}

/** Popup for choosing what the page itself shows. Kept for this user until changed. */
export function ViewPicker({groups, shown, action, className}: {groups: Group[]; shown: string[]; action: (fd: FormData) => Promise<void>; className?: string}) {
  const [open, setOpen] = useState(false), [on, setOn] = useState(shown);
  return <><button type="button" className={className} onClick={() => setOpen(true)}>☑️ পাতায় কী দেখাবে</button>
    <Dialog wide title="রিপোর্ট পাতায় কী কী দেখাবে" subtitle="চার্ট ও ছক ইচ্ছামতো দেখান বা লুকান, হিসাব বদলাবে না" open={open} onClose={() => setOpen(false)}>
      <form action={action}><Boxes groups={groups} on={on} set={setOn}/>{on.map(k => <input key={k} type="hidden" name="show" value={k}/>)}
        <div className="sticky -bottom-4 -mx-5 -mb-4 mt-4 border-t border-slate-200 bg-white px-5 py-3"><SubmitButton className="btn min-h-12" busy="সেভ হচ্ছে…">সেভ করে দেখুন</SubmitButton></div></form>
    </Dialog></>;
}
