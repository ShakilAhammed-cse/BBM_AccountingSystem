// Labels and date text. Shared by server and client code: no server-only imports.
import type {OrderStatus} from './order-meta';

export const BRAND = 'বাংলা বিজনেস';
export const TAGLINE = 'অর্ডার ও ট্রানজেকশন ড্যাশবোর্ড';

const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const MONTHS_SHORT = ['জানু', 'ফেব', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলা', 'আগ', 'সেপ', 'অক্টো', 'নভে', 'ডিসে'];
const DAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];

/** "22 ডিসে" */
export function bnShortDate(iso: string | null | undefined) {
  if (!iso) return '—';
  const [, m, d] = iso.split('-');
  return `${Number(d)} ${MONTHS_SHORT[Number(m) - 1]}`;
}
/** "22 ডিসে 2026" */
export const bnDate = (iso: string | null | undefined) => (iso ? `${bnShortDate(iso)} ${iso.slice(0, 4)}` : '—');
/** "22 ডিসেম্বর 2026, মঙ্গলবার" */
export function bnDateLong(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}, ${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
}
export const bnMonthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const pct = (n: number) => `${(Number.isFinite(n) ? n : 0).toFixed(1)}%`;

export const TXN_TYPES = ['sale', 'purchase', 'expense', 'salary', 'commission', 'income'] as const;
export type TxnType = typeof TXN_TYPES[number];
export const COST_TYPES: readonly TxnType[] = ['purchase', 'expense', 'commission', 'salary'];
export const isIncome = (t: TxnType) => t === 'sale' || t === 'income';

export const TYPE_META: Record<TxnType, {label: string; color: string; chip: string}> = {
  sale: {label: 'বিক্রয়', color: '#10b981', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200'},
  income: {label: 'অন্য আয়', color: '#0ea5e9', chip: 'bg-sky-50 text-sky-700 ring-sky-200'},
  purchase: {label: 'ক্রয়', color: '#f59e0b', chip: 'bg-amber-50 text-amber-700 ring-amber-200'},
  expense: {label: 'খরচ', color: '#ef4444', chip: 'bg-rose-50 text-rose-700 ring-rose-200'},
  commission: {label: 'কমিশন', color: '#ec4899', chip: 'bg-pink-50 text-pink-700 ring-pink-200'},
  salary: {label: 'বেতন', color: '#991b1b', chip: 'bg-red-50 text-red-700 ring-red-200'},
};

export const STATUS_META: Record<OrderStatus, {chip: string; dot: string; color: string}> = {
  pending: {chip: 'bg-slate-100 text-slate-700 ring-slate-300', dot: 'bg-slate-400', color: '#94a3b8'},
  confirmed: {chip: 'bg-indigo-50 text-indigo-700 ring-indigo-200', dot: 'bg-indigo-500', color: '#6366f1'},
  shipped: {chip: 'bg-violet-50 text-violet-700 ring-violet-200', dot: 'bg-violet-500', color: '#8b5cf6'},
  delivered: {chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500', color: '#10b981'},
  returned: {chip: 'bg-amber-50 text-amber-800 ring-amber-300', dot: 'bg-amber-500', color: '#f59e0b'},
  cancelled: {chip: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500', color: '#ef4444'},
};

export const ATTENDANCE = ['present', 'leave', 'absent', 'weekend'] as const;
export type Attendance = typeof ATTENDANCE[number];
export const ATT_META: Record<Attendance, {label: string; chip: string}> = {
  present: {label: 'উপস্থিত', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200'},
  leave: {label: 'ছুটি', chip: 'bg-amber-50 text-amber-700 ring-amber-200'},
  absent: {label: 'অনুপস্থিত', chip: 'bg-rose-50 text-rose-700 ring-rose-200'},
  weekend: {label: 'সাপ্তাহিক ছুটি', chip: 'bg-slate-100 text-slate-600 ring-slate-200'},
};

export const COURIERS = ['Steadfast', 'Pathao Courier', 'সুন্দরবন কুরিয়ার', 'RedX', 'স্ব-ডেলিভারি'];
export const PAYMENTS = ['Cash', 'bKash', 'Nagad', 'Bank Transfer', 'Card', 'Cash on Delivery'];
export const PALETTE = ['#10b981', '#0ea5e9', '#6366f1', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#ec4899', '#84cc16', '#f97316'];
