import {redirect} from 'next/navigation';
import {Brand, MobileNav, SidebarNav, type NavGroup, type NavItem} from '@/components/Sidebar';
import RefreshButton from '@/components/RefreshButton';
import {destroySession} from '@/lib/auth';
import {can, type User} from '@/lib/domain';
import {BRAND} from '@/lib/format';

type Item = NavItem & {show?: boolean};
/** The menu. A dropdown left with one page for this user becomes a plain line. */
function navFor(user: User): NavGroup[] {
  const manager = user.role !== 'staff', owner = user.role === 'owner', staffManager = can(user, 'manage_staff');
  const one = (item: Item) => ({label: item.label, icon: item.icon, desc: item.desc, items: [item]});
  const groups: {label: string; icon: string; desc: string; items: Item[]}[] = [
    one({href: '/dashboard', short: 'হোম', label: 'ড্যাশবোর্ড', icon: '🏠', desc: 'মোট বিক্রয়, ক্রয়, লাভ', primary: true}),
    one({href: '/transactions', short: 'অর্ডার', label: 'অর্ডার খাতা', icon: '🧾', desc: 'সব অর্ডারের লিস্ট ও এন্ট্রি', primary: true}),
    {label: 'বিক্রয় খাতা', icon: '💵', desc: 'বিক্রয়, নগদ ক্যাশ', items: [
      {href: '/sales', short: 'বিক্রয়', label: 'বিক্রয় খাতা', icon: '💵', desc: 'বিক্রয় + ফলাফল', primary: true, show: manager},
      {href: '/cash', label: 'নগদ ক্যাশ', icon: '💰', desc: 'প্রতিদিন হাতে কত ক্যাশ', show: manager},
    ]},
    one({href: '/expenses', short: 'খরচ', label: 'খরচ খাতা', icon: '🧮', desc: 'ক্রয় ও খরচ এন্ট্রি', primary: true, show: manager}),
    one({href: '/memos', label: 'মেমো ও ডকুমেন্ট', icon: '📷', desc: 'মেমোর ছবি, দামের সাথে লিংক', show: manager}),
    {label: 'ডেলিভারি সেকশন', icon: '🚚', desc: 'ট্র্যাকিং, রিটার্ন লিস্ট', items: [
      {href: '/tracking', short: 'ট্র্যাকিং', label: 'ডেলিভারি ট্র্যাকিং', icon: '🚚', desc: 'সব অর্ডারের ডেলিভারি স্ট্যাটাস', primary: true},
      {href: '/returns', label: 'রিটার্ন লিস্ট', icon: '↩️', desc: 'রিটার্ন ও বাতিল অর্ডার', show: manager},
    ]},
    {label: 'রিপোর্ট', icon: '📈', desc: 'রিপোর্ট, পারফরম্যান্স চার্ট', items: [
      {href: '/reports', label: 'রিপোর্ট', icon: '📈', desc: 'দিন / মাস / তারিখ অনুযায়ী', primary: true, show: manager},
      {href: '/performance-chart', label: 'পারফরম্যান্স চার্ট', icon: '📋', desc: 'মাসিক ছক + টার্গেট'},
    ]},
    {label: 'স্টাফ সেকশন', icon: '👥', desc: manager ? 'শিট, তালিকা, কল, হাজিরা' : 'পারফরম্যান্স, শিট, কল', items: [
      {href: '/performance', short: 'স্টাফ', label: 'স্টাফ পারফরম্যান্স', icon: '📊', desc: 'কল, কনফার্ম, ডেলিভারি', primary: !manager},
      {href: '/staff-sheet', short: 'শিট', label: 'Staff Sheet', icon: '📄', desc: 'একজনের প্রতিদিনের শিট', primary: !manager},
      {href: '/users', label: 'স্টাফ তালিকা', icon: '👥', desc: 'নতুন স্টাফ, বেতন ও কমিশন', show: staffManager},
      {href: '/calls', label: 'কল লগ', icon: '☎️', desc: 'প্রতিদিনের রিসিভড কল', primary: !manager},
      {href: '/attendance', label: 'হাজিরা', icon: '🗓️', desc: 'উপস্থিত, ছুটি, অনুপস্থিত', show: staffManager},
      {href: '/salaries', label: 'বেতন ও লাভ-ক্ষতি', icon: '💸', desc: 'বেতন, কমিশন, মন্তব্য', show: owner},
    ]},
    one({href: '/ledger', label: 'মূল খাতা (সব)', icon: '💳', desc: 'আয়-ব্যয় একসাথে', show: manager}),
    one({href: '/shops', label: 'দোকান', icon: '🏬', desc: 'দোকান ও দায়িত্বে থাকা স্টাফ', show: staffManager}),
    {label: 'সেটিংস', icon: '⚙️', desc: 'ফর্ম, পাঠাও, পাসওয়ার্ড', items: [
      {href: '/settings', label: 'ফর্ম ও পণ্য সেটিংস', icon: '⚙️', desc: 'ফর্মের ঘর ও পণ্য', show: can(user, 'manage_fields')},
      {href: '/pathao', label: 'পাঠাও সেটিংস', icon: '🛵', desc: 'স্টোর, সাব-দোকান, সংযোগ', show: staffManager},
      {href: '/profile', label: 'পাসওয়ার্ড সেটিংস', icon: '🔑', desc: 'নিজের পাসওয়ার্ড বদল'},
      {href: '/old-data', label: 'পুরোনো হিসাব মুছুন', icon: '🗑️', desc: 'এক্সেলে রেখে নতুন করে শুরু', show: owner},
    ]},
    one({href: '/audit', label: 'অডিট', icon: '🔍', desc: 'কে কখন কী বদলেছে', show: owner}),
    one({href: '/guide', label: 'সহায়িকা', icon: '❓', desc: 'কীভাবে ব্যবহার করবেন'}),
  ];
  return groups.map(g => ({...g, items: g.items.filter(i => i.show !== false).map(({show: _, ...i}) => i)})).filter(g => g.items.length);
}

