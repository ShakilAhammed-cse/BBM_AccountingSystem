import type {FieldRow} from '@/lib/transactions';
import {ORDER_STATUSES, STATUS_LABEL, effectiveStatus} from '@/lib/order-meta';
import {COURIERS} from '@/lib/format';
import {LiveTotal} from '@/components/controls';

type Option = {id: string; name: string};
type Props = {
  fields: FieldRow[]; defaults?: Record<string, any>; products?: string[]; shops?: Option[]; staff?: Option[];
  staffRequired?: boolean; canSetStatus?: boolean; narrow?: boolean;
};
const taka = (paisa: unknown) => String(Number(paisa ?? 0) / 100);

export default function TransactionForm({fields, defaults: d = {}, products = [], shops = [], staff = [], staffRequired = false, canSetStatus = false, narrow = false}: Props) {
  const saved = !!d.id;
  const byId = Object.fromEntries(fields.map(f => [f.id, f]));
  // `sale` and `extra` are stored as totals; the form shows the unit price and the non-courier part.
  const values: Record<string, any> = saved ? {
    ...d, purchase: taka(d.purchase), extra: taka(Number(d.extra) - Number(d.courier_fee)),
    sale: taka(d.unit_price ?? Number(d.sale) - Number(d.delivery_charge)),
  } : d;
  const value = (id: string) => values[id] ?? d.custom?.[id] ?? '';

  const input = (id: string, {type = 'text', suffix = ''}: {type?: string; suffix?: string} = {}) => {
    const f = byId[id];
    if (!f?.enabled) return null;
    const common = {name: id, required: f.required, defaultValue: value(id)};
    return <div className={id === 'notes' ? 'field full' : 'field'} key={id}><label>{f.label}{suffix}{f.required ? ' *' : ''}</label>
      {id === 'product' && products.length ? <><input {...common} list="product-list"/><datalist id="product-list">{products.map(p => <option key={p} value={p}/>)}</datalist></>
        : f.type === 'select' ? <select {...common}><option value="">নির্বাচন করুন</option>{(f.options || []).map(o => <option key={o}>{o}</option>)}</select>
        : id === 'notes' ? <textarea {...common}/>
        : <input {...common} type={type} inputMode={['purchase', 'extra', 'sale'].includes(id) ? 'decimal' : undefined}/>}</div>;
  };
  const amount = (name: string, label: string) => <div className="field"><label>{label}</label><input name={name} inputMode="decimal" defaultValue={saved ? taka(d[name]) : '0'}/></div>;
  const single = staff.length === 1;
  const status = saved ? effectiveStatus(d.order_status) : 'confirmed';

  return <div className={narrow ? 'form-grid narrow' : 'form-grid'}>
    {d.order_no && <div className="field"><label>Order ID</label><input value={`#${d.order_no}`} readOnly/></div>}
    {input('date', {type: 'date'})}
    <div className="field"><label>দোকান *</label><select name="shop_id" required defaultValue={d.shop_id || (shops.length === 1 ? shops[0].id : '')}><option value="">দোকান নির্বাচন করুন</option>{shops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    <div className="field"><label>স্টাফ (কে অর্ডারটি নিয়েছে){staffRequired ? ' *' : ''}</label><select name="staff_id" required={staffRequired} defaultValue={d.staff_id || (single ? staff[0].id : '')}>{!single && <option value="">স্টাফ নির্বাচন করুন</option>}{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    <div className="field"><label>অর্ডার স্ট্যাটাস</label>{canSetStatus ? <select name="order_status" defaultValue={status}>{ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select> : <input value={STATUS_LABEL[status]} readOnly/>}</div>
    {canSetStatus && <div className="field"><label>ডেলিভারির তারিখ (ডেলিভার্ড হলে)</label><input type="date" name="delivered_on" defaultValue={d.delivered_on ?? (saved && status === 'delivered' ? d.date : '')}/></div>}
    {input('customer')}{input('phone', {type: 'tel'})}
    <div className="field full"><label>ঠিকানা</label><input name="address" defaultValue={d.address ?? ''} placeholder="জেলা, এলাকা"/></div>
    {input('product')}
    <div className="field"><label>পরিমাণ</label><input name="quantity" inputMode="numeric" defaultValue={d.quantity ?? 1}/></div>
    {input('sale', {suffix: ' (প্রতি পিস)'})}{input('purchase', {suffix: ' (মোট)'})}
    {amount('delivery_charge', 'ডেলিভারি চার্জ (কাস্টমার দেবে)')}{amount('courier_fee', 'কুরিয়ার ফি (আমাদের খরচ)')}
    {input('extra')}{amount('advance', 'অগ্রিম পেমেন্ট')}
    <div className="field"><label>কুরিয়ার</label><input name="courier" list="courier-list" defaultValue={d.courier ?? ''} placeholder="যেমন: Steadfast"/><datalist id="courier-list">{COURIERS.map(c => <option key={c} value={c}/>)}</datalist></div>
    <div className="field"><label>মোট বিক্রয়মূল্য</label><LiveTotal price="sale" initial={saved ? Number(d.sale) : 0}/></div>
    {fields.filter(f => !f.builtin).map(f => {
      const common = {name: f.id, required: f.required, defaultValue: value(f.id)};
      return <div className="field" key={f.id}><label>{f.label}{f.required ? ' *' : ''}</label>{f.type === 'select' ? <select {...common}><option value="">নির্বাচন করুন</option>{(f.options || []).map(o => <option key={o}>{o}</option>)}</select> : <input {...common} type={f.type === 'date' ? 'date' : 'text'}/>}</div>;
    })}
    {input('notes')}
  </div>;
}
