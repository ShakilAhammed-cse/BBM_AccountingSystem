// Shared by server and client code: keep this file free of server-only imports.
export const ORDER_STATUSES = ['confirmed', 'delivered', 'returned', 'cancelled'] as const;
export type OrderStatus = typeof ORDER_STATUSES[number];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  confirmed: 'Confirmed',
  delivered: 'Delivered',
  returned: 'Returned',
  cancelled: 'Cancelled',
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && (ORDER_STATUSES as readonly string[]).includes(value);
}

/** Existing orders saved before statuses existed have NULL and count as Confirmed. */
export function effectiveStatus(value: unknown): OrderStatus {
  return isOrderStatus(value) ? value : 'confirmed';
}

export type CommissionType = 'fixed' | 'percent';

/** fixed: rate is paisa per delivery. percent: rate is hundredths of a percent of the sale. */
export function commissionFor(type: unknown, rate: unknown, sale: unknown): number {
  const r = Number(rate) || 0;
  if (type === 'percent') return Math.round((Number(sale) || 0) * r / 10000);
  return r;
}

export function rateText(type: unknown, rate: unknown): string {
  const r = Number(rate) || 0;
  if (type === 'percent') return `${new Intl.NumberFormat('bn-BD', {maximumFractionDigits: 2}).format(r / 100)}% (বিক্রয়মূল্যের)`;
  return `${new Intl.NumberFormat('bn-BD', {style: 'currency', currency: 'BDT', maximumFractionDigits: 2}).format(r / 100)} / ডেলিভারি`;
}

export function conversion(confirmed: number, calls: number): string {
  if (!calls) return '—';
  return new Intl.NumberFormat('bn-BD', {maximumFractionDigits: 1}).format((confirmed / calls) * 100) + '%';
}
