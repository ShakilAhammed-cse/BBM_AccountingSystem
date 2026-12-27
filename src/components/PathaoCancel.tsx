'use client';
import {useEffect, useRef, useState} from 'react';
import {pathaoOrderUrl} from '@/lib/pathao-meta';

/** `account` tells which of the shop's Pathao logins the parcel is under. */
export type LiveParcel = {consignment: string; account: string};

export const OpenInPathao = ({parcel, className = 'btn', onClick}: {parcel: LiveParcel; className?: string; onClick?: () => void}) =>
  <a href={pathaoOrderUrl(parcel.consignment)} target="_blank" rel="noreferrer" className={className} onClick={onClick}>🔗 Open in Pathao</a>;

export const CancelText = ({parcel}: {parcel: LiveParcel}) => <>
  <b className="block">⚠️ পাঠাওয়ে পার্সেলটি এখনো চালু আছে</b>
  এখানে বাতিল করলে পাঠাওয়ে নিজে থেকে ক্যানসেল হয় না। পাঠাও মার্চেন্ট অ্যাপেও অর্ডারটি ক্যানসেল করুন।
  <span className="mt-1 block text-sm">Consignment ID: <b className="font-mono">{parcel.consignment}</b>{parcel.account && <> • অ্যাকাউন্ট: <b>{parcel.account.replace(/_/g, ' ')}</b></>}</span></>;

/** Shown in the order form while Cancelled is picked for an order whose parcel is still running. */
export function CancelNotice({parcel}: {parcel: LiveParcel}) {
  const ref = useRef<HTMLDivElement>(null), [on, set] = useState(false);
  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const update = () => set((form.elements.namedItem('order_status') as HTMLSelectElement | null)?.value === 'cancelled');
    update();
    form.addEventListener('input', update);
    return () => form.removeEventListener('input', update);
  }, []);
  return <div ref={ref} role="status" className={on ? 'field full' : 'hidden'}>{on && <div className="notice error"><CancelText parcel={parcel}/><div className="mt-3"><OpenInPathao parcel={parcel}/></div></div>}</div>;
}
