import SubmitButton from '@/components/SubmitButton';
import {inputCls} from '@/components/ui';
import {requireUser} from '@/lib/auth';
import {finish} from '@/lib/pages';
import {DOLLAR_LEVELS, dollarLevel, saveDollarLevel} from '@/lib/prefs';

/** The owner's one switch for the dollar cost. It works for every page at once. */
export default async function DollarSwitch({back}: {back: string}) {
  const level = await dollarLevel();
  async function save(fd: FormData) {
    'use server';
    const u = await requireUser(['owner']);
    await finish(back, async () => { await saveDollarLevel(u, fd.get('show')); return 'ডলার কস্টের সেটিং সব পাতায় বদলে গেছে'; });
  }
  return <form action={save} className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
    <label className="min-w-[240px] flex-1"><span className="mb-1 block text-[15px] font-bold text-slate-800">💲 ডলার কস্ট কে দেখবে</span>
      <select key={level} name="show" defaultValue={level} className={inputCls}>{Object.entries(DOLLAR_LEVELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    <SubmitButton className="btn" busy="সেভ হচ্ছে…">সেভ করুন</SubmitButton>
    <p className="w-full text-sm text-slate-600">এই একটা সেটিং সব পাতায় কাজ করে: কল লগ, স্টাফ পারফরম্যান্স, চার্ট, শিট, ড্যাশবোর্ড ও এক্সেল। লুকালে কোনো হিসাব মোছে না। পুরোনো হিসাব মোছার আগে মালিক যে ব্যাকআপ এক্সেল নামান, শুধু সেখানে এটা সবসময় থাকে।</p>
  </form>;
}
