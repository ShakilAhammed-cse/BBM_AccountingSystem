'use client';
import {useRef, useState} from 'react';
import {CancelText, OpenInPathao, type LiveParcel} from '@/components/PathaoCancel';
import {Dialog} from '@/components/Popup';
import {ORDER_STATUSES, STATUS_LABEL, type OrderStatus} from '@/lib/order-meta';
import {STATUS_META} from '@/lib/format';

/** Row-level status dropdown: saves as soon as a new status is picked. With a parcel still running at Pathao, Cancelled first shows a reminder. */
export default function StatusSelect({id, value, action, parcel}: {id: string; value: OrderStatus; action: (fd: FormData) => Promise<void>; parcel?: LiveParcel}) {
  const form = useRef<HTMLFormElement>(null), select = useRef<HTMLSelectElement>(null), [asking, ask] = useState(false);
  const save = () => { ask(false); form.current?.requestSubmit(); };
  const leave = () => { ask(false); if (select.current) select.current.value = value; };
  return <><form ref={form} action={action} key={id + value}>
    <input type="hidden" name="id" value={id}/>
    <select ref={select} name="status" defaultValue={value} aria-label="অর্ডার স্ট্যাটাস" className={`rounded-lg px-2 py-1 text-xs font-bold outline-none ring-1 ${STATUS_META[value].chip}`}
      onChange={e => (parcel && e.currentTarget.value === 'cancelled' ? ask(true) : e.currentTarget.form?.requestSubmit())}>
      {ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
    </select>
    <noscript><button className="btn secondary">Save</button></noscript>
  </form>
  {parcel && <Dialog title="অর্ডার বাতিল করছেন" open={asking} onClose={leave}>
    <div className="notice error whitespace-normal text-left"><CancelText parcel={parcel}/></div>
    <div className="mt-4 flex flex-wrap gap-2"><OpenInPathao parcel={parcel} onClick={save}/>
      <button type="button" className="btn danger" onClick={save}>শুধু এখানে বাতিল করুন</button><button type="button" className="btn secondary" onClick={leave}>ফিরে যান</button></div>
    <p className="mt-3 whitespace-normal text-left text-sm text-slate-600">Open in Pathao চাপলে এখানে বাতিল সেভ হবে, আর পাঠাওয়ের ওই অর্ডারের পেজ নতুন ট্যাবে খুলবে।</p>
  </Dialog>}</>;
}
