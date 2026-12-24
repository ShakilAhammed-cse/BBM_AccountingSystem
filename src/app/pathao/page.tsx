import {headers} from 'next/headers';
import {redirect} from 'next/navigation';
import AppShell from '@/components/AppShell';
import {ConfirmButton} from '@/components/controls';
import CopyButton from '@/components/CopyButton';
import SubmitButton from '@/components/SubmitButton';
import {Chip, Field, Notice, PageHeader, Panel, inputCls} from '@/components/ui';
import {audit} from '@/lib/audit';
import {requireUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {can, digits} from '@/lib/domain';
import {finish, idParam, type Query} from '@/lib/pages';
import {deleteSubShop} from '@/lib/shops';
import {listStores, pathaoAccounts, pathaoConfig} from '@/lib/pathao';

async function manager() {
  const user = await requireUser(['owner', 'admin']);
  if (!can(user, 'manage_staff')) redirect('/dashboard');
  return user;
}
function storeId(fd: FormData) {
  const v = digits(String(fd.get('store_id') ?? '')).trim();
  if (v && !/^[1-9]\d{0,11}$/.test(v)) throw Error('Store ID শুধু সংখ্যা হবে');
  return v || null;
}

export default async function Pathao({searchParams}: {searchParams: Promise<Query>}) {
  const user = await manager(), q = await searchParams, config = pathaoConfig(), accounts = pathaoAccounts();
  const shops = await sql`SELECT id, name, active, pathao_store_id, pathao_account FROM shops ORDER BY active DESC, name`;
  const subs = await sql`SELECT id, shop_id, name, active, pathao_store_id FROM shop_subcategories ORDER BY active DESC, name`;
  let stores: Awaited<ReturnType<typeof listStores>> = [], storeError = '';
  const asked = accounts.find(a => a === q.stores);
  if (asked) try { stores = await listStores(asked); if (!stores.length) storeError = 'পাঠাও প্যানেলে কোনো স্টোর পাওয়া যায়নি'; } catch (e) { storeError = e instanceof Error ? e.message : 'স্টোর আনা যায়নি'; }
  const h = await headers(), webhook = `https://${h.get('x-forwarded-host') ?? h.get('host')}/api/pathao/webhook`;

  async function saveShop(fd: FormData) {
    'use server';
    const u = await manager();
    await finish('/pathao', async () => {
      const id = idParam(String(fd.get('id'))), store = storeId(fd), account = String(fd.get('account') ?? '');
      const [old] = id ? await sql`SELECT id, name, pathao_store_id, pathao_account FROM shops WHERE id = ${id}` : [];
      if (!old) throw Error('দোকান পাওয়া যায়নি');
      if (account && account !== old.pathao_account && !pathaoAccounts().includes(account)) throw Error('এই পাঠাও অ্যাকাউন্ট পাওয়া যায়নি');
      await sql`UPDATE shops SET pathao_store_id = ${store}, pathao_account = ${account}, updated_at = now() WHERE id = ${id}`;
      await audit(u.id, 'update', 'shop', id, old, {...old, pathao_store_id: store, pathao_account: account});
      return `${old.name}: পাঠাও তথ্য সেভ হয়েছে`;
    });
  }
  async function saveSub(fd: FormData) {
    'use server';
    const u = await manager();
    await finish('/pathao', async () => {
      const id = idParam(String(fd.get('id') ?? '')), shop = idParam(String(fd.get('shop_id') ?? '')), name = String(fd.get('name') ?? '').trim().slice(0, 80), store = storeId(fd);
      if (!name || (!id && !shop)) throw Error('সাব-দোকানের নাম দিন');
      const [old] = id ? await sql`SELECT * FROM shop_subcategories WHERE id = ${id}` : [];
      if (id && !old) throw Error('সাব-দোকান পাওয়া যায়নি');
      if ((await sql`SELECT 1 FROM shop_subcategories WHERE shop_id = ${old?.shop_id ?? shop} AND lower(name) = lower(${name}) AND id::text <> ${id}`).length) throw Error('এই নামে সাব-দোকান আগেই আছে');
      const [row] = id ? await sql`UPDATE shop_subcategories SET name = ${name}, pathao_store_id = ${store}, active = ${fd.get('active') === 'on'}, updated_at = now() WHERE id = ${id} RETURNING *`
        : await sql`INSERT INTO shop_subcategories(shop_id, name, pathao_store_id) VALUES (${shop}, ${name}, ${store}) RETURNING *`;
      await audit(u.id, id ? 'update' : 'create', 'subcategory', row.id, old, row);
      return `${name} সেভ হয়েছে`;
    });
  }

  async function removeSub(fd: FormData) {
    'use server';
    const u = await manager();
    await finish('/pathao', () => deleteSubShop(u, String(fd.get('id') ?? '')));
  }

  const state = (ok: boolean, yes: string, no: string) => <Chip className={ok ? 'bg-emerald-50 text-emerald-800 ring-emerald-300' : 'bg-amber-50 text-amber-900 ring-amber-400'}>{ok ? yes : no}</Chip>;
  const storeField = (value: unknown) => <Field label="Pathao Store ID"><input name="store_id" inputMode="numeric" list="stores" defaultValue={value == null ? '' : String(value)} className={inputCls}/></Field>;
  return <AppShell user={user}><div className="space-y-5">
    <PageHeader title="পাঠাও সেটিংস" subtitle="কোন দোকান বা সাব-দোকানের পার্সেল পাঠাওয়ের কোন স্টোর থেকে যাবে, এখানে ঠিক করুন।"/>
    <Notice ok={q.ok} error={q.error || storeError}/>
    <datalist id="stores">{stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</datalist>
    <Panel title="সংযোগ"><div className="flex flex-wrap gap-2">{accounts.map(a => <span key={a}>{state(true, `${a} Key বসানো আছে`, '')}</span>)}{!accounts.length && state(false, '', 'API Key বসানো হয়নি')}{state(config.webhookReady, 'Webhook Secret বসানো আছে', 'Webhook Secret বসানো হয়নি')}{state(config.live, 'আসল (Live) মোড', 'টেস্ট (Sandbox) মোড')}</div>
      <p className="mb-1 mt-4 text-sm font-bold text-slate-700">পাঠাও প্যানেলে এই Webhook ঠিকানা বসাবেন</p><div className="flex flex-wrap gap-2"><input readOnly aria-label="Webhook URL" value={webhook} className={`${inputCls} min-w-0 flex-1`}/><CopyButton text={webhook}/></div>
      {accounts.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{accounts.map(a => <a key={a} href={`/pathao?stores=${a}`} className="btn secondary">{a}: স্টোরের লিস্ট আনুন</a>)}</div>}
      {stores.length > 0 && <div className="table-wrap mt-3"><p className="p-3 font-bold">{asked} অ্যাকাউন্টের স্টোর</p><table className="sheet"><thead><tr><th>Store ID</th><th>নাম</th><th>ঠিকানা</th></tr></thead><tbody>{stores.map(s => <tr key={s.id}><td className="font-mono font-bold">{s.id}</td><td>{s.name}</td><td>{s.address}</td></tr>)}</tbody></table></div>}
    </Panel>
    {shops.map((s: any) => <Panel key={s.id} title={`🏬 ${s.name}`} subtitle={s.active ? 'মূল দোকান' : 'মূল দোকান • দোকানটি এখন বন্ধ'}>
      <form action={saveShop} className="flex flex-wrap items-end gap-3"><input type="hidden" name="id" value={s.id}/><Field label="পাঠাও অ্যাকাউন্ট"><select name="account" defaultValue={s.pathao_account} className={inputCls}><option value="">বাছাই করুন</option>{[...new Set([...accounts, s.pathao_account].filter(Boolean))].map(a => <option key={a} value={a}>{a}{accounts.includes(a) ? '' : ' (Key নেই)'}</option>)}</select></Field>{storeField(s.pathao_store_id)}<SubmitButton busy="…" className="btn secondary">সেভ</SubmitButton><p className="w-full text-sm text-slate-600">সাব-দোকান না বাছলে বা তার নিজের Store ID না থাকলে এটাই ব্যবহার হবে।</p></form>
      <h4 className="mb-2 mt-5 font-bold">সাব-দোকান</h4>
      <div className="space-y-3">{subs.filter((x: any) => x.shop_id === s.id).map((x: any) => <form key={x.id} action={saveSub} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-3"><input type="hidden" name="id" value={x.id}/>
        <Field label="নাম"><input name="name" required defaultValue={x.name} className={inputCls}/></Field>{storeField(x.pathao_store_id)}<label className="flex items-center gap-2 py-2 font-semibold"><input type="checkbox" name="active" defaultChecked={x.active} className="h-5 w-5"/>চালু</label><SubmitButton busy="…" className="btn secondary">সেভ</SubmitButton><ConfirmButton formAction={removeSub} message={`"${x.name}" সাব-দোকানটি একেবারে মুছবেন?`} className="btn danger">মুছুন</ConfirmButton></form>)}
        <form key={`new-${q.ok}`} action={saveSub} className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 p-3"><input type="hidden" name="shop_id" value={s.id}/><Field label="নতুন সাব-দোকানের নাম"><input name="name" required className={inputCls}/></Field>{storeField(null)}<SubmitButton busy="…" className="btn">➕ যোগ করুন</SubmitButton></form></div>
    </Panel>)}
  </div></AppShell>;
}
