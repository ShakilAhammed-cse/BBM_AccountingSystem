import type { ReactNode } from "react";

export const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50";
export const labelCls = "mb-1 block text-xs font-semibold tracking-wide text-slate-600";
export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60";
export const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60";
export const btnDanger =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06),0_8px_24px_-16px_rgba(15,23,42,0.18)] ${className}`}>
      {children}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
  bodyClass = "",
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <Card className={className}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            {title && <h3 className="text-base font-bold text-slate-800">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>}
          </div>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={`px-5 py-4 ${bodyClass}`}>{children}</div>
    </Card>
  );
}

const TONES: Record<string, { ring: string; value: string; bar: string; glow: string }> = {
  green: { ring: "ring-emerald-100", value: "text-emerald-700", bar: "bg-emerald-500", glow: "from-emerald-500/15" },
  red: { ring: "ring-rose-100", value: "text-rose-700", bar: "bg-rose-500", glow: "from-rose-500/15" },
  amber: { ring: "ring-amber-100", value: "text-amber-700", bar: "bg-amber-500", glow: "from-amber-500/15" },
  blue: { ring: "ring-sky-100", value: "text-sky-700", bar: "bg-sky-500", glow: "from-sky-500/15" },
  indigo: { ring: "ring-indigo-100", value: "text-indigo-700", bar: "bg-indigo-500", glow: "from-indigo-500/15" },
  slate: { ring: "ring-slate-200", value: "text-slate-700", bar: "bg-slate-400", glow: "from-slate-400/15" },
};

export function Stat({
  label,
  value,
  sub,
  tone = "slate",
  icon,
  hint,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: keyof typeof TONES | string;
  icon?: string;
  hint?: string;
}) {
  const t = TONES[tone] ?? TONES.slate;
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06),0_10px_30px_-18px_rgba(15,23,42,0.25)] ring-1 ${t.ring}`}>
      <div className={`pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-gradient-to-br ${t.glow} to-transparent`} />
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-slate-600">{label}</p>
        {icon && <span className="text-3xl leading-none">{icon}</span>}
      </div>
      <p className={`mt-2 text-2xl font-extrabold tracking-tight ${t.value}`}>{value}</p>
      {sub && <p className="mt-1 text-[13px] font-medium text-slate-600">{sub}</p>}
      <div className={`mt-3 h-1 w-12 rounded-full ${t.bar}`} />
      {hint && <p className="mt-2 text-[13px] text-slate-500">{hint}</p>}
    </div>
  );
}

export function Chip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-semibold ring-1 ${className}`}>
      {children}
    </span>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[13px] text-slate-500">{hint}</span>}
    </label>
  );
}

export function Empty({ text = "কোনো তথ্য পাওয়া যায়নি" }: { text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <span className="text-3xl">🗂️</span>
      <p className="text-sm text-slate-600">{text}</p>
    </div>
  );
}

export function Th({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return (
    <th className={`whitespace-nowrap px-3 py-2 text-left text-[13px] font-bold uppercase tracking-wide text-slate-600 ${className}`}>
      {children}
    </th>
  );
}

export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`whitespace-nowrap px-3 py-2 text-sm text-slate-700 ${className}`}>{children}</td>;
}

export function MiniBar({ value, max, tone = "bg-emerald-500" }: { value: number; max: number; tone?: string }) {
  const w = value > 0 && max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-1.5 w-full rounded-full bg-slate-100">
      <div className={`h-1.5 rounded-full ${tone}`} style={{ width: `${w}%` }} />
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  badge,
  action,
}: {
  title: string;
  subtitle?: string;
  badge?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">{title}</h1>
          {badge && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[13px] font-bold text-emerald-700 ring-1 ring-emerald-200">{badge}</span>
          )}
        </div>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/** Result of the last form submit, passed back in the page address. */
export function Notice({ok, error}: {ok?: string; error?: string}) {
  if (error) return <div role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-200">⚠️ {error}</div>;
  if (ok) return <div role="status" className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">✅ {ok}</div>;
  return null;
}

/** Labelled progress row, used for status and month comparisons. */
export function BarRow({label, value, share, color, dot}: {label: ReactNode; value: ReactNode; share: number; color: string; dot?: boolean}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="flex items-center gap-2 font-semibold text-slate-700">{dot && <span className="h-2 w-2 rounded-full" style={{background: color}} />}{label}</span>
        <span className="font-bold text-slate-600">{value}</span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{width: `${Math.min(100, Math.max(0, share * 100))}%`, background: color}} /></div>
    </div>
  );
}

const excelCls = 'inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold shadow-sm transition';
export function ExcelLinks({query = '', template = false}: {query?: string; template?: boolean}) {
  return <>
    <a href={`/api/export/excel${query ? `?${query}` : ''}`} download className={`${excelCls} bg-emerald-600 text-white hover:bg-emerald-700`}>⬇️ এক্সেল রিপোর্ট</a>
    {template && <a href="/api/export/template" download className={`${excelCls} border border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50`}>📗 খালি খাতা (এক্সেল)</a>}
  </>;
}
