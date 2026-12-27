import {sql} from './db';import {can,digits,money,validDate,today} from './domain';import type {User} from './domain';import {audit} from './audit';
import {effectiveStatus,isOrderStatus,type OrderStatus} from './order-meta';import {commissionSnapshot} from './order-status';import {canManageRates} from './performance';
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
  const delivery_charge=optionalMoney(fd,'delivery_charge'),courier_fee=optionalMoney(fd,'courier_fee'),other_cost=optionalMoney(fd,'other_cost');
  const other=required('extra')||str(fd,'extra')?money(fd.get('extra')):0;
  const sale=quantity*unit_price+delivery_charge;
  if(sale>999999999999)throw Error('পরিমাণ সীমার বাইরে');
  return {quantity,unit_price,delivery_charge,courier_fee,other_cost,sale,extra:other+courier_fee+other_cost};
}
async function builtins(fd:FormData,user:User){const fields=await fieldsFor(user);const required=(id:string)=>fields.find(f=>f.id===id)?.required===true;const dateValue=str(fd,'date');const customer=str(fd,'customer'),product=str(fd,'product');if(required('customer')&&!customer)throw Error('নাম আবশ্যক');if(required('product')&&!product)throw Error('পণ্যের বিবরণ আবশ্যক');if(required('date')&&!dateValue)throw Error('তারিখ আবশ্যক');return {date:dateValue?validDate(dateValue):today(),customer,phone:str(fd,'phone'),product,purchase:required('purchase')||str(fd,'purchase')?money(fd.get('purchase')):0,...amounts(fd,required),address:str(fd,'address'),courier:str(fd,'courier'),advance:optionalMoney(fd,'advance'),cod_amount:str(fd,'cod_amount')?money(fd.get('cod_amount')):null,consignment_no:str(fd,'consignment_no').slice(0,100),notes:str(fd,'notes')}}