export default function AppShell({user, children}: {user: User; children: React.ReactNode}) {
  async function logout() {
    'use server';
    await destroySession();
    redirect('/login');
  }
  const groups = navFor(user);
  const account = <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/10 p-3 text-[15px] text-emerald-50">
    <span className="min-w-0"><b className="block truncate text-lg text-white">{user.name}</b>{user.role}</span>
    <form action={logout}><button className="rounded-lg bg-white/15 px-4 py-2.5 text-base font-bold text-white hover:bg-white/25">লগআউট</button></form>
  </div>;
  return <div className="flex min-h-screen">
    <aside className="sticky top-0 hidden h-screen w-[330px] shrink-0 flex-col gap-4 bg-gradient-to-b from-emerald-800 via-emerald-700 to-teal-800 p-4 lg:flex">
      <div className="px-1 pt-2"><Brand /></div>
      <RefreshButton className="flex min-h-16 shrink-0 items-center justify-center gap-3 rounded-xl bg-white/20 text-[21px] font-bold text-white ring-1 ring-white/25 hover:bg-white/25"/>
      <div className="min-h-0 flex-1 overflow-y-auto"><SidebarNav groups={groups} /></div>
      {account}
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <MobileNav groups={groups} footer={account} />
      <main className="min-w-0 flex-1 px-3 pb-36 pt-4 sm:px-6 lg:pb-6">{children}</main>
      <footer className="hidden border-t border-slate-200 px-6 py-3 text-[13px] text-slate-500 lg:block">{BRAND} • খাতা → অ্যাপস এন্ট্রি → অটো হিসাব • সময় অঞ্চল: এশিয়া/ঢাকা</footer>
    </div>
  </div>;
}
