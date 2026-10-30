import postgres from 'postgres';
const globalDb=globalThis as unknown as {sql?:ReturnType<typeof postgres>};
export const sql=globalDb.sql??postgres(process.env.DATABASE_URL || 'postgres://unconfigured:unconfigured@localhost/unconfigured',{max:3,idle_timeout:20,connect_timeout:15,prepare:false,types:{bigint:{to:20,from:[20],serialize:(x:unknown)=>String(x),parse:(x:string)=>Number(x)}}});
if(process.env.NODE_ENV!=='production')globalDb.sql=sql;
