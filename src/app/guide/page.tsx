import AppShell from '@/components/AppShell';
import {Chip, PageHeader, Panel} from '@/components/ui';
import {requireUser} from '@/lib/auth';
import {STATUS_META} from '@/lib/format';
import {ORDER_STATUSES, STATUS_LABEL, isCounted, type OrderStatus} from '@/lib/order-meta';

const MEANING: Record<OrderStatus, string> = {
  pending: 'অর্ডার এসেছে, এখনো নিশ্চিত হয়নি', confirmed: 'কাস্টমার নিশ্চিত করেছেন', shipped: 'কুরিয়ারে দেওয়া হয়েছে',
  delivered: 'কাস্টমার পণ্য পেয়েছেন, স্টাফের কমিশন যোগ হয়', returned: 'পণ্য ফেরত এসেছে, কমিশন বাদ যায়', cancelled: 'অর্ডার বাতিল, কমিশন বাদ যায়',
};
const Steps = ({items}: {items: string[]}) => <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">{items.map(i => <li key={i}>{i}</li>)}</ol>;

export default async function Guide() {
  const user = await requireUser(), manager = user.role !== 'staff';
  return <AppShell user={user}><div className="max-w-4xl space-y-5">
    <PageHeader title="সহায়িকা" subtitle="প্রতিদিনের কাজ কোথায় কীভাবে করবেন"/>
    <Panel title="🧾 অর্ডার এন্ট্রি"><Steps items={['অর্ডার খাতা খুলে "নতুন অর্ডার এন্ট্রি" ফর্ম পূরণ করুন।', 'বিক্রয়মূল্য প্রতি পিসের, ক্রয়মূল্য পুরো অর্ডারের মোট।', 'মোট বিক্রয়মূল্য = পরিমাণ × দর + ডেলিভারি চার্জ। এটি নিজে থেকে হিসাব হয়।', 'ডেলিভার্ড করলে আজকের তারিখ বসে। আগে ডেলিভারি হয়ে থাকলে Edit-এ গিয়ে ডেলিভারির তারিখ বদলে দিন।', 'কুরিয়ার ফি আমাদের খরচ, তাই লাভ থেকে বাদ যায়। অগ্রিম শুধু তথ্য হিসেবে থাকে।']}/></Panel>
    <Panel title="🚦 অর্ডারের স্ট্যাটাস"><ul className="space-y-2 text-sm">{ORDER_STATUSES.map(s => <li key={s} className="flex flex-wrap items-center gap-2"><Chip className={STATUS_META[s].chip}>{STATUS_LABEL[s]}</Chip>{MEANING[s]}<span className="text-xs text-slate-500">{isCounted(s) ? 'বিক্রয়ে ধরা হয়' : 'বিক্রয়ে ধরা হয় না'}</span></li>)}</ul></Panel>
    <Panel title="☎️ কল লগ"><Steps items={['দিন শেষে কল লগ পাতায় মোট রিসিভড কল লিখুন।', 'একই দিনে আবার লিখলে আগের সংখ্যাটি বদলে যাবে।', 'পারফরম্যান্স পাতায় কনভার্সন ও কমিশন নিজে থেকে দেখাবে।']}/></Panel>
    {manager && <Panel title="🔴 খরচ ও অন্য আয়"><Steps items={['অফিস ভাড়া, বিল ইত্যাদি খরচ খাতায় লিখুন।', 'অর্ডারের ক্রয়মূল্য, কুরিয়ার ফি, কমিশন ও পরিশোধিত বেতন নিজে থেকে আসে। এগুলো আবার লিখলে দুইবার ধরা হবে।', 'অর্ডার ছাড়া সরাসরি বিক্রয় হলে বিক্রয় খাতায়, অন্য আয় হলে মূল খাতায় লিখুন।', '[A] চিহ্ন মানে এন্ট্রিটি নিজে থেকে এসেছে।']}/></Panel>}
    {user.role === 'owner' && <Panel title="💰 বেতন"><Steps items={['স্টাফ পাতায় মাসিক বেতন, পদ ও যোগদানের তারিখ দিন।', 'হাজিরা পাতায় প্রতিদিনের উপস্থিতি দিন।', 'বেতন পাতায় বোনাস, কর্তন ও অগ্রিম লিখে সেভ করুন। টাকা দিলে "পরিশোধ হয়েছে" টিক দিন।']}/></Panel>}
    {manager && <Panel title="📈 রিপোর্ট ও এক্সেল"><Steps items={['রিপোর্ট পাতায় দিন, মাস বা নিজের তারিখ বেছে নিন।', '"এক্সেল রিপোর্ট" বাটনে সব হিসাব আলাদা শিটে নামবে।', '"খালি খাতা" হলো হাতে লেখার এক্সেল ফাইল। সেখানে লেখা হিসাব এই সাইটে আসে না।']}/></Panel>}
  </div></AppShell>;
}
