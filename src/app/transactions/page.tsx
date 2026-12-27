import Link from 'next/link';
import {revalidatePath} from 'next/cache';
import AppShell from '@/components/AppShell';
import BulkImport from '@/components/BulkImport';
import MemoAmount from '@/components/MemoAmount';
import OrderDetail from '@/components/OrderDetail';
import {PagePopup, PopupButton, StayForm} from '@/components/Popup';
import {OpenInPathao} from '@/components/PathaoCancel';
import StaffSelect from '@/components/StaffSelect';
import StatusSelect from '@/components/StatusSelect';
import TransactionForm from '@/components/TransactionForm';
import {ConfirmButton, FilterForm} from '@/components/controls';
import {Card, Chip, Empty, ExcelLinks, Field, MiniBar, Notice, PageHeader, Panel, Stat, btnGhost, btnPrimary, inputCls} from '@/components/ui';
import {audit} from '@/lib/audit';
import {requireUser} from '@/lib/auth';
import {sum} from '@/lib/agg';
import {canImport, importOrders} from '@/lib/bulk-import';
import {sql} from '@/lib/db';
import {DATE_PRESETS, can, digits, num, shortDate, taka, today} from '@/lib/domain';
import {STATUS_META, bnDateLong} from '@/lib/format';
import {listOrders, liveParcel, needsPrices, type Order} from '@/lib/ledger';
import {memoKeys} from '@/lib/memos';
import {ORDER_STATUSES, STATUS_LABEL, isOrderStatus, rateText} from '@/lib/order-meta';
import {setOrderStaff, setOrderStatus} from '@/lib/order-status';
import {bookParcel} from '@/lib/parcels';
import {pathaoConfig} from '@/lib/pathao';
import {TONE_CHIP, eventMeta} from '@/lib/pathao-meta';
import {activeStaff, allShops, attempt, finish, idParam, rangeFrom, type Query} from '@/lib/pages';
import {canManageRates} from '@/lib/performance';
import {createTransaction, editOptions, fieldsFor, orderFormOptions, updateTransaction} from '@/lib/transactions';

const LIMIT = 500;
const FILTERS = ['order', 'range', 'from', 'to', 'shop', 'status', 'staff', 'search', 'product'];
/** Order list address with the same filters, plus `extra`. */
function listPath(q: Record<string, string | undefined>, extra: Record<string, string> = {}) {
  const p = new URLSearchParams(FILTERS.filter(k => q[k]).map(k => [k, q[k]!]));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return `/transactions${p.size ? `?${p}` : ''}`;
}
const pathFrom = (fd: FormData) => listPath(Object.fromEntries(new URLSearchParams(String(fd.get('back') ?? ''))));

