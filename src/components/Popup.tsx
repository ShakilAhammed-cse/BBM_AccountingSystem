'use client';
import {useRouter} from 'next/navigation';
import {useEffect, useRef, useState, useTransition, type ReactNode} from 'react';

type Frame = {title: string; subtitle?: string; wide?: boolean; children: ReactNode};

export function Dialog({title, subtitle, wide, children, open, onClose, keep}: Frame & {open: boolean; onClose: () => void; keep?: boolean}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal(); else if (!open && d.open) d.close();
  }, [open]);
  // `keep`: only the buttons close it, so a stray click or Esc cannot throw away a half-filled form.
  return <dialog ref={ref} aria-label={title} className={`popup ${wide ? 'wide' : ''}`} onClose={e => { if (e.target === e.currentTarget && open) onClose(); }}
    onCancel={e => { if (e.target === e.currentTarget && keep) e.preventDefault(); }} onClick={e => { if (!keep && e.target === e.currentTarget) onClose(); }}>
    <div className="flex max-h-[94dvh] flex-col sm:max-h-[90dvh]">
      <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-emerald-700 to-teal-700 px-5 py-4">
        <div className="min-w-0"><h2 className="text-lg font-extrabold text-white">{title}</h2>{subtitle && <p className="mt-0.5 text-sm text-white/90">{subtitle}</p>}</div>
        <button type="button" onClick={onClose} aria-label="বন্ধ করুন" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20 text-xl text-white hover:bg-white/30">✕</button>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
    </div>
  </dialog>;
}

/** A button that opens a popup. What was typed stays there if it is closed and opened again. */
export function PopupButton({label, className, startOpen = false, ...frame}: Frame & {label: ReactNode; className?: string; startOpen?: boolean}) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(startOpen), [startOpen]);
  return <><button type="button" className={className} onClick={() => setOpen(true)}>{label}</button><Dialog {...frame} keep open={open} onClose={() => setOpen(false)}/></>;
}

/** A popup that belongs to the page address; closing it goes to `closeTo`. */
export function PagePopup({closeTo, keep, ...frame}: Frame & {closeTo: string; keep?: boolean}) {
  const router = useRouter(), [open, setOpen] = useState(true);
  return <Dialog {...frame} keep={keep} open={open} onClose={() => { setOpen(false); router.replace(closeTo, {scroll: false}); }}/>;
}

/** Form that shows an error in place and keeps every field as typed. */
export function StayForm({action, children, className}: {action: (fd: FormData) => Promise<{error: string}>; children: ReactNode; className?: string}) {
  const [error, setError] = useState(''), [busy, start] = useTransition();
  return <form className={className} aria-busy={busy} onSubmit={e => {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    setError('');
    start(async () => {
      const result = await action(fd);
      // Nothing comes back when it worked: the server has already moved to the next page.
      if (result?.error) setError(result.error);
    });
  }}>
    <fieldset disabled={busy} className="min-w-0">{children}</fieldset>
    {busy && <p role="status" className="mt-3 text-sm font-semibold text-slate-600">সেভ হচ্ছে…</p>}
    {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-200">⚠️ {error}</p>}
  </form>;
}
