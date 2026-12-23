import Link from 'next/link';
import {revalidatePath} from 'next/cache';
import AppShell from '@/components/AppShell';
import StatusSelect from '@/components/StatusSelect';
import TransactionForm from '@/components/TransactionForm';
import {ConfirmButton, FilterForm} from '@/components/controls';
import {Card, Chip, Empty, ExcelLinks, Field, MiniBar, Notice, PageHeader, Panel, Stat, btnPrimary, inputCls} from '@/components/ui';
import {audit} from '@/lib/audit';
import {requireUser} from '@/lib/auth';
import {sum} from '@/lib/agg';
import {sql} from '@/lib/db';
import {DATE_PRESETS, can, digits, num, shortDate, taka, today} from '@/lib/domain';
import {STATUS_META} from '@/lib/format';
import {listOrders, type Order} from '@/lib/ledger';
import {ORDER_STATUSES, STATUS_LABEL, isOrderStatus, rateText} from '@/lib/order-meta';
import {setOrderStatus} from '@/lib/order-status';
import {activeStaff, allShops, finish, idParam, rangeFrom, type Query} from '@/lib/pages';
import {createTransaction, fieldsFor, orderFormOptions} from '@/lib/transactions';

const LIMIT = 500;

export default async function Orders({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(), q = await searchParams, isStaff = user.role === 'staff';
  const {range, from, to} = rangeFrom(q);
  const search = (q.search || '').trim(), product = (q.product || '').trim(), shop = idParam(q.shop);
  const staff = isStaff ? '' : q.staff === 'none' ? 'none' : idParam(q.staff);
  const status = isOrderStatus(q.status) ? q.status : '';
  const orderNo = digits(q.order || '').replace(/\D/g, '').slice(0, 12);
  const rows = await listOrders({from, to, search, product, shop, staff, status, orderNo: Number(orderNo) || undefined, mine: isStaff ? user.id : undefined});
  const shops = await allShops();
  const people = isStaff ? [] : await activeStaff();
  const rates = await sql`SELECT id, name, role, job_title, commission_type, commission_rate FROM users WHERE active = true ${isStaff ? sql`AND id = ${user.id}` : sql`AND role IN ('admin', 'staff')`} ORDER BY name`;
  const fields = await fieldsFor(user), options = await orderFormOptions(user);

  const of = (...s: string[]) => rows.filter(o => s.includes(o.status));
  const delivered = of('delivered'), counted = rows.filter(o => o.counted);
  const counters = rates.map((s: any) => {
    const mine = rows.filter(o => o.staff_id === s.id);
    return {...s, confirmed: mine.filter(o => o.status !== 'pending').length, delivered: mine.filter(o => o.status === 'delivered').length};
  });
  const most = Math.max(1, ...counters.map((c: any) => c.confirmed));
  const canEdit = can(user, 'edit_transactions'), canDelete = can(user, 'delete_transactions');
  const shown = rows.slice(0, LIMIT);

  async function add(fd: FormData) {
    'use server';
    const u = await requireUser();
    await finish('/transactions', async () => `অর্ডার #${(await createTransaction(fd, u)).order_no} খাতায় যুক্ত হয়েছে`);
  }
  async function remove(fd: FormData) {
    'use server';
    const u = await requireUser();
    await finish('/transactions', async () => {
      if (!can(u, 'delete_transactions')) throw Error('অনুমতি নেই');
      const id = idParam(String(fd.get('id')));
      const old = id && (await sql`SELECT * FROM transactions WHERE id = ${id} AND deleted_at IS NULL`)[0];
      if (!old) throw Error('অর্ডার পাওয়া যায়নি');
      await sql`UPDATE transactions SET deleted_at = now(), updated_by = ${u.id}, updated_at = now() WHERE id = ${id}`;
      await audit(u.id, 'delete', 'transaction', id, old, undefined);
      return `অর্ডার #${old.order_no} মুছে ফেলা হয়েছে`;
    });
  }
  async function changeStatus(fd: FormData) {
    'use server';
    await setOrderStatus(await requireUser(), String(fd.get('id') ?? ''), fd.get('status'));
    revalidatePath('/transactions');
  }

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="অর্ডার খাতা" subtitle="সব অর্ডারের লিস্ট ও এন্ট্রি। স্ট্যাটাস বদলালেই বিক্রয়, লাভ ও কমিশনের হিসাব নিজে থেকে বদলায়।" badge={`মোট ${num(rows.length)} অর্ডার`} action={isStaff ? undefined : <><ExcelLinks query="scope=all"/><a className="btn secondary" download href={`/api/export?${new URLSearchParams({order: orderNo, from, to, search, product, shop, staff, status})}`}>⬇️ এই লিস্ট (এক্সেল)</a></>}/>
    <Notice ok={q.ok} error={q.error}/>
    <a href="#list" className="btn secondary w-full xl:!hidden">⬇️ অর্ডার লিস্টে যান</a>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat label="মোট অর্ডার ভ্যালু" value={taka(sum(rows, o => o.sale))} tone="blue" icon="🧾"/>
      <Stat label="ডেলিভার্ড ভ্যালু" value={taka(sum(delivered, o => o.sale))} sub={`${num(delivered.length)}টি ডেলিভারি`} tone="green" icon="🚚"/>
      <Stat label="কনফার্ম / শিপড" value={num(of('confirmed', 'shipped').length)} tone="indigo" icon="✅"/>
      <Stat label="পেন্ডিং" value={num(of('pending').length)} icon="⏳"/>
      <Stat label="বাতিল / রিটার্ন" value={num(of('cancelled', 'returned').length)} tone="red" icon="↩️"/>
    </div>

    <div className="grid items-start gap-4 xl:grid-cols-[400px_minmax(0,1fr)]">
      <Panel title="🆕 নতুন অর্ডার এন্ট্রি" subtitle="খাতা থেকে অর্ডার তুলুন">
        <form action={add} key={q.ok}><TransactionForm narrow fields={fields} {...options} staffRequired canSetStatus={canEdit} defaults={{date: today(), extra: '0', staff_id: user.role === 'owner' ? '' : user.id}}/>
          <button className={`${btnPrimary} mt-3 w-full`}>💾 অর্ডার সেভ করুন</button></form>
      </Panel>
      <div className="space-y-4">
        <Card className="p-4"><FilterForm key={JSON.stringify({...q, ok: 0, error: 0})} className="grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
          <Field label="Order ID"><input name="order" defaultValue={orderNo} inputMode="numeric" list="order-ids" className={inputCls}/></Field>
          <datalist id="order-ids">{rows.slice(0, 300).map(o => <option key={o.id} value={o.order_no}/>)}</datalist>
          <Field label="সময়"><select name="range" defaultValue={range} className={inputCls}><option value="">সব / নির্দিষ্ট তারিখ</option>{DATE_PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="থেকে"><input name="from" type="date" defaultValue={range ? '' : from} className={inputCls}/></Field>
          <Field label="পর্যন্ত"><input name="to" type="date" defaultValue={range ? '' : to} className={inputCls}/></Field>
          <Field label="দোকান"><select name="shop" defaultValue={shop} className={inputCls}><option value="">সব দোকান</option>{shops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="স্ট্যাটাস"><select name="status" defaultValue={status} className={inputCls}><option value="">সব স্ট্যাটাস</option>{ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></Field>
          {!isStaff && <Field label="স্টাফ"><select name="staff" defaultValue={staff} className={inputCls}><option value="">সব স্টাফ</option>{people.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="none">নির্ধারিত নয়</option></select></Field>}
          <Field label="নাম / মোবাইল"><input name="search" defaultValue={search} className={inputCls}/></Field>
          <Field label="পণ্য"><input name="product" defaultValue={product} className={inputCls}/></Field>
          <div className="flex gap-2"><button className={btnPrimary}>দেখুন</button><Link href="/transactions" className="btn secondary">রিসেট</Link></div>
        </FilterForm></Card>
        <Panel title="স্টাফভিত্তিক কনফার্ম ও ডেলিভারি কাউন্টার" subtitle="উপরের ফিল্টার অনুযায়ী, নিজে থেকে হিসাব হয়">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{counters.map((s: any) => <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="text-sm font-bold text-slate-800">{s.name}</p><p className="text-[13px] text-slate-600">{s.job_title || s.role} • {rateText(s.commission_type, s.commission_rate)}</p>
            <div className="my-2 flex gap-2"><Chip className={STATUS_META.confirmed.chip}>কনফার্ম {num(s.confirmed)}</Chip><Chip className={STATUS_META.delivered.chip}>ডেলিভার্ড {num(s.delivered)}</Chip></div>
            <MiniBar value={s.confirmed} max={most} tone="bg-indigo-500"/></div>)}</div>
        </Panel>
      </div>
    </div>

    <div id="list" className="scroll-mt-16"><Panel title="Order List" subtitle={rows.length > LIMIT ? `সর্বশেষ ${num(LIMIT)}টি দেখাচ্ছে, বাকিগুলো দেখতে ফিল্টার দিন` : 'স্ট্যাটাস পরিবর্তন করলেই সাথে সাথে সেভ হয়'} bodyClass="!px-0 !py-0">
      {!rows.length ? <Empty text="এই ফিল্টারে কোনো অর্ডার নেই"/> : <div className="table-wrap scroll-hint max-h-[760px] !rounded-t-none !border-0"><table className="sheet">
        <thead className="sticky top-0 z-10"><tr><th>Order ID</th><th>Date</th><th>Shop</th><th>Customer Name</th><th>Mobile</th><th>Product Details</th><th>Purchase</th><th>Extra Expenses</th><th>Selling Price</th><th>Staff Commission</th><th>Net Profit</th><th>Selling Staff</th><th>Order Status</th><th>অ্যাকশন</th></tr></thead>
        <tbody>{shown.map(o => <Row key={o.id} o={o}/>)}</tbody>
        <tfoot><tr><td colSpan={6}>মোট (পেন্ডিং, বাতিল ও রিটার্ন বাদে {num(counted.length)}টি)</td><td>{taka(sum(counted, o => o.purchase))}</td><td>{taka(sum(counted, o => o.extra))}</td><td>{taka(sum(counted, o => o.sale))}</td><td>{taka(sum(counted, o => o.commission))}</td><td>{taka(sum(counted, o => o.net))}</td><td colSpan={3}/></tr></tfoot>
      </table></div>}
    </Panel></div>
  </div></AppShell>;

  function Row({o}: {o: Order}) {
    const small = 'block text-[13px] text-slate-600';
    return <tr className={o.counted ? 'hover:bg-emerald-50/40' : 'opacity-70'}>
      <td className="font-mono font-bold">#{o.order_no}</td><td>{shortDate(o.date)}</td><td>{o.shop}</td>
      <td className="font-semibold">{o.customer}{o.address && <span className={`${small} max-w-[200px] truncate font-normal`}>{o.address}</span>}</td><td>{o.phone}</td>
      <td>{o.product}{(o.quantity ?? 1) > 1 && <span className={small}>{num(o.quantity)} × {taka(o.unit_price)}</span>}{(o.courier || o.advance > 0) && <span className={small}>{[o.courier, o.advance > 0 && `অগ্রিম ${taka(o.advance)}`].filter(Boolean).join(' • ')}</span>}{o.notes && <span className="block max-w-[220px] truncate text-[13px] italic text-amber-600">📝 {o.notes}</span>}</td>
      <td>{taka(o.purchase)}</td><td>{taka(o.extra)}{o.courier_fee > 0 && <span className={small}>কুরিয়ার {taka(o.courier_fee)}</span>}</td>
      <td className="font-bold">{taka(o.sale)}{o.delivery_charge > 0 && <span className={`${small} font-normal`}>ডেলিভারি {taka(o.delivery_charge)}</span>}</td>
      <td className="text-rose-600">{taka(o.commission)}</td><td className={`font-bold ${o.net < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{taka(o.net)}</td>
      <td>{o.seller || <span className="text-slate-500">নির্ধারিত নয়</span>}</td>
      <td>{canEdit ? <StatusSelect id={o.id} value={o.status} action={changeStatus}/> : <Chip className={STATUS_META[o.status].chip}>{STATUS_LABEL[o.status]}</Chip>}{o.delivered_on && <span className={small}>{shortDate(o.delivered_on)}</span>}</td>
      <td><div className="actions">{canEdit && <Link className="btn secondary" href={`/transactions/${o.id}/edit`}>Edit</Link>}{canDelete && <form action={remove}><input type="hidden" name="id" value={o.id}/><ConfirmButton message={`অর্ডার #${o.order_no} মুছবেন?`} className="btn danger">Delete</ConfirmButton></form>}</div></td>
    </tr>;
  }
}
