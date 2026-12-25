'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect, useState, type ReactNode} from 'react';
import RefreshButton from '@/components/RefreshButton';
import {BRAND, TAGLINE} from '@/lib/format';

export type NavItem = {href: string; label: string; icon: string; desc: string; primary?: boolean; short?: string};
/** One line of the menu: a page, or a dropdown holding several pages. */
export type NavGroup = {label: string; icon: string; desc: string; items: NavItem[]};
const active = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
const holds = (path: string, g: NavGroup) => g.items.some(i => active(path, i.href));

const rowCls = 'flex min-h-16 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition';
const Icon = ({on, children}: {on: boolean; children: ReactNode}) => <span aria-hidden className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-[32px] leading-none ${on ? 'bg-emerald-50' : 'bg-white/10'}`}>{children}</span>;
const Words = ({on, label, desc}: {on: boolean; label: string; desc: string}) => <span className="min-w-0 flex-1">
  <span className={`block text-[19px] font-bold leading-snug ${on ? 'text-emerald-800' : 'text-white'}`}>{label}</span>
  <span className={`block truncate text-[15px] ${on ? 'text-emerald-800' : 'text-white/90'}`}>{desc}</span>
</span>;

export function SidebarNav({groups}: {groups: NavGroup[]}) {
  const path = usePathname();
  // The dropdown with the open page starts open.
  const [open, setOpen] = useState<string[]>(() => groups.filter(g => holds(path, g)).map(g => g.label));
  return <nav className="flex flex-col gap-1.5">{groups.map(g => {
    if (g.items.length === 1) {
      const n = g.items[0], on = active(path, n.href);
      return <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={`${rowCls} ${on ? 'bg-white/95 shadow-[0_6px_18px_-8px_rgba(5,150,105,0.5)]' : 'hover:bg-white/10'}`}><Icon on={on}>{n.icon}</Icon><Words on={on} label={n.label} desc={n.desc}/></Link>;
    }
    const shown = open.includes(g.label), inside = holds(path, g);
    return <div key={g.label} className={shown ? 'rounded-xl bg-black/15 pb-2' : ''}>
      <button type="button" aria-expanded={shown} onClick={() => setOpen(o => (o.includes(g.label) ? o.filter(l => l !== g.label) : [...o, g.label]))} className={`${rowCls} hover:bg-white/10 ${inside && !shown ? 'bg-white/15 ring-1 ring-white/40' : ''}`}>
        <Icon on={false}>{g.icon}</Icon><Words on={false} label={g.label} desc={g.desc}/>
        <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 text-lg text-white transition-transform ${shown ? 'rotate-180' : ''}`}>▼</span>
      </button>
      {shown && <ul className="mt-1 space-y-1 pl-5 pr-2">{g.items.map(n => {
        const on = active(path, n.href);
        return <li key={n.href}><Link href={n.href} aria-current={on ? 'page' : undefined} className={`flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 text-lg font-bold leading-snug ${on ? 'bg-white/95 text-emerald-800' : 'text-white hover:bg-white/10'}`}><span aria-hidden className="text-[28px] leading-none">{n.icon}</span>{n.label}</Link></li>;
      })}</ul>}
    </div>;
  })}</nav>;
}

export function Brand() {
  return <div className="flex items-center gap-3">
    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-[32px] shadow-inner">🏪</span>
    <div className="min-w-0"><p className="truncate text-xl font-extrabold leading-tight text-white">{BRAND}</p><p className="text-sm text-white/90">{TAGLINE}</p></div>
  </div>;
}

/** Phone layout: top bar with a slide-in menu, and the main pages along the bottom. */
export function MobileNav({groups, footer}: {groups: NavGroup[]; footer: ReactNode}) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);
  const current = groups.flatMap(g => g.items).find(n => active(path, n.href));
  // A page without its own bottom button lights up the first one of its dropdown.
  const primary = groups.flatMap(g => {
    const own = g.items.filter(n => n.primary), hit = own.some(n => active(path, n.href));
    return own.map((n, i) => ({...n, on: active(path, n.href) || (!hit && i === 0 && holds(path, g))}));
  }).slice(0, 6);
  return <>
    <header className="sticky top-0 z-40 flex items-center gap-3 bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-800 px-3 py-3 shadow-md lg:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-label="মেনু খুলুন" aria-expanded={open} className="flex h-[72px] w-[72px] shrink-0 flex-col items-center justify-center rounded-2xl bg-white/20 text-[34px] leading-none text-white ring-1 ring-white/30 active:scale-95">☰<span className="mt-1.5 text-base font-bold leading-none">মেনু</span></button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[22px] font-extrabold leading-tight text-white">{BRAND}</p>
        <p className="line-clamp-2 text-[17px] font-semibold leading-snug text-white">{current ? `${current.icon} ${current.label}` : TAGLINE}</p>
      </div>
      <RefreshButton compact className="flex h-[72px] w-[72px] shrink-0 flex-col items-center justify-center rounded-2xl bg-white/20 text-[34px] leading-none text-white ring-1 ring-white/30 active:scale-95"/>
    </header>
    {open && <div className="fixed inset-0 z-50 lg:hidden">
      <div onClick={() => setOpen(false)} className="absolute inset-0 bg-slate-900/50" />
      <div className="absolute left-0 top-0 flex h-full w-[360px] max-w-[92vw] flex-col bg-gradient-to-b from-emerald-800 via-emerald-700 to-teal-800 shadow-2xl">
        <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-4"><Brand />
          <button type="button" onClick={() => setOpen(false)} aria-label="বন্ধ করুন" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-3xl text-white ring-1 ring-white/30">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-8"><SidebarNav groups={groups} /><div className="mt-4">{footer}</div></div>
      </div>
    </div>}
    <nav aria-label="প্রধান মেনু" className="fixed bottom-0 left-0 right-0 z-40 border-t-2 border-emerald-500/40 bg-emerald-800 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-8px_rgba(0,0,0,0.35)] lg:hidden">
      <div className="mx-auto grid max-w-2xl" style={{gridTemplateColumns: `repeat(${primary.length}, minmax(0, 1fr))`}}>
        {primary.map(n => <Link key={n.href} href={n.href} aria-current={n.on ? 'page' : undefined} className="flex min-h-[100px] touch-manipulation select-none flex-col items-center justify-center gap-1.5 px-px py-2 active:scale-95">
          <span aria-hidden className={`flex h-[54px] w-[54px] items-center justify-center rounded-2xl text-[36px] leading-none ${n.on ? 'bg-white shadow' : ''}`}>{n.icon}</span>
          <span className={`w-full text-center text-[15px] font-extrabold leading-tight text-white min-[400px]:text-base ${n.on ? 'underline decoration-2 underline-offset-4' : ''}`}>{n.short ?? n.label}</span>
        </Link>)}
      </div>
    </nav>
  </>;
}
