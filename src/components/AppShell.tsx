import {redirect} from 'next/navigation';
import {Brand, MobileNav, SidebarNav, type NavItem} from '@/components/Sidebar';
import {destroySession} from '@/lib/auth';
import {can, type User} from '@/lib/domain';
import {BRAND} from '@/lib/format';

function navFor(user: User): NavItem[] {
  const manager = user.role !== 'staff', owner = user.role === 'owner';
  const items: (NavItem & {show?: boolean})[] = [
    {href: '/dashboard', label: 'ড্যাশবোর্ড', icon: '🏠', desc: 'মোট বিক্রয়, ক্রয়, লাভ', primary: true},
    {href: '/transactions', short: 'অর্ডার', label: 'অর্ডার খাতা', icon: '🧾', desc: 'সব অর্ডারের লিস্ট ও এন্ট্রি', primary: true},
    {href: '/sales', label: 'বিক্রয় খাতা', icon: '🟢', desc: 'বিক্রয় + ফলাফল', show: manager},
    {href: '/expenses', short: 'খরচ', label: 'খরচ খাতা', icon: '🔴', desc: 'ক্রয় ও খরচ এন্ট্রি', primary: true, show: manager},
    {href: '/reports', label: 'রিপোর্ট', icon: '📈', desc: 'দিন / মাস / তারিখ অনুযায়ী', primary: true, show: manager},
    {href: '/performance', label: 'স্টাফ সেকশন', icon: '📊', desc: 'পারফরম্যান্স চার্ট ও শিট', primary: true, short: 'স্টাফ'},
    {href: '/staff-sheet', label: 'Staff Sheet', icon: '📋', desc: 'একজনের প্রতিদিনের শিট', primary: !manager},
    {href: '/calls', label: 'কল লগ', icon: '☎️', desc: 'প্রতিদিনের রিসিভড কল', primary: !manager},
    {href: '/salaries', label: 'বেতন ও লাভ-ক্ষতি', icon: '💰', desc: 'বেতন, কমিশন, মন্তব্য', show: owner},
    {href: '/attendance', label: 'হাজিরা', icon: '🗓️', desc: 'উপস্থিত, ছুটি, অনুপস্থিত', show: can(user, 'manage_staff')},
    {href: '/ledger', label: 'মূল খাতা (সব)', icon: '💳', desc: 'আয়-ব্যয় একসাথে', show: manager},
    {href: '/users', label: 'স্টাফ অ্যাকাউন্ট', icon: '👥', desc: 'অ্যাকাউন্ট ও কমিশন রেট', show: can(user, 'manage_staff')},
    {href: '/shops', label: 'দোকান', icon: '🏬', desc: 'দোকান ও দায়িত্বে থাকা স্টাফ', show: can(user, 'manage_staff')},
    {href: '/settings', label: 'সেটিংস', icon: '⚙️', desc: 'ফর্মের ঘর ও পণ্য', show: can(user, 'manage_fields')},
    {href: '/audit', label: 'অডিট', icon: '🔍', desc: 'কে কখন কী বদলেছে', show: owner},
    {href: '/profile', label: 'পাসওয়ার্ড', icon: '🔑', desc: 'নিজের পাসওয়ার্ড বদল'},
    {href: '/guide', label: 'সহায়িকা', icon: '❓', desc: 'কীভাবে ব্যবহার করবেন'},
  ];
  return items.filter(i => i.show !== false).map(({show: _, ...i}) => i);
}

export default function AppShell({user, children}: {user: User; children: React.ReactNode}) {
  async function logout() {
    'use server';
    await destroySession();
    redirect('/login');
  }
  const items = navFor(user);
  const account = <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/10 p-3 text-[13px] text-emerald-50">
    <span className="min-w-0"><b className="block truncate text-sm text-white">{user.name}</b>{user.role}</span>
    <form action={logout}><button className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25">লগআউট</button></form>
  </div>;
  return <div className="flex min-h-screen">
    <aside className="sticky top-0 hidden h-screen w-[290px] shrink-0 flex-col gap-4 bg-gradient-to-b from-emerald-800 via-emerald-700 to-teal-800 p-4 lg:flex">
      <div className="px-1 pt-2"><Brand /></div>
      <div className="min-h-0 flex-1 overflow-y-auto"><SidebarNav items={items} /></div>
      {account}
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <MobileNav items={items} footer={account} />
      <main className="min-w-0 flex-1 px-3 pb-32 pt-4 sm:px-6 lg:pb-6">{children}</main>
      <footer className="hidden border-t border-slate-200 px-6 py-3 text-[13px] text-slate-500 lg:block">{BRAND} • খাতা → অ্যাপস এন্ট্রি → অটো হিসাব • সময় অঞ্চল: এশিয়া/ঢাকা</footer>
    </div>
  </div>;
}
