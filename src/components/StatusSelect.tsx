'use client';
import {ORDER_STATUSES, STATUS_LABEL, type OrderStatus} from '@/lib/order-meta';
import {STATUS_META} from '@/lib/format';

/** Row-level status dropdown: saves as soon as a new status is picked. */
export default function StatusSelect({id, value, action}: {id: string; value: OrderStatus; action: (fd: FormData) => Promise<void>}) {
  return <form action={action} key={id + value}>
    <input type="hidden" name="id" value={id}/>
    <select name="status" defaultValue={value} aria-label="অর্ডার স্ট্যাটাস" className={`rounded-lg px-2 py-1 text-xs font-bold outline-none ring-1 ${STATUS_META[value].chip}`}
      onChange={e => e.currentTarget.form?.requestSubmit()}>
      {ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
    </select>
    <noscript><button className="btn secondary">Save</button></noscript>
  </form>;
}
