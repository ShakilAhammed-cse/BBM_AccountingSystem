// What the report page can show and what its Excel file can hold. No server code: the pickers use it too.
import {ORDER_STATUSES, STATUS_LABEL} from './order-meta';

export type Item = {key: string; label: string; subs?: {key: string; label: string}[]};
export type Group = {title: string; items: Item[]};

const CHARTS: Item[] = [
  {key: 'chart_income', label: 'আয় বনাম ব্যয়'}, {key: 'chart_profit', label: 'লাভের প্রবণতা'}, {key: 'chart_costs', label: 'ব্যয়ের খাত'},
  {key: 'chart_sellers', label: 'স্টাফ অনুযায়ী বিক্রয়'}, {key: 'chart_products', label: 'টপ প্রোডাক্ট'},
];
const BREAKDOWNS: Item[] = [{key: 'by_shop', label: 'দোকানভিত্তিক রিপোর্ট'}, {key: 'by_sub', label: 'সাব-দোকানভিত্তিক রিপোর্ট'}, {key: 'by_seller', label: 'স্টাফভিত্তিক রিপোর্ট'}];

/** Parts of the report page. */
export const PAGE_GROUPS: Group[] = [
  {title: 'উপরের ঘর', items: [
    {key: 'card_sale', label: 'মোট বিক্রয়'}, {key: 'card_purchase', label: 'মোট ক্রয়'}, {key: 'card_cost', label: 'মোট ব্যয়'}, {key: 'card_profit', label: 'নেট লাভ'},
    {key: 'card_expense', label: 'অতিরিক্ত খরচ'}, {key: 'card_pay', label: 'বেতন + কমিশন'}, {key: 'card_margin', label: 'লাভের মার্জিন'}, {key: 'card_orders', label: 'হিসাবে ধরা অর্ডার'}]},
  {title: 'চার্ট ও গ্রাফ', items: CHARTS},
  {title: 'ছক', items: [...BREAKDOWNS, {key: 'periods', label: 'দৈনিক / মাসিক হিসাব'}]},
];
export const PAGE_KEYS = PAGE_GROUPS.flatMap(g => g.items.map(i => i.key));

/** Sheets of the Excel file. A sheet with parts is picked part by part, as "orders.delivered". */
export const excelGroups = (owner: boolean): Group[] => [
  {title: 'মূল হিসাব', items: [
    {key: 'summary', label: 'সারসংক্ষেপ'}, {key: 'daily', label: 'দৈনিক হিসাব'}, {key: 'monthly', label: 'মাসিক হিসাব'},
    {key: 'orders', label: 'অর্ডার খাতা', subs: ORDER_STATUSES.map(s => ({key: s, label: STATUS_LABEL[s]}))},
    {key: 'sales', label: 'বিক্রয় খাতা', subs: [{key: 'auto', label: 'অর্ডারের বিক্রয়'}, {key: 'manual', label: 'সরাসরি বিক্রয়'}]},
    {key: 'expenses', label: 'খরচ খাতা', subs: [{key: 'purchase', label: 'ক্রয়'}, {key: 'expense', label: 'খরচ'}, {key: 'commission', label: 'কমিশন'}, {key: 'salary', label: 'বেতন'}]}]},
  {title: 'চার্ট ও গ্রাফ', items: CHARTS},
  {title: 'দোকান ও স্টাফ', items: [...BREAKDOWNS, {key: 'staff', label: 'স্টাফ পারফরম্যান্স'}, {key: 'calls', label: 'কল লগ'}, {key: 'attendance', label: 'হাজিরা'}, {key: 'targets', label: 'টার্গেট'},
    ...(owner ? [{key: 'salary', label: 'বেতন ও হাজিরা (শেষ মাস)'}, {key: 'salaries', label: 'সব মাসের বেতন'}, {key: 'salary_notes', label: 'বেতনের মন্তব্য'}] : [])]},
  {title: 'অন্য খাতা', items: [{key: 'cash', label: 'নগদ ক্যাশ'}, {key: 'cash_entries', label: 'ক্যাশ লেনদেন'}, {key: 'returns', label: 'রিটার্ন পণ্য'}, {key: 'memos', label: 'মেমোর তালিকা'}]},
];
/** Every box that can be ticked. */
export const leaves = (groups: Group[]) => groups.flatMap(g => g.items.flatMap(i => (i.subs ? i.subs.map(s => `${i.key}.${s.key}`) : [i.key])));
