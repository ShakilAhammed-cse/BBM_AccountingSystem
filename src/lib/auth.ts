import {randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {sql} from './db';
import type {Role,User} from './domain';
export const cookieName='bbm_session';
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export function hashPassword(password:string){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');}
export function verifyPassword(password:string,hash:string){try{const [salt,stored]=hash.split(':');return !!salt&&!!stored&&timingSafeEqual(scryptSync(password,salt,64),Buffer.from(stored,'hex'));}catch{return false;}}
export async function currentUser():Promise<User|null>{const token=(await cookies()).get(cookieName)?.value;if(!token)return null;const rows=await sql`SELECT u.id,u.name,u.email,u.role,u.permissions,u.active,u.phone FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=${digest(token)} AND s.expires_at>now() AND u.active=true`;return (rows[0] as User)??null;}
export async function requireUser(roles?:Role[]){const user=await currentUser();if(!user)redirect('/login');if(roles&&!roles.includes(user.role))redirect('/dashboard');return user;}
export async function createSession(userId:string){const token=randomBytes(32).toString('hex');await sql`DELETE FROM sessions WHERE expires_at<=now()`;await sql`INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(${digest(token)},${userId},now()+interval '7 days')`;(await cookies()).set(cookieName,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:7*86400});}
export async function destroySession(){const c=await cookies();const token=c.get(cookieName)?.value;if(token)await sql`DELETE FROM sessions WHERE token_hash=${digest(token)}`;c.delete(cookieName);}
