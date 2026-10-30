import {sql} from './db';
export async function audit(actor:string|undefined,action:string,entity:string,entityId:string,beforeData?:unknown,afterData?:unknown){
 await sql`INSERT INTO audit_logs(actor,action,entity,entity_id,before_data,after_data) VALUES(${actor||null},${action},${entity},${entityId},${beforeData?sql.json(beforeData as never):null},${afterData?sql.json(afterData as never):null})`;
}