export default async function Orders({searchParams}: {searchParams: Promise<Query>}) {
  const user = await requireUser(), q = await searchParams, isStaff = user.role === 'staff';
  const {range, from, to} = rangeFrom(q);
  const search = (q.search || '').trim(), product = (q.product || '').trim(), shop = idParam(q.shop);
  const staff = isStaff ? '' : q.staff === 'none' ? 'none' : idParam(q.staff);
  const status = isOrderStatus(q.status) ? q.status : '';
  const orderNo = digits(q.order || '').replace(/\D/g, '').slice(0, 12), mine = isStaff ? user.id : undefined;
  const rows = await listOrders({from, to, search, product, shop, staff, status, orderNo: Number(orderNo) || undefined, mine});
  const shops = await allShops(), people = isStaff ? [] : await activeStaff();
  const rates = await sql`SELECT id, name, role, job_title, commission_type, commission_rate FROM users WHERE active = true ${isStaff ? sql`AND id = ${user.id}` : sql`AND role IN ('admin', 'staff')`} ORDER BY name`;
  const fields = await fieldsFor(user), options = await orderFormOptions(user);
  const memos = isStaff ? undefined : await memoKeys();
  const canEdit = can(user, 'edit_transactions'), canDelete = can(user, 'delete_transactions');

  const back = listPath(q), backQuery = back.split('?')[1] ?? '';
  const trackId = idParam(q.track), tracked = trackId ? (await listOrders({id: trackId, mine}))[0] : undefined;
  const edit = canEdit && idParam(q.edit) ? await editOptions(idParam(q.edit), user) : null;

  const counted = rows.filter(o => o.counted), shown = rows.slice(0, LIMIT);
  const total = {sale: sum(counted, o => o.sale), purchase: sum(counted, o => o.purchase), extra: sum(counted, extraOf), other: sum(counted, o => o.other_cost), courier: sum(counted, o => o.courier_fee),
    commission: sum(counted, o => o.commission), net: sum(counted, o => o.net), cod: sum(counted, o => o.cod)};
  const unpriced = rows.filter(needsPrices);
  const counters = rates.map((s: any) => {
    const own = rows.filter(o => o.staff_id === s.id);
    return {...s, confirmed: own.filter(o => o.status !== 'pending').length, delivered: own.filter(o => o.status === 'delivered').length};
  });
  const most = Math.max(1, ...counters.map((c: any) => c.confirmed));

  async function add(fd: FormData) {
    'use server';
    const u = await requireUser();
    let id = '';
    if (fd.get('send') !== 'pathao') return attempt(async () => ({path: pathFrom(fd), ok: `অর্ডার #${(await createTransaction(fd, u)).order_no} খাতায় যুক্ত হয়েছে`}));
    const failed = await attempt(async () => { id = (await createTransaction(fd, u)).id; throw Error(''); });
    if (!id) return failed;
    // The order is saved by now; a booking problem is shown on its own page, where it can be sent again.
    return finish(`/transactions/${id}`, () => bookParcel(u, id));
  }
  async function save(fd: FormData) {
    'use server';
    const u = await requireUser();
    return attempt(async () => {
      if (!can(u, 'edit_transactions')) throw Error('অনুমতি নেই');
      const row = await updateTransaction(idParam(String(fd.get('id'))), fd, u);
      return {path: pathFrom(fd), ok: `অর্ডার #${row.order_no} আপডেট হয়েছে`};
    });
  }
  async function importRows(text: string, allowRepeats: boolean) {
    'use server';
    const u = await requireUser();
    const result = await importOrders(u, String(text), allowRepeats === true);
    if (result.ok) revalidatePath('/transactions');
    return result;
  }
  async function remove(fd: FormData) {
    'use server';
    const u = await requireUser();
    await finish(pathFrom(fd), async () => {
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
  async function changeStaff(fd: FormData) {
    'use server';
    await setOrderStaff(await requireUser(), String(fd.get('id') ?? ''), String(fd.get('staff') ?? ''));
    revalidatePath('/transactions');
  }

  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="অর্ডার খাতা" subtitle="সব অর্ডার এক টেবিলে। Track চাপলে পুরো ডিটেইল, Edit চাপলে সব ঘর খুলবে।" badge={`${num(rows.length)} অর্ডার`} action={<>
      <PopupButton key={q.ok ?? ''} startOpen={q.new === '1'} label="➕ নতুন অর্ডার" className={btnPrimary} title="🆕 নতুন অর্ডার এন্ট্রি" subtitle="* দেওয়া ঘরগুলো লাগবেই। Net Profit নিজে থেকে হিসাব হবে।" wide>
        <StayForm action={add}><input type="hidden" name="back" value={backQuery}/>
          <TransactionForm fields={fields} {...options} staffRequired canSetStatus={canEdit} canSetCommission={canManageRates(user)} defaults={{date: today(), extra: '0', staff_id: user.role === 'owner' ? '' : user.id}}/>
          <div className="mt-4 flex flex-wrap gap-2"><button className={`${btnPrimary} min-h-12 flex-1`}>💾 অর্ডার সেভ করুন</button>
            {canEdit && pathaoConfig().ready && <button name="send" value="pathao" className="btn secondary flex-1">🚚 সেভ করে পাঠাওয়ে পাঠান</button>}</div></StayForm>
      </PopupButton>
      {canImport(user) && <PopupButton label="📥 বাল্ক ইমপোর্ট" className={btnGhost} title="📥 বাল্ক ইমপোর্ট" subtitle="এক্সেল বা পুরনো সফটওয়্যার থেকে একসাথে অনেক অর্ডার" wide><BulkImport action={importRows} shop={options.shops[0]?.name ?? ''}/></PopupButton>}
      {!isStaff && <ExcelLinks query="scope=all"/>}</>}/>
    <Notice ok={q.ok} error={q.error}/>
    {!isStaff && unpriced.length > 0 && <div className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200"><b>পাঠাও অ্যাপ থেকে আসা {num(unpriced.length)}টি অর্ডারে ক্রয়মূল্য বা স্টাফ বসানো বাকি:</b> {unpriced.slice(0, 12).map(o => `#${o.order_no}`).join(', ')}{unpriced.length > 12 ? ' …' : ''}। ক্রয়মূল্য না বসানো পর্যন্ত লাভ বেশি দেখাবে।</div>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
      <Stat label="Selling Price (মোট)" value={taka(total.sale)} sub={`${num(counted.length)}টি অর্ডার`} tone="green" icon="💵"/>
      <Stat label="Purchase Price" value={taka(total.purchase)} tone="amber" icon="📦"/>
      <Stat label="Extra + Other Cost" value={taka(total.extra + total.other)} tone="red" icon="🧾"/>
      <Stat label="Courier Charge" value={taka(total.courier)} tone="red" icon="🚚"/>
      <Stat label="Staff Commission" value={taka(total.commission)} tone="red" icon="🎖️"/>
      <Stat label="Net Profit" value={taka(total.net)} sub={`COD ${taka(total.cod)}`} tone={total.net >= 0 ? 'green' : 'red'} icon="🏆"/>
    </div>

    <Card className="p-4"><FilterForm key={backQuery} className="grid grid-cols-2 items-end gap-3 lg:grid-cols-5">
      <Field label="Order ID"><input name="order" defaultValue={orderNo} inputMode="numeric" list="order-ids" className={inputCls}/></Field>
      <datalist id="order-ids">{rows.slice(0, 300).map(o => <option key={o.id} value={o.order_no}/>)}</datalist>
      <Field label="স্ট্যাটাস"><select name="status" defaultValue={status} className={inputCls}><option value="">সব অর্ডার</option>{ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></Field>
      <Field label="দোকান"><select name="shop" defaultValue={shop} className={inputCls}><option value="">সব দোকান</option>{shops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      {!isStaff && <Field label="স্টাফ"><select name="staff" defaultValue={staff} className={inputCls}><option value="">সব স্টাফ</option>{people.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="none">নির্ধারিত নয়</option></select></Field>}
      <Field label="নাম / মোবাইল / Consignment"><input name="search" defaultValue={search} className={inputCls}/></Field>
      <Field label="পণ্য"><input name="product" defaultValue={product} className={inputCls}/></Field>
      <Field label="সময়"><select name="range" defaultValue={range} className={inputCls}><option value="">সব / নির্দিষ্ট তারিখ</option>{DATE_PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      <Field label="থেকে"><input name="from" type="date" defaultValue={range ? '' : from} className={inputCls}/></Field>
      <Field label="পর্যন্ত"><input name="to" type="date" defaultValue={range ? '' : to} className={inputCls}/></Field>
      <div className="flex gap-2"><button className={btnPrimary}>দেখুন</button><Link href="/transactions" className="btn secondary">রিসেট</Link></div>
    </FilterForm></Card>

    <Panel title="অর্ডার লিস্ট" subtitle={rows.length > LIMIT ? `সর্বশেষ ${num(LIMIT)}টি দেখাচ্ছে, বাকিগুলো দেখতে ফিল্টার দিন` : canEdit ? 'স্ট্যাটাস বা স্টাফ বদলালে সাথে সাথে সেভ হয়' : undefined} bodyClass="!px-0 !py-0">
      {!rows.length ? <Empty text="এই ফিল্টারে কোনো অর্ডার নেই"/> : <div className="table-wrap scroll-hint max-h-[760px] !rounded-t-none !border-0"><table className="sheet">
        <thead className="sticky top-0 z-10"><tr><th>Order ID</th><th>Date</th><th>Shop</th><th>Sub-Store</th><th>Customer Name ও Mobile</th><th>Product Details</th><th>Consignment ID</th><th>Purchase Price</th><th>Extra Expense</th><th>Other Cost</th><th>Selling Price</th><th>COD Amount</th><th>Selling Staff</th><th>Staff Commission</th><th>Order Status</th><th>Net Profit</th><th>Track / Edit</th></tr></thead>
        <tbody>{shown.map(o => <Row key={o.id} o={o}/>)}</tbody>
        <tfoot><tr><td colSpan={7}>মোট (পেন্ডিং, বাতিল ও রিটার্ন বাদে {num(counted.length)}টি)</td><td>{taka(total.purchase)}</td><td>{taka(total.extra + total.courier)}</td><td>{taka(total.other)}</td><td>{taka(total.sale)}</td><td>{taka(total.cod)}</td><td/><td>{taka(total.commission)}</td><td/><td>{taka(total.net)}</td><td/></tr></tfoot>
      </table></div>}
    </Panel>
    <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200"><b>Net Profit</b> = Selling Price − Purchase Price − Extra Expense − Other Cost − Courier Charge − Staff Commission। পাঠাওয়ের COD ফি Courier Charge-এর মধ্যেই ধরা আছে। Selling Price-এ কাস্টমারের দেওয়া ডেলিভারি চার্জও ধরা আছে।</p>

    {counters.length > 0 && <Panel title="স্টাফভিত্তিক কনফার্ম ও ডেলিভারি কাউন্টার" subtitle="উপরের ফিল্টার অনুযায়ী, নিজে থেকে হিসাব হয়">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{counters.map((s: any) => <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <p className="text-sm font-bold text-slate-800">{s.name}</p><p className="text-[13px] text-slate-600">{s.job_title || s.role} • {rateText(s.commission_type, s.commission_rate)}</p>
        <div className="my-2 flex gap-2"><Chip className={STATUS_META.confirmed.chip}>কনফার্ম {num(s.confirmed)}</Chip><Chip className={STATUS_META.delivered.chip}>ডেলিভার্ড {num(s.delivered)}</Chip></div>
        <MiniBar value={s.confirmed} max={most} tone="bg-indigo-500"/></div>)}</div>
    </Panel>}

    {tracked && <PagePopup key={`track-${tracked.id}`} closeTo={back} title={`🚚 অর্ডার #${tracked.order_no}`} subtitle={bnDateLong(tracked.date)}><OrderDetail o={tracked} canEdit={canEdit} editHref={listPath(q, {edit: tracked.id})}/></PagePopup>}
    {edit && <PagePopup key={`edit-${edit.row.id}`} keep wide closeTo={back} title={`✏️ অর্ডার #${edit.row.order_no} সম্পাদনা`} subtitle={edit.row.customer}>
      <StayForm action={save}><input type="hidden" name="back" value={backQuery}/><input type="hidden" name="id" value={edit.row.id}/>
        <TransactionForm fields={fields} products={edit.products} shops={edit.shops} subcategories={edit.subcategories} staff={edit.staff} canSetStatus canSetCommission={canManageRates(user)} defaults={edit.row}/>
        <button className={`${btnPrimary} mt-4 min-h-12 w-full`}>💾 পরিবর্তন সেভ করুন</button></StayForm></PagePopup>}
  </div></AppShell>;

  function Row({o}: {o: Order}) {
    const small = 'block text-[13px] text-slate-600', none = <span className="text-slate-500">—</span>;
    return <tr className={o.counted ? 'hover:bg-emerald-50/40' : 'opacity-70'}>
      <td className="font-mono font-bold">#{o.order_no}{o.parcel_origin === 'pathao' && <span className="mt-1 block font-sans"><Chip className="bg-rose-50 text-rose-800 ring-rose-300">পাঠাও অ্যাপ</Chip></span>}</td><td>{shortDate(o.date)}</td><td>{o.shop}</td><td>{o.subcategory || none}</td>
      <td className="font-semibold">{o.customer}<span className={`${small} font-normal`}>{o.phone || '—'}</span></td>
      <td><span className="block max-w-[220px] truncate" title={o.product}>{o.product}</span>{(o.quantity ?? 1) > 1 && <span className={small}>{num(o.quantity)} × {taka(o.unit_price)}</span>}{o.notes && <span className="block max-w-[220px] truncate text-[13px] text-amber-800" title={o.notes}>📝 {o.notes}</span>}</td>
      <td className="font-mono text-sm">{o.consignment_id || none}{o.parcel_state === 'booked' && <Link href={`/transactions/${o.id}`} className="mt-1 block font-sans"><Chip className={TONE_CHIP[eventMeta(o.parcel_status ?? '').tone ?? 'normal']}>{eventMeta(o.parcel_status ?? '').label}</Chip></Link>}</td>
      <td><MemoAmount kind="purchase" id={o.id} amount={o.purchase} memos={memos}/>{!o.purchase && needsPrices(o) && <span className="block text-[13px] font-semibold text-amber-800">ক্রয়মূল্য বসান</span>}</td><td><MemoAmount kind="extra" id={o.id} amount={extraOf(o) + o.courier_fee} memos={memos}/>{o.courier_fee > 0 && <span className={small}>কুরিয়ার {taka(o.courier_fee)} সহ</span>}{o.cod_fee > 0 && <span className={small}>(ডেলিভারি {taka(o.courier_fee - o.cod_fee)} + COD ফি {taka(o.cod_fee)})</span>}</td><td><MemoAmount kind="other" id={o.id} amount={o.other_cost} memos={memos}/></td>
      <td className="font-bold text-emerald-700">{taka(o.sale)}{o.delivery_charge > 0 && <span className={`${small} font-normal`}>ডেলিভারি {taka(o.delivery_charge)} সহ</span>}</td>
      <td className="font-semibold text-sky-700">{taka(o.cod)}{o.advance > 0 && <span className={`${small} font-normal`}>অগ্রিম {taka(o.advance)}</span>}</td>
      <td>{canEdit ? <StaffSelect id={o.id} value={o.staff_id} name={o.seller} staff={options.staff.map(({id, name}) => ({id, name}))} action={changeStaff}/> : o.seller || <span className="text-slate-600">নির্ধারিত নয়</span>}</td>
      <td className="text-rose-600">{taka(o.commission)}</td>
      <td>{canEdit ? <StatusSelect id={o.id} value={o.status} action={changeStatus} parcel={liveParcel(o)}/> : <Chip className={STATUS_META[o.status].chip}>{STATUS_LABEL[o.status]}</Chip>}{o.status === 'cancelled' && liveParcel(o) && <span className="mt-1 block text-[13px] font-semibold text-rose-700">⚠️ পাঠাওয়ে ক্যানসেল বাকি<OpenInPathao parcel={liveParcel(o)!} className="block text-sky-700 underline"/></span>}{o.delivered_on && <span className={small}>{shortDate(o.delivered_on)}</span>}</td>
      <td className={`font-extrabold ${o.net < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{taka(o.net)}</td>
      <td><div className="actions"><Link scroll={false} prefetch={false} className="btn secondary" href={listPath(q, {track: o.id})}>🚚 Track</Link>
        {canEdit && o.parcel_state !== 'booked' && (o.parcel_state || o.status === 'pending' || o.status === 'confirmed') && <Link prefetch={false} className="btn secondary" href={`/transactions/${o.id}`}>🛵 পাঠাও</Link>}
        {canEdit && <Link scroll={false} prefetch={false} className="btn secondary" href={listPath(q, {edit: o.id})}>✏️ Edit</Link>}
        {canDelete && <form action={remove}><input type="hidden" name="back" value={backQuery}/><input type="hidden" name="id" value={o.id}/><ConfirmButton message={`অর্ডার #${o.order_no} মুছবেন?`} className="btn danger">Delete</ConfirmButton></form>}</div></td>
    </tr>;
  }
}

/** Extra expense without the courier charge and other cost, which have their own columns. */
function extraOf(o: Order) { return o.extra - o.courier_fee - o.other_cost; }
