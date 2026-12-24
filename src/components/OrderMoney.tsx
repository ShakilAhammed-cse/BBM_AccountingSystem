'use client';
import {useEffect, useRef, useState} from 'react';
import {taka} from '@/lib/domain';
import {commissionFor} from '@/lib/order-meta';
import {codAmount} from '@/lib/pathao-meta';

type Rate = {id: string; commission_type?: string; commission_rate?: number | string};

/** Live COD, commission and net profit under the order form. The server works the saved amounts out again. */
export default function OrderMoney({rates}: {rates: Rate[]}) {
  const ref = useRef<HTMLDivElement>(null);
  const [m, set] = useState({sale: 0, cod: 0, commission: 0, net: 0, delivered: false});
  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const text = (name: string) => ((form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? '').trim().replace(/[০-৯]/g, c => String('০১২৩৪৫৬৭৮৯'.indexOf(c)));
    const paisa = (name: string) => Math.round((Number(text(name)) || 0) * 100);
    const update = () => {
      const goods = (Number(text('quantity')) || 1) * paisa('sale'), sale = goods + paisa('delivery_charge'), rate = rates.find(r => r.id === text('staff_id'));
      const commission = text('commission_manual') ? paisa('commission_manual') : rate ? commissionFor(rate.commission_type, rate.commission_rate, goods) : 0;
      set({sale, commission, cod: codAmount(sale, paisa('advance'), text('cod_amount') ? paisa('cod_amount') : null), delivered: text('order_status') === 'delivered',
        net: sale - paisa('purchase') - paisa('extra') - paisa('courier_fee') - paisa('other_cost') - commission});
    };
    update();
    form.addEventListener('input', update);
    return () => form.removeEventListener('input', update);
  }, [rates]);
  const cell = (label: string, value: number, tone: string) => <div><p className="text-[13px] font-semibold text-slate-600">{label}</p><p className={`text-lg font-extrabold ${tone}`}>{taka(value)}</p></div>;
  return <div ref={ref} aria-live="polite" className="rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{cell('মোট বিক্রয়মূল্য', m.sale, 'text-emerald-700')}{cell('COD Amount', m.cod, 'text-sky-700')}{cell('Staff Commission', m.commission, 'text-rose-600')}{cell('Net Profit', m.net, m.net < 0 ? 'text-rose-600' : 'text-emerald-700')}</div>
    {!m.delivered && m.commission > 0 && <p className="mt-2 text-[13px] text-slate-600">কমিশন খাতায় বসবে অর্ডার ডেলিভার্ড হলে। ততক্ষণ লিস্টে Net Profit কমিশন ছাড়া দেখাবে।</p>}
  </div>;
}
