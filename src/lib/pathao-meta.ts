// Pathao statuses in plain English. Shared by server and client code: no server-only imports.
import type {OrderStatus} from './order-meta';

export const STEPS = [
  {title: 'Accepted', text: 'Order confirmed and pickup requested'},
  {title: 'Picked', text: 'Parcel received from the shop'},
  {title: 'In Transit', text: 'At a sorting hub or on the way'},
  {title: 'Ready for Delivery', text: 'With the delivery rider'},
  {title: 'Delivered', text: 'Received by the customer'},
] as const;

type Tone = 'normal' | 'success' | 'warning' | 'danger';
/** `step` counts from 1. `order` is what the order's own status becomes. */
type Meta = {label: string; step?: number; tone?: Tone; order?: OrderStatus; /** Not a parcel position: shown in the history only. */ note?: true};

const META: Record<string, Meta> = {
  'booked': {label: 'Parcel booked with Pathao', step: 1},
  'created': {label: 'Order accepted', step: 1},
  'pending': {label: 'Order accepted', step: 1},
  'updated': {label: 'Order details updated', note: true},
  'pickup-requested': {label: 'Pickup requested', step: 1},
  'assigned-for-pickup': {label: 'Rider assigned for pickup', step: 1},
  'picked': {label: 'Parcel picked up', step: 2, order: 'shipped'},
  'pickup-failed': {label: 'Pickup failed', step: 1, tone: 'danger'},
  'pickup-cancelled': {label: 'Pickup cancelled', step: 1, tone: 'danger', order: 'cancelled'},
  'at-the-sorting-hub': {label: 'At the sorting hub', step: 3, order: 'shipped'},
  'in-transit': {label: 'In transit', step: 3, order: 'shipped'},
  'received-at-last-mile-hub': {label: 'Received at the delivery hub', step: 3, order: 'shipped'},
  'assigned-for-delivery': {label: 'Out for delivery', step: 4, order: 'shipped'},
  'delivered': {label: 'Delivered', step: 5, tone: 'success', order: 'delivered'},
  'partial-delivery': {label: 'Partially delivered', step: 4, tone: 'warning'},
  'delivery-failed': {label: 'Delivery failed', tone: 'danger'},
  'on-hold': {label: 'On hold', tone: 'warning'},
  'returned': {label: 'Returned', tone: 'danger', order: 'returned'},
  'paid-return': {label: 'Returned (delivery fee paid)', tone: 'danger', order: 'returned'},
  'exchanged': {label: 'Exchanged', tone: 'warning'},
  'paid': {label: 'Payment settled by Pathao', note: true},
};
const ALIAS: Record<string, string> = {
  'return': 'returned', 'exchange': 'exchanged', 'hold': 'on-hold', 'payment-invoice': 'paid', 'partial-delivered': 'partial-delivery',
  'delivery-assigned': 'assigned-for-delivery', 'pickup-cancel': 'pickup-cancelled',
};

/** "order.In_Transit" and "In Transit" both become "in-transit". */
export function eventKey(value: unknown): string {
  const key = String(value ?? '').trim().toLowerCase().replace(/^order\./, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return ALIAS[key] ?? key;
}
/** A status Pathao adds later is still shown, by its own name. */
export function eventMeta(key: string): Meta {
  if (Object.hasOwn(META, key)) return META[key];
  const text = key.replace(/-/g, ' ');
  return {label: text ? text[0].toUpperCase() + text.slice(1) : 'Update'};
}
/** Statuses after which nothing is left to cancel at Pathao. */
const ENDED = ['pickup-cancelled', 'delivered', 'partial-delivery', 'returned', 'paid-return', 'exchanged'];
export const parcelEnded = (status: string | null | undefined) => ENDED.includes(status ?? '');
/** The order's own page in the Pathao merchant panel (the same link Pathao's WooCommerce plugin uses). */
export const pathaoOrderUrl = (consignment: string) => `https://merchant.pathao.com/courier/orders/${encodeURIComponent(consignment)}`;
/** Pathao's COD fee until its own figure arrives: 1% of what it collects. */
export const estimatedCodFee = (cod: number) => Math.round(cod / 100);
export const TONE_CHIP: Record<Tone, string> = {
  normal: 'bg-sky-50 text-sky-800 ring-sky-300', success: 'bg-emerald-50 text-emerald-800 ring-emerald-300',
  warning: 'bg-amber-50 text-amber-900 ring-amber-400', danger: 'bg-rose-50 text-rose-800 ring-rose-300',
};

/** Pathao times without a zone are Bangladesh time. */
export function pathaoTime(value: unknown, now = new Date()): Date {
  const s = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return now;
  const zoned = /(Z|[+-]\d{2}:?\d{2})$/i.test(s.slice(10));
  const d = new Date(zoned ? s : `${s.length === 10 ? `${s}T00:00:00` : s.replace(' ', 'T')}+06:00`);
  return Number.isNaN(d.getTime()) ? now : d;
}
export const dhakaDate = (d: Date) => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Dhaka'}).format(d);
export const dhakaDateTime = (d: Date | string) => new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true}).format(new Date(d));

/** "+880 1712-345678" becomes "01712345678"; anything that is not a mobile number becomes ''. */
export function mobile(value: string): string {
  const d = value.replace(/\D/g, '').replace(/^(00)?88(?=01)/, '');
  return /^01[3-9]\d{8}$/.test(d) ? d : '';
}
/** What Pathao collects, in paisa: selling price (delivery charge included) minus the advance, in whole taka. */
export const codAmount = (sale: number, advance: number, typed?: number | string | null) =>
  Math.max(0, Math.round((typed == null ? sale - advance : Number(typed)) / 100) * 100);
