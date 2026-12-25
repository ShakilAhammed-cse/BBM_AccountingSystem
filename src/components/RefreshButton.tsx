'use client';
import {useRouter} from 'next/navigation';
import {useTransition} from 'react';

/** Loads the newest data for the open page. Anything half-typed in a form stays. */
export default function RefreshButton({className, compact = false}: {className: string; compact?: boolean}) {
  const router = useRouter(), [busy, start] = useTransition();
  return <button type="button" disabled={busy} aria-label="রিফ্রেশ করুন" onClick={() => start(() => router.refresh())} className={className}>
    <span aria-hidden className={busy ? 'animate-spin' : ''}>🔄</span><span className={compact ? 'mt-1.5 text-base font-bold leading-none' : ''} aria-live="polite">{busy ? (compact ? '…' : 'আপডেট হচ্ছে…') : 'রিফ্রেশ'}</span>
  </button>;
}
