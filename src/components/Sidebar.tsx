'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect, useState, type ReactNode} from 'react';
import RefreshButton from '@/components/RefreshButton';
import {BRAND, TAGLINE} from '@/lib/format';

export type NavItem = {href: string; label: string; icon: string; desc: string; primary?: boolean; short?: string};
const active = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

export function SidebarNav({items}: {items: NavItem[]}) {
  const path = usePathname();
  return <nav className="flex flex-col gap-1">{items.map(n => {
    const on = active(path, n.href);
    return <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
      className={`flex items-center gap-3 rounded-xl px-3 py-2 transition ${on ? 'bg-white/95 text-emerald-700 shadow-[0_6px_18px_-8px_rgba(5,150,105,0.5)]' : 'text-emerald-50/90 hover:bg-white/10'}`}>
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-2xl ${on ? 'bg-emerald-50' : 'bg-white/10'}`}>{n.icon}</span>
      <span className="min-w-0 flex-1">
        <span className={`block text-base font-bold ${on ? 'text-emerald-800' : 'text-white'}`}>{n.label}</span>
        <span className={`block truncate text-[13px] ${on ? 'text-emerald-800' : 'text-white/90'}`}>{n.desc}</span>
      </span>
    </Link>;
  })}</nav>;
}

export function Brand() {
  return <div className="flex items-center gap-3">
    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 text-2xl shadow-inner">🏪</span>
    <div className="min-w-0"><p className="truncate text-sm font-extrabold leading-tight text-white">{BRAND}</p><p className="text-[13px] text-white/90">{TAGLINE}</p></div>
  </div>;
}

/** Phone layout: top bar with a slide-in menu, and the main pages along the bottom. */
export function MobileNav({items, footer}: {items: NavItem[]; footer: ReactNode}) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);
  const current = items.find(n => active(path, n.href));
  const primary = items.filter(n => n.primary).slice(0, 6);
  return <>
    <header className="sticky top-0 z-40 flex items-center gap-3 bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-800 px-3 py-3 shadow-md lg:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-label="মেনু খুলুন" aria-expanded={open} className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-white/20 text-2xl leading-none text-white ring-1 ring-white/30 active:scale-95">☰<span className="mt-1 text-xs font-bold leading-none">মেনু</span></button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-extrabold leading-tight text-white">{BRAND}</p>
        <p className="truncate text-sm font-semibold text-white">{current ? `${current.icon} ${current.label}` : TAGLINE}</p>
      </div>
      <RefreshButton compact className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-white/20 text-2xl leading-none text-white ring-1 ring-white/30 active:scale-95"/>
    </header>
    {open && <div className="fixed inset-0 z-50 lg:hidden">
      <div onClick={() => setOpen(false)} className="absolute inset-0 bg-slate-900/50" />
      <div className="absolute left-0 top-0 flex h-full w-[320px] max-w-[88vw] flex-col bg-gradient-to-b from-emerald-800 via-emerald-700 to-teal-800 shadow-2xl">
        <div className="flex items-center justify-between px-4 pb-3 pt-4"><Brand />
          <button type="button" onClick={() => setOpen(false)} aria-label="বন্ধ করুন" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-2xl text-white ring-1 ring-white/30">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-8"><SidebarNav items={items} /><div className="mt-4">{footer}</div></div>
      </div>
    </div>}
    <nav aria-label="প্রধান মেনু" className="fixed bottom-0 left-0 right-0 z-40 border-t-2 border-emerald-500/40 bg-emerald-800 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-8px_rgba(0,0,0,0.35)] lg:hidden">
      <div className="mx-auto grid max-w-2xl" style={{gridTemplateColumns: `repeat(${primary.length}, minmax(0, 1fr))`}}>
        {primary.map(n => {
          const on = active(path, n.href);
          return <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className="flex min-h-[84px] touch-manipulation select-none flex-col items-center justify-center gap-1 px-0.5 py-2 active:scale-95">
            <span className={`flex h-12 w-12 items-center justify-center rounded-2xl text-[26px] leading-none ${on ? 'bg-white text-emerald-700 shadow' : 'text-emerald-50'}`}>{n.icon}</span>
            <span className={`w-full truncate text-center text-[13px] font-bold leading-tight text-white ${on ? 'underline decoration-2 underline-offset-2' : ''}`}>{n.short ?? n.label}</span>
          </Link>;
        })}
      </div>
    </nav>
  </>;
}
