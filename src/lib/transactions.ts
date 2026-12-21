import {sql} from './db';import {can,money,validDate,today} from './domain';import type {User} from './domain';import {audit} from './audit';
import {isOrderStatus,type OrderStatus} from './order-meta';import {commissionSnapshot} from './order-status';
export type FieldRow={id:string;label:string;type:'text'|'number'|'select'|'date';required:boolean;enabled:boolean;options:string[];roles:string[];builtin:boolean};
export async function fieldsFor(user:User){const rows=await sql`SELECT * FROM custom_fields WHERE enabled=true ORDER BY builtin DESC,id`;return (rows as unknown as FieldRow[]).filter(f=>Array.isArray(f.roles)?f.roles.includes(user.role):true)}
export function str(fd:FormData,k:string){return String(fd.get(k)||'').trim()}
async function validateTransactionFields(fd:FormData,user:User,initial:Record<string,unknown>={}){const fields=await fieldsFor(user);const custom:Record<string,unknown>={...initial};for(const f of fields.filter(x=>!x.builtin)){const v=str(fd,f.id);if(f.required&&!v)throw Error(`${f.label} আবশ্যক`);custom[f.id]=f.type==='number'&&v?money(v):v}return custom}
function shopId(fd:FormData){const value=str(fd,'shop_id');if(!value)throw Error('দোকান নির্বাচন করুন');return value}
async function builtins(fd:FormData,user:User){const fields=await fieldsFor(user);const required=(id:string)=>fields.find(f=>f.id===id)?.required===true;const dateValue=str(fd,'date');const customer=str(fd,'customer'),product=str(fd,'product');if(required('customer')&&!customer)throw Error('নাম আবশ্যক');if(required('product')&&!product)throw Error('পণ্যের বিবরণ আবশ্যক');if(required('date')&&!dateValue)throw Error('তারিখ আবশ্যক');return {date:dateValue?validDate(dateValue):today(),customer,phone:str(fd,'phone'),product,purchase:required('purchase')||str(fd,'purchase')?money(fd.get('purchase')):0,extra:required('extra')||str(fd,'extra')?money(fd.get('extra')):0,sale:required('sale')||str(fd,'sale')?money(fd.get('sale')):0,notes:str(fd,'notes')}}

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

export async function createTransaction(fd:FormData,user:User){const v=await builtins(fd,user);const shop=shopId(fd);const custom=await validateTransactionFields(fd,user);const allowed=user.role==='staff'?await sql`SELECT 1 FROM shops s JOIN shop_staff ss ON ss.shop_id=s.id WHERE s.id=${shop} AND s.active=true AND ss.user_id=${user.id}`:await sql`SELECT 1 FROM shops WHERE id=${shop} AND active=true`;if(!allowed.length)throw Error('এই দোকানে আপনার অনুমতি নেই');
  const staff=await sellingStaff(fd,user,true);const status=requestedStatus(fd,user,'confirmed');const commission=status==='delivered'?await commissionSnapshot(staff,v.sale):null;
  const rows=await sql`INSERT INTO transactions(date,customer,phone,product,purchase,extra,sale,notes,custom,shop_id,created_by,staff_id,order_status,commission,status_updated_at) VALUES(${v.date},${v.customer},${v.phone},${v.product},${v.purchase},${v.extra},${v.sale},${v.notes},${sql.json(custom as never)},${shop},${user.id},${staff},${status},${commission},now()) RETURNING *`;await audit(user.id,'create','transaction',String(rows[0].id),undefined,rows[0]);return rows[0]}

export async function updateTransaction(id:string,fd:FormData,user:User){const old=(await sql`SELECT * FROM transactions WHERE id=${id} AND deleted_at IS NULL`)[0];if(!old)throw Error('লেনদেন পাওয়া যায়নি');const v=await builtins(fd,user);const shop=shopId(fd);const custom=await validateTransactionFields(fd,user,(old.custom||{}) as Record<string,unknown>);const allowed=user.role==='staff'?await sql`SELECT 1 FROM shops s JOIN shop_staff ss ON ss.shop_id=s.id WHERE s.id=${shop} AND s.active=true AND ss.user_id=${user.id}`:await sql`SELECT 1 FROM shops WHERE id=${shop} AND active=true`;if(!allowed.length)throw Error('এই দোকানে আপনার অনুমতি নেই');
  const oldStatus:OrderStatus=isOrderStatus(old.order_status)?old.order_status:'confirmed';
  const staff=(await sellingStaff(fd,user,false))??old.staff_id??null;
  const requested=requestedStatus(fd,user,oldStatus);
  // An old order with no saved status stays NULL unless its status really changes.
  const status=requested===oldStatus?old.order_status:requested;
  let commission=old.commission??null;let statusChanged=false;
  if(requested!=='delivered')commission=null;
  else if(oldStatus!=='delivered'||staff!==old.staff_id||v.sale!==Number(old.sale))commission=await commissionSnapshot(staff,v.sale);
  if(requested!==oldStatus)statusChanged=true;
  const rows=await sql`UPDATE transactions SET date=${v.date},customer=${v.customer},phone=${v.phone},product=${v.product},purchase=${v.purchase},extra=${v.extra},sale=${v.sale},notes=${v.notes},custom=${sql.json(custom as never)},shop_id=${shop},staff_id=${staff},order_status=${status},commission=${commission},status_updated_at=${statusChanged?sql`now()`:sql`status_updated_at`},updated_by=${user.id},updated_at=now(),version=version+1 WHERE id=${id} RETURNING *`;await audit(user.id,'update','transaction',id,old,rows[0]);return rows[0]}
