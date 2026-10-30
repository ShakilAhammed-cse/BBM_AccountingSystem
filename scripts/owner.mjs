import postgres from 'postgres';
import {randomBytes,scryptSync} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
const rl=createInterface({input:process.stdin,output:process.stdout});
const email=(process.env.OWNER_EMAIL || await rl.question('Owner email: ')).trim().toLowerCase();
const name=process.env.OWNER_NAME || await rl.question('Owner name: ');
const password=process.env.OWNER_PASSWORD || randomBytes(18).toString('base64url');
rl.close();
if(!email.includes('@') || !name || password.length<12) throw Error('Valid email, name and 12+ character password required');
const salt=randomBytes(16).toString('hex');
const hash=salt+':'+scryptSync(password,salt,64).toString('hex');
const sql=postgres(process.env.DATABASE_URL,{max:1});
try { await sql.begin(async tx=>{await tx`LOCK TABLE users IN EXCLUSIVE MODE`;const existing=await tx`SELECT id FROM users WHERE role='owner'`;if(existing.length) throw Error('Owner exists. Manage accounts from the app.'); await tx`INSERT INTO users(name,email,password_hash,role) VALUES(${name},${email},${hash},'owner')`;});console.log('Owner created:',email);if(!process.env.OWNER_PASSWORD) console.log('Temporary password (save privately and change after login):',password); } finally {await sql.end();}
