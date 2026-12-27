export type Role='owner'|'admin'|'staff';
export type User={id:string;name:string;email:string;role:Role;permissions:Record<string,boolean>;active:boolean;phone:string};
export function digits(value:unknown):string {return String(value??'').replace(/[০-৯]/g,c=>String('০১২৩৪৫৬৭৮৯'.indexOf(c)));}
export function money(value:unknown):number {const s=digits(value).trim();if(!/^\d{1,10}(\.\d{1,2})?$/.test(s)) throw Error('টাকার পরিমাণ সঠিকভাবে লিখুন (সর্বোচ্চ দুই দশমিক)');const [a,b='']=s.split('.'); const n=Number(a)*100+Number(b.padEnd(2,'0'));if(n>999999999999)throw Error('পরিমাণ সীমার বাইরে');return n;}
/** Paisa to "৳ 1,23,456"; paisa are shown only when there are any. */
export const taka=(paisa:number|string|null|undefined)=>{const v=Number(paisa??0)/100;const whole=Number.isInteger(v);return `${v<0?'-':''}৳ ${new Intl.NumberFormat('en-IN',{minimumFractionDigits:whole?0:2,maximumFractionDigits:2}).format(Math.abs(v))}`;};
/** US cents to "$ 12.50". */
export const usd=(cents:number|string|null|undefined)=>{const v=Number(cents??0)/100;return `$ ${new Intl.NumberFormat('en-US',{minimumFractionDigits:Number.isInteger(v)?0:2,maximumFractionDigits:2}).format(v)}`;};
/** A typed dollar amount in US cents, or null when the box is left empty. */
export function dollars(value:unknown):number|null{const s=digits(value).replace(/[$,\s]/g,'');if(!s)return null;if(!/^\d{1,7}(\.\d{1,2})?$/.test(s))throw Error('ডলার কস্ট সঠিকভাবে লিখুন, যেমন: 12.50');const [w,f='']=s.split('.');return Number(w)*100+Number(f.padEnd(2,'0'));}
export const num=(value:number|string|null|undefined)=>new Intl.NumberFormat('en-IN').format(Math.round(Number(value??0)));
export const numberBn=num;
export function can(user:User,permission:string){return user.role==='owner'||(user.role==='admin'&&user.permissions[permission]===true);}
export function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date());}
export function shortDate(value:unknown){const v=String(value).slice(0,10);const parts=v.split('-');return parts.length===3?`${parts[2]}/${parts[1]}/${parts[0].slice(2)}`:v;}
export function validDate(s:unknown):string {const v=digits(s);if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('সঠিক তারিখ দিন');return v;}
export function monthRange(month:string){if(!/^\d{4}-\d{2}$/.test(month))throw Error('সঠিক মাস দিন');const start=validDate(month+'-01');const d=new Date(start);d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);return {start,end:d.toISOString().slice(0,10)};}
export function totals(rows: {sale:number|string;purchase:number|string;extra:number|string}[]){return rows.reduce<{sale:number;purchase:number;extra:number;profit:number}>((a,r)=>({sale:a.sale+Number(r.sale),purchase:a.purchase+Number(r.purchase),extra:a.extra+Number(r.extra),profit:a.profit+Number(r.sale)-Number(r.purchase)-Number(r.extra)}),{sale:0,purchase:0,extra:0,profit:0});}
export function addDays(date:string,n:number){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export const DATE_PRESETS=[['today','আজ'],['yesterday','গতকাল'],['7d','গত ৭ দিন'],['14d','গত ১৪ দিন'],['30d','গত ৩০ দিন'],['this_month','এই মাস'],['last_month','গত মাস'],['6m','গত ৬ মাস'],['12m','গত ১২ মাস'],['this_year','এই বছর']] as const;
export function presetRange(preset:string,base=today()):{from:string;to:string}|null{const first=base.slice(0,8)+'01';switch(preset){case 'today':return {from:base,to:base};case 'yesterday':{const y=addDays(base,-1);return {from:y,to:y};}case '7d':return {from:addDays(base,-6),to:base};case '14d':return {from:addDays(base,-13),to:base};case '30d':return {from:addDays(base,-29),to:base};case '6m':case '12m':{const d=new Date(first+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-(preset==='6m'?5:11));return {from:d.toISOString().slice(0,10),to:base};}case 'this_year':return {from:base.slice(0,4)+'-01-01',to:base};case 'this_month':return {from:first,to:base};case 'last_month':{const end=addDays(first,-1);return {from:end.slice(0,8)+'01',to:end};}default:return null;}}
export function currentMonth(){return today().slice(0,7);}
/** Inclusive start, exclusive end of a YYYY-MM month. */
export function monthBounds(month:string){const start=`${month}-01`;const d=new Date(start+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);return {start,end:d.toISOString().slice(0,10)};}
/** "2026-12" -> "Dec/26", the way the paper chart writes the month. */
export function monthLabel(month:string){const [y,m]=month.split('-');const names=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];return `${names[Number(m)-1]??m}/${y.slice(2)}`;}
/** Every date of a month, like the rows of the paper sheet. */
export function monthDays(month:string){const {start,end}=monthBounds(month);const out:string[]=[];for(let d=start;d<end;d=addDays(d,1))out.push(d);return out;}
