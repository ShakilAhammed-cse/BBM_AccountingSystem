export type Role='owner'|'admin'|'staff';
export type User={id:string;name:string;email:string;role:Role;permissions:Record<string,boolean>;active:boolean;phone:string};
export function digits(value:unknown):string {return String(value??'').replace(/[০-৯]/g,c=>String('০১২৩৪৫৬৭৮৯'.indexOf(c)));}
export function money(value:unknown):number {const s=digits(value).trim();if(!/^\d{1,10}(\.\d{1,2})?$/.test(s)) throw Error('টাকার পরিমাণ সঠিকভাবে লিখুন (সর্বোচ্চ দুই দশমিক)');const [a,b='']=s.split('.'); const n=Number(a)*100+Number(b.padEnd(2,'0'));if(n>999999999999)throw Error('পরিমাণ সীমার বাইরে');return n;}
export const taka=(paisa:number|string)=>new Intl.NumberFormat('bn-BD',{style:'currency',currency:'BDT',maximumFractionDigits:2}).format(Number(paisa)/100);
export const numberBn=(value:number)=>new Intl.NumberFormat('bn-BD').format(value);
export function can(user:User,permission:string){return user.role==='owner'||(user.role==='admin'&&user.permissions[permission]===true);}
export function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date());}
export function shortDate(value:unknown){const v=String(value).slice(0,10);const parts=v.split('-');return parts.length===3?`${parts[2]}/${parts[1]}/${parts[0].slice(2)}`:v;}
export function validDate(s:unknown):string {const v=digits(s);if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('সঠিক তারিখ দিন');return v;}
export function monthRange(month:string){if(!/^\d{4}-\d{2}$/.test(month))throw Error('সঠিক মাস দিন');const start=validDate(month+'-01');const d=new Date(start);d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);return {start,end:d.toISOString().slice(0,10)};}
export function totals(rows: {sale:number|string;purchase:number|string;extra:number|string}[]){return rows.reduce<{sale:number;purchase:number;extra:number;profit:number}>((a,r)=>({sale:a.sale+Number(r.sale),purchase:a.purchase+Number(r.purchase),extra:a.extra+Number(r.extra),profit:a.profit+Number(r.sale)-Number(r.purchase)-Number(r.extra)}),{sale:0,purchase:0,extra:0,profit:0});}
