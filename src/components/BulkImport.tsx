'use client';
import {useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {CsvButton} from '@/components/controls';
import {btnPrimary, inputCls} from '@/components/ui';
import type {ImportResult} from '@/lib/bulk-import';
import {IMPORT_COLUMNS, IMPORT_LIMIT} from '@/lib/import-rows';

export default function BulkImport({action, shop}: {action: (text: string, allowRepeats: boolean) => Promise<ImportResult>; shop: string}) {
  const [text, setText] = useState(''), [repeats, setRepeats] = useState(false), [result, setResult] = useState<ImportResult>({}), [busy, start] = useTransition(), router = useRouter();
  const sample = [[...IMPORT_COLUMNS], ['2026-12-20', shop, '', 'নমুনা কাস্টমার', '01700000000', 'বাসা ১, রোড ২, মিরপুর, ঢাকা', 'নমুনা পণ্য', 1, 2100, 50, 0, 3900, 80, 65, '', 0, 'Pathao Courier', '', '', 'confirmed', '', '']];
  return <div className="space-y-3">
    <div className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
      <p>এক্সেল থেকে হেডারসহ সারিগুলো কপি করে নিচে পেস্ট করুন। একবারে সর্বোচ্চ {IMPORT_LIMIT} সারি।</p>
      <p className="mt-1 break-words font-mono text-[13px]">{IMPORT_COLUMNS.join(', ')}</p>
      <ul className="mt-1 list-disc pl-5"><li>sellingPrice ও purchasePrice পুরো অর্ডারের মোট।</li><li>দোকান, সাব-স্টোর ও স্টাফের নাম অ্যাপের নামের সাথে মিলতে হবে।</li><li>status: pending, confirmed, shipped, delivered, cancelled, returned। খালি থাকলে confirmed।</li><li>একটা সারিতেও ভুল থাকলে কোনো সারিই সেভ হবে না।</li></ul>
    </div>
    <CsvButton rows={sample} name="order-import-sample.csv" className="btn secondary"/>
    <label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">অর্ডারের সারি</span><textarea value={text} onChange={e => setText(e.target.value)} className={`${inputCls} h-56 font-mono`}/></label>
    <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="h-5 w-5" checked={repeats} onChange={e => setRepeats(e.target.checked)}/>হুবহু একই অর্ডার আগে থাকলেও আবার যোগ করুন</label>
    <button type="button" disabled={busy || !text.trim()} className={btnPrimary} onClick={() => start(async () => { const r = await action(text, repeats); setResult(r); if (r.ok) { setText(''); setRepeats(false); router.refresh(); } })}>{busy ? 'ইমপোর্ট হচ্ছে…' : '📥 ইমপোর্ট করুন'}</button>
    {result.ok && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800">✅ {result.ok}</p>}
    {!!result.errors?.length && <div role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700"><b>কোনো সারি সেভ হয়নি। এগুলো ঠিক করুন:</b><ul className="mt-1 list-disc pl-5">{result.errors.map((e, i) => <li key={i}>{e.line > 0 && `সারি ${e.line}: `}{e.reason}</li>)}</ul></div>}
  </div>;
}
