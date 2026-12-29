import postgres from 'postgres';
import {readFile} from 'node:fs/promises';
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const sql=postgres(process.env.DATABASE_URL,{max:1});
const orderStatusOnly = process.argv.includes('--order-status-only');
try {
  await sql.begin(async tx => {
    await tx`SET LOCAL lock_timeout = '5s'`;
    if (!orderStatusOnly) {
      await tx.unsafe(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
    }
    await tx.unsafe(await readFile(new URL('../db/order-status.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/staff-commission.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/dashboard-v2.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/pathao.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/new-look.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/returns-cash.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/memos.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/pathao-sync.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/dollar-cost.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/staff-delete.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/call-orders.sql', import.meta.url), 'utf8'));
    await tx.unsafe(await readFile(new URL('../db/old-data.sql', import.meta.url), 'utf8'));
  });
  console.log('Schema migration complete.');
} finally {
  await sql.end();
}
