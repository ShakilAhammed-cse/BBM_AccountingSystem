// Reads order rows pasted from Excel or an older program. No server imports, so it can be tested alone.
import {digits, money, validDate} from './domain';
import {ORDER_STATUSES, STATUS_LABEL, type OrderStatus} from './order-meta';

export const IMPORT_COLUMNS = ['orderDate', 'shop', 'subStore', 'customerName', 'customerPhone', 'customerAddress', 'productName', 'quantity', 'purchasePrice', 'extraExpense', 'otherCost',
  'sellingPrice', 'deliveryCharge', 'courierFee', 'codAmount', 'advancePaid', 'courier', 'staff', 'staffCommission', 'status', 'consignmentId', 'note'] as const;
type Column = typeof IMPORT_COLUMNS[number];
export const IMPORT_LIMIT = 500;

export type ImportRow = {
  line: number; date: string; shop: string; subStore: string; customer: string; phone: string; address: string; product: string;
  quantity: number; unit_price: number; purchase: number; extra: number; other_cost: number; delivery_charge: number; courier_fee: number;
  cod_amount: number | null; advance: number; courier: string; staff: string; commission: number | null; status: OrderStatus; consignment_no: string; notes: string;
};
export type ImportError = {line: number; reason: string};

const STATUS_WORDS: Record<string, OrderStatus> = {
  ...Object.fromEntries(ORDER_STATUSES.flatMap(s => [[s, s], [STATUS_LABEL[s], s]])),
  confirm: 'confirmed', complete: 'delivered', return: 'returned', cancel: 'cancelled', canceled: 'cancelled',
};
const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

/** Splits pasted text into cells. Tabs win over commas; quoted cells may hold commas and line breaks. */
export function splitCells(text: string): {line: number; cells: string[]}[] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), sep = src.split('\n', 1)[0].includes('\t') ? '\t' : ',';
  const rows: {line: number; cells: string[]}[] = [];
  let cells: string[] = [], cell = '', quoted = false, line = 1, start = 1;
  const end = () => { cells.push(cell.trim()); cell = ''; };
  const endRow = () => { end(); if (cells.some(Boolean)) rows.push({line: start, cells}); cells = []; start = line + 1; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else { if (c === '\n') line++; cell += c; }
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === sep) end(); else if (c === '\n') { endRow(); line++; } else cell += c;
  }
  endRow();
  return rows;
}

function importDate(value: string) {
  const v = digits(value), m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(v);
  return validDate(m ? `${m[3].length === 2 ? '20' : ''}${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v);
}

export function parseImport(text: string): {rows: ImportRow[]; errors: ImportError[]} {
  const lines = splitCells(text), errors: ImportError[] = [], rows: ImportRow[] = [];
  if (!lines.length) return {rows, errors: [{line: 1, reason: 'কোনো সারি নেই'}]};
  const head = lines[0].cells.map(key), known = new Map(IMPORT_COLUMNS.map(c => [key(c), c]));
  const hasHeader = head.filter(h => known.has(h)).length >= 3;
  if (hasHeader) {
    const odd = lines[0].cells.filter((c, i) => c && !known.has(head[i]));
    if (odd.length) return {rows, errors: [{line: lines[0].line, reason: `অচেনা কলাম: ${odd.join(', ')}`}]};
  }
  const columns: (Column | undefined)[] = hasHeader ? head.map(h => known.get(h)) : [...IMPORT_COLUMNS];
  const body = hasHeader ? lines.slice(1) : lines;
  if (!body.length) return {rows, errors: [{line: 1, reason: 'হেডারের নিচে কোনো সারি নেই'}]};
  if (body.length > IMPORT_LIMIT) return {rows, errors: [{line: 1, reason: `একবারে সর্বোচ্চ ${IMPORT_LIMIT} সারি দেওয়া যায়`}]};

  for (const {line, cells} of body) {
    try {
      // An unquoted comma inside an address would shift every amount after it.
      if (cells.slice(columns.length).some(Boolean)) throw Error('কলাম বেশি হয়েছে। লেখার ভেতরে কমা থাকলে এক্সেল থেকে কপি করে পেস্ট করুন');
      const get = (c: Column) => cells[columns.indexOf(c)] ?? '';
      const amount = (c: Column) => {
        const v = get(c).replace(/[৳,\s]/g, '');
        if (!v) return 0;
        try { return money(v); } catch { throw Error(`${c} সঠিক টাকা নয়: ${get(c)}`); }
      };
      const need = (c: Column, label: string) => { const v = get(c); if (!v) throw Error(`${label} নেই`); return v; };
      const q = digits(get('quantity') || '1');
      if (!/^[1-9]\d{0,5}$/.test(q)) throw Error('পরিমাণ সঠিক নয়');
      const quantity = Number(q), selling = amount('sellingPrice');
      if (selling <= 0) throw Error('sellingPrice দিতে হবে');
      if (selling % quantity) throw Error('sellingPrice (মোট) পরিমাণ দিয়ে ভাগ যায় না');
      const word = get('status').toLowerCase(), status = word ? STATUS_WORDS[word] : 'confirmed';
      if (!status) throw Error(`অচেনা স্ট্যাটাস: ${get('status')}`);
      rows.push({
        line, date: importDate(need('orderDate', 'তারিখ')), shop: need('shop', 'দোকান'), subStore: get('subStore'), customer: need('customerName', 'কাস্টমারের নাম'), phone: digits(get('customerPhone')),
        address: get('customerAddress'), product: need('productName', 'পণ্য'), quantity, unit_price: selling / quantity, purchase: amount('purchasePrice'), extra: amount('extraExpense'), other_cost: amount('otherCost'),
        delivery_charge: amount('deliveryCharge'), courier_fee: amount('courierFee'), cod_amount: get('codAmount') ? amount('codAmount') : null, advance: amount('advancePaid'), courier: get('courier'),
        staff: get('staff'), commission: get('staffCommission') ? amount('staffCommission') : null, status, consignment_no: get('consignmentId').slice(0, 100), notes: get('note'),
      });
    } catch (e) { errors.push({line, reason: (e as Error).message}); }
  }
  return {rows, errors};
}

/** Finds a name exactly, or ignoring capitals when that leaves a single match. */
export function byName<T extends {name: string}>(list: T[], name: string): T | undefined {
  const exact = list.filter(x => x.name.trim() === name);
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const loose = list.filter(x => x.name.trim().toLowerCase() === name.toLowerCase());
  return loose.length === 1 ? loose[0] : undefined;
}
