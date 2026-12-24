'use client';
import type {ReactNode} from 'react';
import {taka} from '@/lib/domain';

/** Filter form that applies as soon as a dropdown changes; dates and text wait for the button. */
export function FilterForm({children, className}: {children: ReactNode; className?: string}) {
  return <form className={className} onChange={e => { if (e.target instanceof HTMLSelectElement) e.currentTarget.requestSubmit(); }}>{children}</form>;
}

/** Submit button that asks first. */
export function ConfirmButton({children, message, className, formAction}: {children: ReactNode; message: string; className?: string; formAction?: (fd: FormData) => Promise<void>}) {
  return <button className={className} formAction={formAction} formNoValidate={!!formAction} onClick={e => { if (!window.confirm(message)) e.preventDefault(); }}>{children}</button>;
}

export function CsvButton({rows, name, className}: {rows: (string | number)[][]; name: string; className?: string}) {
  function save() {
    // A leading = + - @ would run as a formula in Excel, except in plain numbers.
    const cell = (v: string | number) => `"${(typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : String(v)).replace(/"/g, '""')}"`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\n')], {type: 'text/csv;charset=utf-8'}));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return <button type="button" onClick={save} className={className}>⬇️ CSV</button>;
}

const number = (form: HTMLFormElement, name: string) => {
  const raw = (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? '';
  return Number(raw.replace(/[০-৯]/g, c => String('০১২৩৪৫৬৭৮৯'.indexOf(c)))) || 0;
};
/** Shows quantity × price + delivery charge while the surrounding form is filled in. */
export function LiveTotal({price, initial = 0}: {price: string; initial?: number}) {
  return <output className="block rounded-xl bg-emerald-50 px-3 py-2 text-lg font-extrabold text-emerald-700" ref={el => {
    const form = el?.closest('form');
    if (!el || !form) return;
    const update = () => { el.textContent = taka(Math.round(((number(form, 'quantity') || 1) * number(form, price) + number(form, 'delivery_charge')) * 100)); };
    form.addEventListener('input', update);
    return () => form.removeEventListener('input', update);
  }}>{taka(initial)}</output>;
}