export type StaffOption={id:string;name:string;commission_type?:string;commission_rate?:number|string};
/** Users who can be picked as the selling staff of an order. */
export async function sellingStaffOptions(user:User,includeId?:string|null){
  if(user.role==='staff')return (await sql`SELECT id,name,commission_type,commission_rate FROM users WHERE id=${user.id}`) as unknown as StaffOption[];
  return (await sql`SELECT id,name,commission_type,commission_rate FROM users WHERE active=true OR id=${includeId||null} ORDER BY (role='owner'),name`) as unknown as StaffOption[];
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

/** Commission typed for one order; empty means the staff member's rate. Others cannot change it. */
function manualCommission(fd:FormData,user:User,staff:string|null,old:number|null=null){
  if(!canManageRates(user)||!fd.has('commission_manual'))return old;
  const v=str(fd,'commission_manual')?money(fd.get('commission_manual')):null;
  if(v&&!staff)throw Error('কমিশন দিতে হলে আগে স্টাফ নির্বাচন করুন');
  return v;
}

/** Delivery date typed on the form; empty means `fallback`. */
function deliveryDate(fd:FormData,user:User,fallback:string){
  const v=can(user,'edit_transactions')?str(fd,'delivered_on'):'';
  return v?validDate(v):fallback;
}

/** Pickup sub-category (must belong to the shop) and parcel weight. */
async function pickup(fd:FormData,shop:string){
  const id=str(fd,'subcategory_id'),kg=digits(str(fd,'weight'));
  if(id&&!(await sql`SELECT 1 FROM shop_subcategories WHERE id::text=${id} AND shop_id=${shop}`).length)throw Error('সাব-দোকান এই দোকানের নয়');
  if(kg&&(!/^\d{1,2}(\.\d{1,3})?$/.test(kg)||Number(kg)<0.5||Number(kg)>10))throw Error('ওজন ০.৫ থেকে ১০ কেজির মধ্যে দিন');
  return {subcategory_id:id||null,weight_grams:kg?Math.round(Number(kg)*1000):null};
}
/** Sub-categories for the order form; `keep` stays selectable even when switched off. */
export async function subcategoryOptions(keep?:string|null){
  return (await sql`SELECT id,name,shop_id FROM shop_subcategories WHERE active=true OR id=${keep||null} ORDER BY name`) as unknown as {id:string;name:string;shop_id:string}[];
}

export async function createTransaction(fd:FormData,user:User){const v=await builtins(fd,user);const shop=shopId(fd);const custom=await validateTransactionFields(fd,user);const allowed=user.role==='staff'?await sql`SELECT 1 FROM shops s JOIN shop_staff ss ON ss.shop_id=s.id WHERE s.id=${shop} AND s.active=true AND ss.user_id=${user.id}`:await sql`SELECT 1 FROM shops WHERE id=${shop} AND active=true`;if(!allowed.length)throw Error('এই দোকানে আপনার অনুমতি নেই');
  const staff=await sellingStaff(fd,user,true);const pick=await pickup(fd,shop);const status=requestedStatus(fd,user,'confirmed');const manual=manualCommission(fd,user,staff);const commission=status==='delivered'?manual??await commissionSnapshot(staff,v.sale-v.delivery_charge):null;
  const rows=await sql`INSERT INTO transactions(date,customer,phone,product,purchase,extra,sale,notes,custom,shop_id,created_by,staff_id,order_status,commission,address,quantity,unit_price,delivery_charge,courier,courier_fee,advance,delivered_on,status_updated_at,subcategory_id,weight_grams,other_cost,cod_amount,commission_manual,consignment_no) VALUES(${v.date},${v.customer},${v.phone},${v.product},${v.purchase},${v.extra},${v.sale},${v.notes},${sql.json(custom as never)},${shop},${user.id},${staff},${status},${commission},${v.address},${v.quantity},${v.unit_price},${v.delivery_charge},${v.courier},${v.courier_fee},${v.advance},${status==='delivered'?deliveryDate(fd,user,today()):null},now(),${pick.subcategory_id},${pick.weight_grams},${v.other_cost},${v.cod_amount},${manual},${v.consignment_no}) RETURNING *`;await audit(user.id,'create','transaction',String(rows[0].id),undefined,rows[0]);return rows[0]}

export async function updateTransaction(id:string,fd:FormData,user:User){const old=(await sql`SELECT *,date::text date,delivered_on::text delivered_on FROM transactions WHERE id=${id} AND deleted_at IS NULL`)[0];if(!old)throw Error('লেনদেন পাওয়া যায়নি');const v=await builtins(fd,user);const shop=shopId(fd);const custom=await validateTransactionFields(fd,user,(old.custom||{}) as Record<string,unknown>);const allowed=user.role==='staff'?await sql`SELECT 1 FROM shops s JOIN shop_staff ss ON ss.shop_id=s.id WHERE s.id=${shop} AND s.active=true AND ss.user_id=${user.id}`:await sql`SELECT 1 FROM shops WHERE id=${shop} AND (active=true OR id=${old.shop_id})`;if(!allowed.length)throw Error('এই দোকানে আপনার অনুমতি নেই');
  const pick=await pickup(fd,shop);
  const oldStatus:OrderStatus=effectiveStatus(old.order_status);
  // Pathao may have moved the order while the form was open: what the person did not change keeps its newest value.
  const seenFee=str(fd,'seen_courier_fee'),oldFee=Number(old.courier_fee);
  if(seenFee&&Math.round(Number(seenFee)*100)===v.courier_fee&&v.courier_fee!==oldFee){v.extra+=oldFee-v.courier_fee;v.courier_fee=oldFee}
  const staff=(await sellingStaff(fd,user,false))??old.staff_id??null;
  const picked=requestedStatus(fd,user,oldStatus),requested=picked===str(fd,'seen_status')?oldStatus:picked;
  // An old order with no saved status stays NULL unless its status really changes.
  const status=requested===oldStatus?old.order_status:requested;
  const oldManual=old.commission_manual==null?null:Number(old.commission_manual),manual=manualCommission(fd,user,staff,oldManual);
  let commission=old.commission??null;let statusChanged=false;
  if(requested!=='delivered')commission=null;
  else if(manual!=null)commission=manual;
  else if(oldManual!=null||oldStatus!=='delivered'||staff!==old.staff_id||v.sale-v.delivery_charge!==Number(old.sale)-Number(old.delivery_charge))commission=await commissionSnapshot(staff,v.sale-v.delivery_charge);
  if(requested!==oldStatus)statusChanged=true;
  let deliveredOn:string|null=null;
  if(requested==='delivered'){
    const typed=deliveryDate(fd,user,'');
    // An order without its own delivery date follows the order date until another date is typed.
    deliveredOn=statusChanged?(typed&&typed!==old.delivered_on?typed:today()):old.delivered_on||(typed&&typed!==old.date)?typed||old.delivered_on:null;
  }
  const rows=await sql`UPDATE transactions SET date=${v.date},customer=${v.customer},phone=${v.phone},product=${v.product},purchase=${v.purchase},extra=${v.extra},sale=${v.sale},notes=${v.notes},custom=${sql.json(custom as never)},shop_id=${shop},staff_id=${staff},order_status=${status},commission=${commission},address=${v.address},quantity=${v.quantity},unit_price=${v.unit_price},delivery_charge=${v.delivery_charge},courier=${v.courier},courier_fee=${v.courier_fee},advance=${v.advance},subcategory_id=${pick.subcategory_id},weight_grams=${pick.weight_grams},other_cost=${v.other_cost},cod_amount=${v.cod_amount},commission_manual=${manual},consignment_no=${v.consignment_no},delivered_on=${deliveredOn},status_updated_at=${statusChanged?sql`now()`:sql`status_updated_at`},updated_by=${user.id},updated_at=now(),version=version+1 WHERE id=${id} RETURNING *`;await audit(user.id,'update','transaction',id,old,rows[0]);return rows[0]}

/** Choices for the order form: only the shops and staff this user may enter orders for. */
export async function orderFormOptions(user:User){
  const products=(await sql`SELECT name FROM products WHERE active=true ORDER BY name`).map((p:any)=>String(p.name));
  const shops=(user.role==='staff'?await sql`SELECT s.id,s.name FROM shops s JOIN shop_staff ss ON ss.shop_id=s.id WHERE s.active=true AND ss.user_id=${user.id} ORDER BY s.name`:await sql`SELECT id,name FROM shops WHERE active=true ORDER BY name`) as unknown as {id:string;name:string}[];
  return {products,shops,subcategories:await subcategoryOptions(),staff:await sellingStaffOptions(user)};
}

/** One order with every choice its edit form needs, including a shop or staff member that is switched off now. */
export async function editOptions(id:string,user:User){
  const [row]=await sql`SELECT t.*,t.date::text date,t.delivered_on::text delivered_on,p.consignment_id parcel_consignment,p.account parcel_account,p.status parcel_status FROM transactions t LEFT JOIN parcels p ON p.transaction_id=t.id AND p.state='booked' WHERE t.id=${id} AND t.deleted_at IS NULL`;
  if(!row)return null;
  const products=(await sql`SELECT name FROM products WHERE active=true ORDER BY name`).map((p:any)=>String(p.name));
  const shops=(await sql`SELECT id,name FROM shops WHERE active=true OR id=${row.shop_id} ORDER BY name`) as unknown as {id:string;name:string}[];
  return {row:row as Record<string,any>,products,shops,subcategories:await subcategoryOptions(row.subcategory_id),staff:await sellingStaffOptions(user,row.staff_id)};
}
