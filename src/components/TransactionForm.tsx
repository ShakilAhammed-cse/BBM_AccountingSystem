import type {FieldRow} from '@/lib/transactions';
import {ORDER_STATUSES, STATUS_LABEL, effectiveStatus} from '@/lib/order-meta';
import {COURIERS} from '@/lib/format';
import ShopPicker from '@/components/ShopPicker';
import OrderMoney from '@/components/OrderMoney';
import {CancelNotice} from '@/components/PathaoCancel';
import {parcelEnded} from '@/lib/pathao-meta';
import type {StaffOption} from '@/lib/transactions';

type Option = {id: string; name: string};
type Props = {
  fields: FieldRow[]; defaults?: Record<string, any>; products?: string[]; shops?: Option[]; subcategories?: (Option & {shop_id: string})[]; staff?: StaffOption[];
  staffRequired?: boolean; canSetStatus?: boolean; canSetCommission?: boolean; status?: string;
};
const taka = (paisa: unknown) => String(Number(paisa ?? 0) / 100);

export default function TransactionForm({fields, defaults: d = {}, products = [], shops = [], subcategories = [], staff = [], staffRequired = false, canSetStatus = false, canSetCommission = false, status: startStatus = 'confirmed'}: Props) {
  const saved = !!d.id;
  const byId = Object.fromEntries(fields.map(f => [f.id, f]));
  // `sale` and `extra` are stored as totals; the form shows the unit price and the non-courier part.
  const values: Record<string, any> = saved ? {
    ...d, purchase: taka(d.purchase), extra: taka(Number(d.extra) - Number(d.courier_fee) - Number(d.other_cost)),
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
  const status = saved ? effectiveStatus(d.order_status) : startStatus;

  return <div className="space-y-4">{saved && <><input type="hidden" name="seen_status" value={status}/><input type="hidden" name="seen_courier_fee" value={taka(d.courier_fee)}/></>}<div className="form-grid">
    {input('date', {type: 'date'})}
    <ShopPicker shops={shops} subcategories={subcategories} shop={d.shop_id || (shops.length === 1 ? shops[0].id : '')} subcategory={d.subcategory_id ?? ''}/>
    <div className="field"><label>স্টাফ (কে অর্ডারটি নিয়েছে){staffRequired ? ' *' : ''}</label><select name="staff_id" required={staffRequired} defaultValue={d.staff_id || (single ? staff[0].id : '')}>{!single && <option value="">স্টাফ নির্বাচন করুন</option>}{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    <div className="field"><label>অর্ডার স্ট্যাটাস</label>{canSetStatus ? <select name="order_status" defaultValue={status}>{ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select> : <input value={STATUS_LABEL[status as 'confirmed']} readOnly/>}</div>
    {canSetStatus && <div className="field"><label>ডেলিভারির তারিখ (ডেলিভার্ড হলে)</label><input type="date" name="delivered_on" defaultValue={d.delivered_on ?? (saved && status === 'delivered' ? d.date : '')}/></div>}
    {canSetStatus && d.parcel_consignment && status !== 'cancelled' && !parcelEnded(d.parcel_status) && <CancelNotice parcel={{consignment: d.parcel_consignment, account: d.parcel_account}}/>}
    {input('customer')}{input('phone', {type: 'tel'})}
    <div className="field full"><label>ঠিকানা</label><input name="address" defaultValue={d.address ?? ''} placeholder="বাসা, রোড, এলাকা, জেলা"/></div>
    {input('product')}
    <div className="field"><label>পরিমাণ</label><input name="quantity" inputMode="numeric" defaultValue={d.quantity ?? 1}/></div>
    <div className="field"><label>ওজন (কেজি, না লিখলে ০.৫)</label><input name="weight" inputMode="decimal" defaultValue={d.weight_grams ? d.weight_grams / 1000 : ''}/></div>
    {input('sale', {suffix: ' (প্রতি পিস)'})}{input('purchase', {suffix: ' (মোট)'})}
    {amount('delivery_charge', 'ডেলিভারি চার্জ (কাস্টমার দেবে)')}{amount('courier_fee', 'কুরিয়ার ফি, COD ফি সহ (আমাদের খরচ)')}
    {input('extra')}{amount('advance', 'অগ্রিম পেমেন্ট')}
    <div className="field"><label>কুরিয়ার</label><input name="courier" list="courier-list" defaultValue={d.courier ?? ''} placeholder="যেমন: Steadfast"/><datalist id="courier-list">{COURIERS.map(c => <option key={c} value={c}/>)}</datalist></div>
    {fields.filter(f => !f.builtin).map(f => {
      const common = {name: f.id, required: f.required, defaultValue: value(f.id)};
      return <div className="field" key={f.id}><label>{f.label}{f.required ? ' *' : ''}</label>{f.type === 'select' ? <select {...common}><option value="">নির্বাচন করুন</option>{(f.options || []).map(o => <option key={o}>{o}</option>)}</select> : <input {...common} type={f.type === 'date' ? 'date' : 'text'}/>}</div>;
    })}
    {input('notes')}
    </div>
    <fieldset className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"><legend className="px-1 text-sm font-bold text-slate-700">অর্ডার লিস্টের অন্যান্য ঘর</legend><div className="form-grid">
      <div className="field"><label>Order ID</label><input value={d.order_no ? `#${d.order_no}` : 'সেভ করলে নিজে থেকে বসবে'} readOnly/></div>
      <div className="field"><label>Consignment ID (অন্য কুরিয়ারের)</label><input name="consignment_no" maxLength={100} defaultValue={d.consignment_no ?? ''} placeholder="পাঠাওয়ে পাঠালে নিজে থেকে আসবে"/></div>
      {amount('other_cost', 'Other Cost')}
      <div className="field"><label>COD Amount</label><input name="cod_amount" inputMode="decimal" defaultValue={d.cod_amount == null ? '' : taka(d.cod_amount)} placeholder="খালি রাখলে মোট − অগ্রিম"/></div>
      {canSetCommission && <div className="field"><label>Staff Commission</label><input name="commission_manual" inputMode="decimal" defaultValue={d.commission_manual == null ? '' : taka(d.commission_manual)} placeholder="খালি রাখলে স্টাফের রেট"/></div>}
    </div></fieldset>
    <OrderMoney rates={staff.map(({id, commission_type, commission_rate}) => ({id, commission_type, commission_rate}))}/>
  </div>;
}
