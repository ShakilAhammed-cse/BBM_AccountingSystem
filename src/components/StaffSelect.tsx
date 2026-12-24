'use client';
/** Row-level selling staff dropdown: saves as soon as someone is picked. */
export default function StaffSelect({id, value, name, staff, action}: {id: string; value: string | null; name: string | null; staff: {id: string; name: string}[]; action: (fd: FormData) => Promise<void>}) {
  const options = value && !staff.some(s => s.id === value) ? [{id: value, name: name ?? '—'}, ...staff] : staff;
  return <form action={action} key={id + value}><input type="hidden" name="id" value={id}/>
    <select name="staff" defaultValue={value ?? ''} aria-label="Selling Staff" className="max-w-[170px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm font-semibold text-slate-700" onChange={e => e.currentTarget.form?.requestSubmit()}>
      {!value && <option value="">নির্ধারিত নয়</option>}{options.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select><noscript><button className="btn secondary">Save</button></noscript></form>;
}
