'use client';
import {useState} from 'react';

export default function CopyButton({text, className = 'btn'}: {text: string; className?: string}) {
  const [done, setDone] = useState('');
  async function copy() {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      // Older phones and plain http pages have no clipboard API.
      const box = document.createElement('textarea');
      box.value = text; box.style.position = 'fixed'; box.style.opacity = '0';
      document.body.append(box); box.select(); ok = document.execCommand('copy'); box.remove();
    }
    setDone(ok ? 'Copied ✓' : 'Copy failed');
    setTimeout(() => setDone(''), 2000);
  }
  return <button type="button" onClick={copy} className={className} aria-live="polite">{done || 'Copy'}</button>;
}
