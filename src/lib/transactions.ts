import {sql} from './db';import {can,digits,money,validDate,today} from './domain';import type {User} from './domain';import {audit} from './audit';
import {effectiveStatus,isOrderStatus,type OrderStatus} from './order-meta';import {commissionSnapshot} from './order-status';
export type FieldRow={id:string;label:string;type:'text'|'number'|'select'|'date';required:boolean;enabled:boolean;options:string[];roles:string[];builtin:boolean};
export async function fieldsFor(user:User){const rows=await sql`SELECT * FROM custom_fields WHERE enabled=true ORDER BY builtin DESC,id`;return (rows as unknown as FieldRow[]).filter(f=>Array.isArray(f.roles)?f.roles.includes(user.role):true)}
export function str(fd:FormData,k:string){return String(fd.get(k)||'').trim()}
async function validateTransactionFields(fd:FormData,user:User,initial:Record<string,unknown>={}){const fields=await fieldsFor(user);const custom:Record<string,unknown>={...initial};for(const f of fields.filter(x=>!x.builtin)){const v=str(fd,f.id);if(f.required&&!v)throw Error(`${f.label} আবশ্যক`);custom[f.id]=f.type==='number'&&v?money(v):v}return custom}
function shopId(fd:FormData){const value=str(fd,'shop_id');if(!value)throw Error('দোকান নির্বাচন করুন');return value}
const optionalMoney=(fd:FormData,k:string)=>str(fd,k)?money(fd.get(k)):0;
/** The form asks for a unit price; `sale` and `extra` are stored as full totals. */
function amounts(fd:FormData,required:(id:string)=>boolean){
  const q=digits(str(fd,'quantity')||'1');
  if(!/^[1-9]\d{0,5}$/.test(q))throw Error('পরিমাণ সঠিকভাবে লিখুন');
  const quantity=Number(q),unit_price=required('sale')||str(fd,'sale')?money(fd.get('sale')):0;
  const delivery_charge=optionalMoney(fd,'delivery_charge'),courier_fee=optionalMoney(fd,'courier_fee');
  const other=required('extra')||str(fd,'extra')?money(fd.get('extra')):0;
  const sale=quantity*unit_price+delivery_charge;
  if(sale>999999999999)throw Error('পরিমাণ সীমার বাইরে');
  return {quantity,unit_price,delivery_charge,courier_fee,sale,extra:other+courier_fee};
}
async function builtins(fd:FormData,user:User){const fields=await fieldsFor(user);const required=(id:string)=>fields.find(f=>f.id===id)?.required===true;const dateValue=str(fd,'date');const customer=str(fd,'customer'),product=str(fd,'product');if(required('customer')&&!customer)throw Error('নাম আবশ্যক');if(required('product')&&!product)throw Error('পণ্যের বিবরণ আবশ্যক');if(required('date')&&!dateValue)throw Error('তারিখ আবশ্যক');return {date:dateValue?validDate(dateValue):today(),customer,phone:str(fd,'phone'),product,purchase:required('purchase')||str(fd,'purchase')?money(fd.get('purchase')):0,...amounts(fd,required),address:str(fd,'address'),courier:str(fd,'courier'),advance:optionalMoney(fd,'advance'),notes:str(fd,'notes')}}

/** Users who can be picked as the selling staff of an order. */
export async function sellingStaffOptions(user:User,includeId?:string|null){
  if(user.role==='staff')return [{id:user.id,name:user.name}];
  return (await sql`SELECT id,name FROM users WHERE active=true OR id=${includeId||null} ORDER BY (role='owner'),name`) as unknown as {id:string;name:string}[];
}
/** Staff always sell as themselves; others must pick an existing user. */
async function sellingStaff(fd:FormData,user:User,required:boolean){
  if(user.role==='staff')return user.id;
  const id=str(fd,'staff_id');
  if(!id){if(required)throw Error('বিক্রয়কারী স্টাফ নির্বাচন করুন');return null}
  const [row]=await sql`SELECT id FROM users WHERE id=${id}`;
  if(!row)throw Error('স্টাফ পাওয়া যায়নি');
  return id;
}
/** Only users allowed to edit orders may set a status other than Confirmed. */
function requestedStatus(fd:FormData,user:User,fallback:OrderStatus):OrderStatus{
  const v=str(fd,'order_status');
  if(!can(user,'edit_transactions'))return fallback;
  if(!v)return fallback;
  if(!isOrderStatus(v))throw Error('সঠিক অর্ডার স্ট্যাটাস দিন');
  return v;
}

/** Delivery date typed on the form; empty means `fallback`. */
function deliveryDate(fd:FormData,user:User,fallback:string){
  const v=can(user,'edit_transactions')?str(fd,'delivered_on'):'';
  return v?validDate(v):fallback;
}

export async function createTransaction(fd:FormData,user:User){const v=await builtins(fd,user);const shop=shopId(fd);const custom=await validateTransactionFields(fd,user);const allowed=user.role==='staff'?await sql`SELECT 1 FROM shops s JOIN shop_staff ss ON ss.shop_id=s.id WHERE s.id=${shop} AND s.active=true AND ss.user_id=${user.id}`:await sql`SELECT 1 FROM shops WHERE id=${shop} AND active=true`;if(!allowed.length)throw Error('এই দোকানে আপনার অনুমতি নেই');
  const staff=await sellingStaff(fd,user,true);const status=requestedStatus(fd,user,'confirmed');const commission=status==='delivered'?await commissionSnapshot(staff,v.sale-v.delivery_charge):null;
  const rows=await sql`INSERT INTO transactions(date,customer,phone,product,purchase,extra,sale,notes,custom,shop_id,created_by,staff_id,order_status,commission,address,quantity,unit_price,delivery_charge,courier,courier_fee,advance,delivered_on,status_updated_at) VALUES(${v.date},${v.customer},${v.phone},${v.product},${v.purchase},${v.extra},${v.sale},${v.notes},${sql.json(custom as never)},${shop},${user.id},${staff},${status},${commission},${v.address},${v.quantity},${v.unit_price},${v.delivery_charge},${v.courier},${v.courier_fee},${v.advance},${status==='delivered'?deliveryDate(fd,user,today()):null},now()) RETURNING *`;await audit(user.id,'create','transaction',String(rows[0].id),undefined,rows[0]);return rows[0]}

export async function updateTransaction(id:string,fd:FormData,user:User){const old=(await sql`SELECT *,date::text date,delivered_on::text delivered_on FROM transactions WHERE id=${id} AND deleted_at IS NULL`)[0];if(!old)throw Error('লেনদেন পাওয়া যায়নি');const v=await builtins(fd,user);const shop=shopId(fd);const custom=await validateTransactionFields(fd,user,(old.custom||{}) as Record<string,unknown>);const allowed=user.role==='staff'?await sql`SELECT 1 FROM shops s JOIN shop_staff ss ON ss.shop_id=s.id WHERE s.id=${shop} AND s.active=true AND ss.user_id=${user.id}`:await sql`SELECT 1 FROM shops WHERE id=${shop} AND active=true`;if(!allowed.length)throw Error('এই দোকানে আপনার অনুমতি নেই');
  const oldStatus:OrderStatus=effectiveStatus(old.order_status);
  const staff=(await sellingStaff(fd,user,false))??old.staff_id??null;
  const requested=requestedStatus(fd,user,oldStatus);
  // An old order with no saved status stays NULL unless its status really changes.
  const status=requested===oldStatus?old.order_status:requested;
  let commission=old.commission??null;let statusChanged=false;
  if(requested!=='delivered')commission=null;
  else if(oldStatus!=='delivered'||staff!==old.staff_id||v.sale-v.delivery_charge!==Number(old.sale)-Number(old.delivery_charge))commission=await commissionSnapshot(staff,v.sale-v.delivery_charge);
  if(requested!==oldStatus)statusChanged=true;
  let deliveredOn:string|null=null;
  if(requested==='delivered'){
    const typed=deliveryDate(fd,user,'');
    // An order without its own delivery date follows the order date until another date is typed.
    deliveredOn=statusChanged?(typed&&typed!==old.delivered_on?typed:today()):old.delivered_on||(typed&&typed!==old.date)?typed||old.delivered_on:null;
  }
  const rows=await sql`UPDATE transactions SET date=${v.date},customer=${v.customer},phone=${v.phone},product=${v.product},purchase=${v.purchase},extra=${v.extra},sale=${v.sale},notes=${v.notes},custom=${sql.json(custom as never)},shop_id=${shop},staff_id=${staff},order_status=${status},commission=${commission},address=${v.address},quantity=${v.quantity},unit_price=${v.unit_price},delivery_charge=${v.delivery_charge},courier=${v.courier},courier_fee=${v.courier_fee},advance=${v.advance},delivered_on=${deliveredOn},status_updated_at=${statusChanged?sql`now()`:sql`status_updated_at`},updated_by=${user.id},updated_at=now(),version=version+1 WHERE id=${id} RETURNING *`;await audit(user.id,'update','transaction',id,old,rows[0]);return rows[0]}

/** Choices for the order form: only the shops and staff this user may enter orders for. */
export async function orderFormOptions(user:User){
  const products=(await sql`SELECT name FROM products WHERE active=true ORDER BY name`).map((p:any)=>String(p.name));
  const shops=(user.role==='staff'?await sql`SELECT s.id,s.name FROM shops s JOIN shop_staff ss ON ss.shop_id=s.id WHERE s.active=true AND ss.user_id=${user.id} ORDER BY s.name`:await sql`SELECT id,name FROM shops WHERE active=true ORDER BY name`) as unknown as {id:string;name:string}[];
  return {products,shops,staff:await sellingStaffOptions(user)};
}
