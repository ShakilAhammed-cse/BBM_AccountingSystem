import ExcelJS from "exceljs";
import { BRAND, COURIERS, PAYMENTS, bnMonthLabel } from "./format";
import { currentMonth } from "./domain";
import { STATUS_LABEL } from "./order-meta";
import { addCharts, type ChartSheet } from "./excel-charts";

/* ---------------- স্টাইল হেল্পার ---------------- */
const GREEN = "FF047857";
const GREEN_LIGHT = "FFECFDF5";
const RED = "FFB02A37";
const RED_LIGHT = "FFFFF1F2";
const SLATE = "FF334155";
const AMBER = "FFB45309";
const AMBER_LIGHT = "FFFFFBEB";
const GREY_LIGHT = "FFF1F5F9";

const thin = { style: "thin" as const, color: { argb: "FFCBD5E1" } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };

function money(c: ExcelJS.Cell, isRed = false) {
  c.numFmt = "#,##0";
  c.alignment = { horizontal: "right" };
  c.font = { color: { argb: isRed ? RED : "FF0F5132" }, bold: false };
  c.border = BORDER;
}

function textCell(c: ExcelJS.Cell, opts: { bold?: boolean; fill?: string; color?: string; center?: boolean } = {}) {
  c.font = { bold: opts.bold ?? false, color: { argb: opts.color ?? SLATE } };
  if (opts.fill) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: opts.fill } };
  if (opts.center) c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  c.border = BORDER;
}

/**
 * শিটের শিরোনাম লেখা — শুধু সারি ১ ব্যবহার করা হয়, যাতে সারি ২-এ
 * "মোট" সারির ফর্মুলা নিরাপদে বসানো যায়। (সারি ২ মার্জ করলে ফর্মুলা নষ্ট হয়)
 */
function title(ws: ExcelJS.Worksheet, main: string, sub: string, span: number) {
  ws.mergeCells(1, 1, 1, span);
  const t = ws.getCell(1, 1);
  t.value = {
    richText: [
      { font: { bold: true, size: 14, color: { argb: "FFFFFFFF" } }, text: `${main}   ` },
      { font: { size: 9, color: { argb: "FFD1FAE5" } }, text: sub },
    ],
  };
  t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } };
  t.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
  ws.getRow(1).height = 40;
}

/** টেবিলের হেডার সারি */
function headers(ws: ExcelJS.Worksheet, row: number, cols: string[], fill = GREEN) {
  cols.forEach((h, i) => {
    const c = ws.getCell(row, i + 1);
    c.value = h;
    c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = BORDER;
  });
  ws.getRow(row).height = 26;
}

function widths(ws: ExcelJS.Worksheet, list: number[]) {
  list.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
}

/** The app keeps paisa; the workbook shows taka. */
const tk = (paisa: number) => paisa / 100;

function toDate(iso: string | null | undefined): ExcelJS.CellValue {
  if (!iso) return "";
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? String(iso) : d;
}

/* ================================================================
   ১) অ্যাপের ডেটা থেকে পূর্ণ রিপোর্ট ওয়ার্কবুক (৮টি শিট)
   ================================================================ */
/** Sheets always built here, by the key used in the picker. */
const SHEETS: Record<string, string> = {
  summary: "সারসংক্ষেপ", daily: "দৈনিক হিসাব", monthly: "মাসিক হিসাব", orders: "অর্ডার খাতা",
  sales: "বিক্রয় খাতা", expenses: "খরচ খাতা", staff: "স্টাফ পারফরম্যান্স", salary: "বেতন ও হাজিরা",
};

export type ReportInput = {
  meta: { from: string; to: string; label: string };
  kpi: { label: string; value: number; red?: boolean }[];
  daily: { date: string; sale: number; purchase: number; expense: number; commission: number; salary: number; income: number; cost: number; profit: number }[];
  monthly: { month: string; sale: number; purchase: number; expense: number; commission: number; salary: number; income: number; cost: number; profit: number }[];
  orders: {
    orderDate: string; orderNo: string; customerName: string; customerPhone: string; customerAddress: string;
    productName: string; quantity: number; unitPrice: number; totalAmount: number; deliveryCharge: number;
    courier: string; courierFee: number; advancePaid: number; staffName: string | null; status: string;
    statusLabel: string; deliveredOn: string | null; note: string;
    shop: string; subStore: string | null; consignmentId: string | null; purchase: number; extraExpense: number; otherCost: number; cod: number; commission: number; net: number;
  }[];
  sales: { entryDate: string; orderNo: string | null; customerName: string | null; productName: string | null; quantity: number | null; staffName: string | null; amount: number; outcome: string; costs: number; commission: number; net: number; paymentMethod: string; source: string }[];
  expenses: { entryDate: string; typeLabel: string; category: string; description: string; staffName: string | null; paymentMethod: string; amount: number; source: string }[];
  staffPerf: { name: string; role: string; calls: number; confirmed: number; delivered: number; commission: number; revenue: number; pending: number; lost: number }[];
  /** More plain sheets, added at the end. `money` names the columns that hold taka, counted from 0. */
  extra?: { name: string; cols: [title: string, width: number][]; rows: (string | number | null)[][]; money?: number[] }[];
  /** Charts with their figures, each on its own sheet. */
  charts?: ChartSheet[];
  /** Keys of the sheets to keep. Without it every sheet is kept. */
  only?: string[];
  salary: { name: string; role: string; present: number; leave: number; absent: number; base: number; deliveries: number; commission: number; bonus: number; deduction: number; advance: number; net: number; payable: number; status: string }[] | null;
};

export async function buildReportWorkbook(input: ReportInput): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND;
  wb.created = new Date();
  const dropped = input.only ? Object.keys(SHEETS).filter((k) => !input.only!.includes(k)).map((k) => SHEETS[k]) : [];
  const charts = input.charts ?? [];

  /* ---------- শিট ১: সারসংক্ষেপ ---------- */
  const s1 = wb.addWorksheet("সারসংক্ষেপ", { views: [{ showGridLines: false }] });
  widths(s1, [30, 18, 4, 30, 18]);
  title(s1, `${BRAND} — হিসাব সারসংক্ষেপ`, `${input.meta.label}  |  ${input.meta.from} থেকে ${input.meta.to}`, 5);
  let r = 3;
  headers(s1, r, ["খাত", "পরিমাণ (৳)"], GREEN);
  r++;
  for (const k of input.kpi) {
    s1.getCell(r, 1).value = k.label;
    textCell(s1.getCell(r, 1), { bold: true, fill: r % 2 === 0 ? GREY_LIGHT : undefined });
    s1.getCell(r, 2).value = tk(k.value);
    money(s1.getCell(r, 2), k.red);
    textCell(s1.getCell(r, 2), { bold: true });
    money(s1.getCell(r, 2), k.red);
    r++;
  }
  r += 1;
  s1.getCell(r, 1).value = "ব্যবহার নির্দেশনা";
  textCell(s1.getCell(r, 1), { bold: true, fill: AMBER_LIGHT, color: AMBER });
  s1.getCell(r, 2).value = "নিচের শিটগুলোতে সব বিস্তারিত আছে";
  textCell(s1.getCell(r, 2), { fill: AMBER_LIGHT, color: AMBER });
  r += 2;
  const sheetGuide = [
    ["দৈনিক হিসাব", "প্রতিদিনের বিক্রয়, ক্রয়, খরচ ও লাভ"],
    ["মাসিক হিসাব", "মাস অনুযায়ী সারসংক্ষেপ"],
    ["অর্ডার খাতা", "সব অর্ডারের পূর্ণ ডিটেলস ও স্ট্যাটাস"],
    ["বিক্রয় খাতা", "বিক্রয় এন্ট্রি + ফলাফল + নেট টাকা"],
    ["খরচ খাতা", "ক্রয়, খরচ, বেতন ও কমিশন"],
    ["স্টাফ পারফরম্যান্স", "কল, কনফার্ম, ডেলিভারি ও কমিশন"],
    ...(input.salary ? [["বেতন ও হাজিরা", "উপস্থিতি ও প্রদেয় বেতন"]] : []),
    ...(input.extra ?? []).map((x) => [x.name, `${x.rows.length}টি এন্ট্রি`]),
    ...charts.map((c) => [c.name, "চার্ট"]),
  ].filter((g) => !dropped.includes(g[0]));
  for (const g of sheetGuide) {
    s1.getCell(r, 1).value = g[0];
    textCell(s1.getCell(r, 1), { bold: true, fill: GREY_LIGHT });
    s1.getCell(r, 2).value = g[1];
    textCell(s1.getCell(r, 2));
    r++;
  }

  /* ---------- শিট ২: দৈনিক হিসাব ---------- */
  const s2 = wb.addWorksheet("দৈনিক হিসাব", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s2, [13, 16, 15, 15, 14, 15, 14, 15, 15]);
  title(s2, "দৈনিক হিসাব", "প্রতিদিনের বিক্রয়, ক্রয়, খরচ, বেতন ও লাভ (৳)", 9);
  headers(s2, 3, ["তারিখ", "বিক্রয়", "ক্রয়", "খরচ", "কমিশন", "বেতন", "অন্য আয়", "মোট ব্যয়", "লাভ/লস"], GREEN);
  r = 4;
  for (const d of input.daily) {
    s2.getCell(r, 1).value = toDate(d.date);
    s2.getCell(r, 1).numFmt = "yyyy-mm-dd";
    textCell(s2.getCell(r, 1), { center: true });
    const vals = [d.sale, d.purchase, d.expense, d.commission, d.salary, d.income, d.cost, d.profit];
    vals.forEach((v, i) => {
      s2.getCell(r, i + 2).value = tk(v);
      money(s2.getCell(r, i + 2), i === 1 || i === 2 || i === 3 || i === 4 || i === 6);
    });
    r++;
  }
  s2.getCell(r, 1).value = "মোট";
  textCell(s2.getCell(r, 1), { bold: true, fill: GREEN_LIGHT, color: GREEN });
  for (let i = 2; i <= 9; i++) {
    const col = s2.getColumn(i).letter;
    s2.getCell(r, i).value = { formula: `SUM(${col}3:${col}${r - 1})` };
    money(s2.getCell(r, i), i >= 3 && i <= 8);
    textCell(s2.getCell(r, i), { bold: true });
    money(s2.getCell(r, i), i >= 3 && i <= 8);
  }

  /* ---------- শিট ৩: মাসিক হিসাব ---------- */
  const s3 = wb.addWorksheet("মাসিক হিসাব", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s3, [14, 16, 15, 15, 14, 15, 14, 15, 15]);
  title(s3, "মাসিক হিসাব", "মাস অনুযায়ী বিক্রয়, ব্যয় ও লাভ (৳)", 9);
  headers(s3, 3, ["মাস", "বিক্রয়", "ক্রয়", "খরচ", "কমিশন", "বেতন", "অন্য আয়", "মোট ব্যয়", "লাভ/লস"], GREEN);
  r = 4;
  for (const d of input.monthly) {
    s3.getCell(r, 1).value = d.month;
    textCell(s3.getCell(r, 1), { bold: true, center: true });
    const vals = [d.sale, d.purchase, d.expense, d.commission, d.salary, d.income, d.cost, d.profit];
    vals.forEach((v, i) => {
      s3.getCell(r, i + 2).value = tk(v);
      money(s3.getCell(r, i + 2), i === 1 || i === 2 || i === 3 || i === 4 || i === 6);
    });
    r++;
  }

  /* ---------- শিট ৪: অর্ডার খাতা ---------- */
  const s4 = wb.addWorksheet("অর্ডার খাতা", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s4, [12, 15, 18, 14, 20, 20, 8, 11, 12, 11, 14, 11, 11, 16, 11, 13, 24, 16, 16, 18, 12, 12, 12, 12, 12, 12]);
  title(s4, "অর্ডার খাতা", `মোট ${input.orders.length}টি অর্ডার — পূর্ণ ডিটেলস`, 26);
  headers(s4, 3, ["তারিখ", "অর্ডার নং", "কাস্টমার", "ফোন", "ঠিকানা", "পণ্য", "পরিমাণ", "দর", "মোট টাকা", "ডেলিভারি", "কুরিয়ার", "কুরিয়ার ফি", "অগ্রিম", "স্টাফ", "স্ট্যাটাস", "ডেলিভারির তারিখ", "নোট", "দোকান", "সাব-দোকান", "Consignment ID", "ক্রয়মূল্য", "অতিরিক্ত খরচ", "Other Cost", "COD", "কমিশন", "নেট লাভ"], GREEN);
  r = 4;
  for (const o of input.orders) {
    s4.getCell(r, 1).value = toDate(o.orderDate);
    s4.getCell(r, 1).numFmt = "yyyy-mm-dd";
    textCell(s4.getCell(r, 1), { center: true });
    s4.getCell(r, 2).value = o.orderNo;
    textCell(s4.getCell(r, 2));
    s4.getCell(r, 3).value = o.customerName;
    textCell(s4.getCell(r, 3));
    s4.getCell(r, 4).value = o.customerPhone;
    textCell(s4.getCell(r, 4));
    s4.getCell(r, 5).value = o.customerAddress;
    textCell(s4.getCell(r, 5));
    s4.getCell(r, 6).value = o.productName;
    textCell(s4.getCell(r, 6));
    s4.getCell(r, 7).value = o.quantity;
    textCell(s4.getCell(r, 7), { center: true });
    s4.getCell(r, 8).value = tk(o.unitPrice);
    money(s4.getCell(r, 8));
    s4.getCell(r, 9).value = tk(o.totalAmount);
    money(s4.getCell(r, 9));
    s4.getCell(r, 10).value = tk(o.deliveryCharge);
    money(s4.getCell(r, 10));
    s4.getCell(r, 11).value = o.courier;
    textCell(s4.getCell(r, 11));
    s4.getCell(r, 12).value = tk(o.courierFee);
    money(s4.getCell(r, 12), true);
    s4.getCell(r, 13).value = tk(o.advancePaid);
    money(s4.getCell(r, 13));
    s4.getCell(r, 14).value = o.staffName ?? "—";
    textCell(s4.getCell(r, 14));
    const good = o.status === "delivered";
    const bad = o.status === "cancelled" || o.status === "returned";
    s4.getCell(r, 15).value = o.statusLabel;
    textCell(s4.getCell(r, 15), { bold: true, center: true, fill: good ? GREEN_LIGHT : bad ? RED_LIGHT : AMBER_LIGHT, color: good ? GREEN : bad ? RED : AMBER });
    s4.getCell(r, 16).value = toDate(o.deliveredOn);
    s4.getCell(r, 16).numFmt = "yyyy-mm-dd";
    textCell(s4.getCell(r, 16), { center: true });
    s4.getCell(r, 17).value = o.note || "";
    textCell(s4.getCell(r, 17));
    [o.shop, o.subStore, o.consignmentId].forEach((v, i) => { s4.getCell(r, 18 + i).value = v || "—"; textCell(s4.getCell(r, 18 + i)); });
    [o.purchase, o.extraExpense, o.otherCost, o.cod, o.commission, o.net].forEach((v, i) => { s4.getCell(r, 21 + i).value = tk(v); money(s4.getCell(r, 21 + i), i < 3 || i === 4 || v < 0); });
    r++;
  }
  s4.getCell(r, 8).value = "মোট";
  textCell(s4.getCell(r, 8), { bold: true, fill: GREEN_LIGHT, color: GREEN });
  [7, 9, 10, 12, 13, 21, 22, 23, 24, 25, 26].forEach((i) => {
    const col = s4.getColumn(i).letter;
    s4.getCell(r, i).value = { formula: `SUM(${col}3:${col}${r - 1})` };
    money(s4.getCell(r, i));
    textCell(s4.getCell(r, i), { bold: true });
    money(s4.getCell(r, i));
  });

  /* ---------- শিট ৫: বিক্রয় খাতা ---------- */
  const s5 = wb.addWorksheet("বিক্রয় খাতা", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s5, [12, 16, 18, 20, 9, 16, 13, 14, 13, 12, 13, 15, 10]);
  title(s5, "বিক্রয় খাতা — বিক্রয় ও ফলাফল একসাথে", `${input.sales.length}টি বিক্রয় এন্ট্রি • নেট = বিক্রয় − ক্রয় ও খরচ − কমিশন • পেন্ডিং, রিটার্ন ও বাতিল বাদ`, 13);
  headers(s5, 3, ["তারিখ", "অর্ডার নং", "কাস্টমার", "পণ্য", "পরিমাণ", "স্টাফ", "বিক্রয় (৳)", "ফলাফল", "ক্রয় ও খরচ", "কমিশন", "নেট টাকা", "পেমেন্ট", "ধরন"], GREEN);
  r = 4;
  for (const x of input.sales) {
    s5.getCell(r, 1).value = toDate(x.entryDate);
    s5.getCell(r, 1).numFmt = "yyyy-mm-dd";
    textCell(s5.getCell(r, 1), { center: true });
    s5.getCell(r, 2).value = x.orderNo ?? "—";
    textCell(s5.getCell(r, 2));
    s5.getCell(r, 3).value = x.customerName ?? "—";
    textCell(s5.getCell(r, 3));
    s5.getCell(r, 4).value = x.productName ?? "—";
    textCell(s5.getCell(r, 4));
    s5.getCell(r, 5).value = x.quantity ?? "";
    textCell(s5.getCell(r, 5), { center: true });
    s5.getCell(r, 6).value = x.staffName ?? "—";
    textCell(s5.getCell(r, 6));
    s5.getCell(r, 7).value = tk(x.amount);
    money(s5.getCell(r, 7));
        s5.getCell(r, 8).value = x.outcome;
    textCell(s5.getCell(r, 8), { bold: true, center: true, fill: GREEN_LIGHT, color: GREEN });
    s5.getCell(r, 9).value = tk(x.costs);
    money(s5.getCell(r, 9), true);
    s5.getCell(r, 10).value = tk(x.commission);
    money(s5.getCell(r, 10), true);
    s5.getCell(r, 11).value = tk(x.net);
    money(s5.getCell(r, 11), x.net < 0);
    textCell(s5.getCell(r, 11), { bold: true });
    money(s5.getCell(r, 11), x.net < 0);
    s5.getCell(r, 12).value = x.paymentMethod;
    textCell(s5.getCell(r, 12));
    s5.getCell(r, 13).value = x.source === "auto" ? "অটো" : "ম্যানুয়াল";
    textCell(s5.getCell(r, 13), { center: true });
    r++;
  }
  s5.getCell(r, 6).value = "মোট";
  textCell(s5.getCell(r, 6), { bold: true, fill: GREEN_LIGHT, color: GREEN });
  [7, 9, 10, 11].forEach((i) => {
    const col = s5.getColumn(i).letter;
    s5.getCell(r, i).value = { formula: `SUM(${col}3:${col}${r - 1})` };
    textCell(s5.getCell(r, i), { bold: true });
    money(s5.getCell(r, i), i !== 7 && i !== 11);
  });

  /* ---------- শিট ৬: খরচ খাতা ---------- */
  const s6 = wb.addWorksheet("খরচ খাতা", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s6, [12, 16, 26, 34, 16, 14, 14, 10]);
  title(s6, "খরচ খাতা", `${input.expenses.length}টি ব্যয় এন্ট্রি — ক্রয়, খরচ, বেতন ও কমিশন`, 8);
  headers(s6, 3, ["তারিখ", "ধরন", "খাত", "বিবরণ", "স্টাফ", "পেমেন্ট মাধ্যম", "পরিমাণ (৳)", "ধরন"], GREEN);
  r = 4;
  for (const x of input.expenses) {
    s6.getCell(r, 1).value = toDate(x.entryDate);
    s6.getCell(r, 1).numFmt = "yyyy-mm-dd";
    textCell(s6.getCell(r, 1), { center: true });
    s6.getCell(r, 2).value = x.typeLabel;
    textCell(s6.getCell(r, 2), { bold: true, fill: RED_LIGHT, color: RED });
    s6.getCell(r, 3).value = x.category;
    textCell(s6.getCell(r, 3));
    s6.getCell(r, 4).value = x.description || "—";
    textCell(s6.getCell(r, 4));
    s6.getCell(r, 5).value = x.staffName ?? "—";
    textCell(s6.getCell(r, 5));
    s6.getCell(r, 6).value = x.paymentMethod;
    textCell(s6.getCell(r, 6));
    s6.getCell(r, 7).value = tk(x.amount);
    money(s6.getCell(r, 7), true);
    s6.getCell(r, 8).value = x.source === "auto" ? "অটো" : "ম্যানুয়াল";
    textCell(s6.getCell(r, 8), { center: true });
    r++;
  }
  s6.getCell(r, 6).value = "মোট ব্যয়";
  textCell(s6.getCell(r, 6), { bold: true, fill: RED_LIGHT, color: RED });
  const ec = s6.getColumn(7).letter;
  s6.getCell(r, 7).value = { formula: `SUM(${ec}3:${ec}${r - 1})` };
  textCell(s6.getCell(r, 7), { bold: true });
  money(s6.getCell(r, 7), true);

  /* ---------- শিট ৭: স্টাফ পারফরম্যান্স ---------- */
  const s7 = wb.addWorksheet("স্টাফ পারফরম্যান্স", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s7, [20, 20, 12, 12, 14, 14, 15, 12, 12, 14]);
  title(s7, "স্টাফ পারফরম্যান্স", "কল রিসিভ, কনফার্ম ও ডেলিভারি — কমিশনের ভিত্তি", 10);
  headers(s7, 3, ["স্টাফ", "পদ", "কল রিসিভ", "কনফার্ম", "ডেলিভারি", "কমিশন (৳)", "বিক্রয় (৳)", "পেন্ডিং", "বাতিল/রিটার্ন", "ডেলিভারি রেট"], GREEN);
  r = 4;
  for (const x of input.staffPerf) {
    s7.getCell(r, 1).value = x.name;
    textCell(s7.getCell(r, 1), { bold: true });
    s7.getCell(r, 2).value = x.role;
    textCell(s7.getCell(r, 2));
    s7.getCell(r, 3).value = x.calls;
    textCell(s7.getCell(r, 3), { center: true });
    s7.getCell(r, 4).value = x.confirmed;
    textCell(s7.getCell(r, 4), { center: true });
    s7.getCell(r, 5).value = x.delivered;
    textCell(s7.getCell(r, 5), { bold: true, center: true, fill: GREEN_LIGHT, color: GREEN });
    s7.getCell(r, 6).value = tk(x.commission);
    money(s7.getCell(r, 6), true);
    s7.getCell(r, 7).value = tk(x.revenue);
    money(s7.getCell(r, 7));
    s7.getCell(r, 8).value = x.pending;
    textCell(s7.getCell(r, 8), { center: true });
    s7.getCell(r, 9).value = x.lost;
    textCell(s7.getCell(r, 9), { center: true, fill: RED_LIGHT, color: RED });
    const rate = x.calls > 0 ? Math.round((x.delivered / x.calls) * 100) : 0;
    s7.getCell(r, 10).value = `${rate}%`;
    textCell(s7.getCell(r, 10), { center: true });
    r++;
  }
  s7.getCell(r, 1).value = "মোট";
  textCell(s7.getCell(r, 1), { bold: true, fill: GREEN_LIGHT, color: GREEN });
  [3, 4, 5, 6, 7, 8, 9].forEach((i) => {
    const col = s7.getColumn(i).letter;
    s7.getCell(r, i).value = { formula: `SUM(${col}3:${col}${r - 1})` };
    textCell(s7.getCell(r, i), { bold: true, center: i <= 5 });
    if (i === 6 || i === 7) money(s7.getCell(r, i), i === 6);
  });

  // Pay is shown to the owner only.
  if (input.salary) {
    /* ---------- শিট ৮: বেতন ও হাজিরা ---------- */
    const s8 = wb.addWorksheet("বেতন ও হাজিরা", { views: [{ state: "frozen", ySplit: 3 }] });
    widths(s8, [20, 20, 10, 9, 11, 13, 11, 11, 10, 10, 10, 14, 13, 11]);
    title(s8, "বেতন ও হাজিরা হিসাব", "উপস্থিতি অনুযায়ী প্রদেয় বেতন ও কমিশন", 14);
    headers(s8, 3, ["স্টাফ", "পদ", "উপস্থিত", "ছুটি", "অনুপস্থিত", "মূল বেতন", "ডেলিভারি", "কমিশন", "বোনাস", "কর্তন", "অগ্রিম", "নিট বেতন", "মোট প্রদেয়", "স্ট্যাটাস"], GREEN);
    r = 4;
    for (const x of input.salary) {
      s8.getCell(r, 1).value = x.name;
      textCell(s8.getCell(r, 1), { bold: true });
      s8.getCell(r, 2).value = x.role;
      textCell(s8.getCell(r, 2));
      s8.getCell(r, 3).value = x.present;
      textCell(s8.getCell(r, 3), { center: true, fill: GREEN_LIGHT, color: GREEN });
      s8.getCell(r, 4).value = x.leave;
      textCell(s8.getCell(r, 4), { center: true, fill: AMBER_LIGHT, color: AMBER });
      s8.getCell(r, 5).value = x.absent;
      textCell(s8.getCell(r, 5), { center: true, fill: RED_LIGHT, color: RED });
      s8.getCell(r, 6).value = tk(x.base);
      money(s8.getCell(r, 6));
      s8.getCell(r, 7).value = x.deliveries;
      textCell(s8.getCell(r, 7), { center: true });
      s8.getCell(r, 8).value = tk(x.commission);
      money(s8.getCell(r, 8), true);
      s8.getCell(r, 9).value = tk(x.bonus);
      money(s8.getCell(r, 9));
      s8.getCell(r, 10).value = tk(x.deduction);
      money(s8.getCell(r, 10), true);
      s8.getCell(r, 11).value = tk(x.advance);
      money(s8.getCell(r, 11), true);
      s8.getCell(r, 12).value = tk(x.net);
      money(s8.getCell(r, 12), true);
      textCell(s8.getCell(r, 12), { bold: true });
      money(s8.getCell(r, 12), true);
      s8.getCell(r, 13).value = tk(x.payable);
      money(s8.getCell(r, 13), true);
      textCell(s8.getCell(r, 13), { bold: true });
      money(s8.getCell(r, 13), true);
      s8.getCell(r, 14).value = x.status === "paid" ? "পরিশোধিত" : "বাকি";
      textCell(s8.getCell(r, 14), { center: true, bold: true, fill: x.status === "paid" ? GREEN_LIGHT : RED_LIGHT, color: x.status === "paid" ? GREEN : RED });
      r++;
    }
    s8.getCell(r, 1).value = "মোট";
    textCell(s8.getCell(r, 1), { bold: true, fill: GREEN_LIGHT, color: GREEN });
    [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].forEach((i) => {
      const col = s8.getColumn(i).letter;
      s8.getCell(r, i).value = { formula: `SUM(${col}3:${col}${r - 1})` };
      textCell(s8.getCell(r, i), { bold: true, center: i <= 5 && i >= 3 });
      if (i >= 6) money(s8.getCell(r, i), i >= 8);
    });
  }

  const chartSheets = charts.map((c) => ({
    name: c.name,
    cols: [["নাম", 24], ...c.series.map((s) => [`${s.name} (৳)`, 16])] as [string, number][],
    rows: c.labels.map((l, n) => [l, ...c.series.map((s) => s.values[n])]),
    money: c.series.map((_, i) => i + 1),
  }));
  for (const x of [...(input.extra ?? []), ...chartSheets]) {
    const ws = wb.addWorksheet(x.name, { views: [{ state: "frozen", ySplit: 3 }] });
    widths(ws, x.cols.map((c) => c[1]));
    title(ws, x.name, `${input.meta.from} থেকে ${input.meta.to}`, x.cols.length);
    headers(ws, 3, x.cols.map((c) => c[0]), GREEN);
    x.rows.forEach((row, n) => row.forEach((v, i) => {
      const c = ws.getCell(n + 4, i + 1);
      c.value = v;
      if (x.money?.includes(i)) money(c, Number(v) < 0);
      else textCell(c);
    }));
  }

  for (const name of dropped) if (wb.getWorksheet(name)) wb.removeWorksheet(wb.getWorksheet(name)!.id);
  const file = new Uint8Array(await wb.xlsx.writeBuffer());
  return charts.length ? addCharts(file, charts) : file;
}

/* ================================================================
   ২) খালি খাতা টেমপ্লেট — ড্রপডাউন ও অটো হিসাবের ফর্মুলা সহ
   ================================================================ */
const TYPES = ["বিক্রয়", "অন্য আয়", "ক্রয়", "খরচ", "বেতন", "কমিশন"];
const STATUSES = Object.values(STATUS_LABEL);

export type StaffSeed = { name: string; role: string; phone: string; salary: number; commission: number };

function inlineList(items: string[]): string {
  return `"${items.join(",")}"`;
}

export async function buildTemplateWorkbook(staff: StaffSeed[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `${BRAND} — দৈনিক হিসাব খাতা`;
  wb.created = new Date();
  const staffNames = staff.map((s) => s.name);

  /* ---------- শিট ১: নির্দেশনা ---------- */
  const g = wb.addWorksheet("নির্দেশনা", { views: [{ showGridLines: false }] });
  widths(g, [4, 26, 62]);
  g.mergeCells(1, 1, 1, 3);
  const gt = g.getCell(1, 1);
  gt.value = `${BRAND} — দৈনিক হিসাব খাতা (এক্সেল)`;
  gt.font = { bold: true, size: 16, color: { argb: "FFFFFFFF" } };
  gt.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } };
  gt.alignment = { vertical: "middle", horizontal: "left" };
  g.getRow(1).height = 30;

  let gr = 3;
  const block = (t: string, lines: string[]) => {
    g.mergeCells(gr, 2, gr, 3);
    g.getCell(gr, 2).value = t;
    textCell(g.getCell(gr, 2), { bold: true, fill: GREEN_LIGHT, color: GREEN });
    textCell(g.getCell(gr, 3), { fill: GREEN_LIGHT });
    gr++;
    for (const l of lines) {
      g.mergeCells(gr, 2, gr, 3);
      g.getCell(gr, 2).value = l;
      textCell(g.getCell(gr, 2));
      g.getCell(gr, 2).alignment = { wrapText: true, vertical: "top" };
      gr++;
    }
    gr++;
  };

  block("এই ফাইলে ৫টি শিট আছে", [
    "• সারসংক্ষেপ — সব হিসাব নিজে থেকেই হয়ে যায় (ফর্মুলা বসানো)",
    "• দৈনিক হিসাব — প্রতিদিনের আয়-ব্যয় এখানে লিখুন (মূল খাতা)",
    "• অর্ডার খাতা — কাস্টমারের অর্ডারের ডিটেলস",
    "• স্টাফ তালিকা — স্টাফের নাম, বেতন ও কমিশন হার",
    "• বেতন ও হাজিরা — উপস্থিতি ও প্রদেয় বেতন",
  ]);

  block("কীভাবে ব্যবহার করবেন", [
    "১. প্রতিদিন 'দৈনিক হিসাব' শিটে এন্ট্রি দিন — তারিখ, বিবরণ, খাত, ধরন ও টাকা।",
    "২. 'ধরন' ও 'পেমেন্ট মাধ্যম' ঘরে ড্রপডাউন আছে — তালিকা থেকে সিলেক্ট করুন।",
    "৩. আয় হলে 'আয় (৳)' ঘরে, খরচ হলে 'ব্যয় (৳)' ঘরে লিখুন — একই সারিতে দুটোই না।",
    "৪. 'সারসংক্ষেপ' শিটে মোট বিক্রয়, খরচ ও লাভ নিজে থেকেই দেখাবে।",
    "৫. উপরে 'থেকে' ও 'পর্যন্ত' তারিখ দিলে শুধু ওই সময়ের হিসাব দেখাবে (খালি রাখলে সব)।",
  ]);

  block("গুরুত্বপূর্ণ টিপস", [
    "• তারিখ লেখার নিয়ম: ২১/১২/২০২৬ অথবা ২১-১২-২০২৬ — এক্সেল নিজেই তারিখ বুঝবে।",
    "• স্টাফের নাম বদলাতে/যোগ করতে 'স্টাফ তালিকা' শিটে লিখুন।",
    "• যদি কোনো ঘরে ড্রপডাউন না দেখায়, হাতে লিখে দিন — হিসাব তবুও ঠিক থাকবে।",
    "• এক্সেলে ফর্মুলা মুছে ফেলবেন না (মোট সারি ও সারসংক্ষেপ)।",
    "• ফাইলের কপি রাখুন: মাস শেষে 'Save As' করে মাসের নাম দিয়ে সেভ করুন।",
  ]);

  block("উদাহরণ — 'দৈনিক হিসাব' শিটে যেভাবে লিখবেন", [
    "তারিখ: ২১/১২/২০২৬  |  বিবরণ: কাশ্মীরি শাড়ি — আফসানা  |  খাত: অনলাইন অর্ডার বিক্রয়",
    "ধরন: বিক্রয়  |  আয় (৳): 4,000  |  পেমেন্ট: bKash  |  স্টাফ: রাকিব হাসান",
    "তারিখ: ২১/১২/২০২৬  |  বিবরণ: অফিস ভাড়া ডিসেম্বর  |  খাত: অফিস ভাড়া",
    "ধরন: খরচ  |  ব্যয় (৳): 12,000  |  পেমেন্ট: Bank Transfer",
    "তারিখ: ২১/১২/২০২৬  |  বিবরণ: স্টাফ কমিশন — রাকিব  |  খাত: কুরিয়ার চার্জ",
    "ধরন: কমিশন  |  ব্যয় (৳): 25  |  স্টাফ: রাকিব হাসান",
  ]);

  /* ---------- শিট ২: সারসংক্ষেপ (ফর্মুলা) ---------- */
  const s2 = wb.addWorksheet("সারসংক্ষেপ", { views: [{ showGridLines: false }] });
  widths(s2, [26, 20, 20, 6, 22, 20]);
  title(s2, "সারসংক্ষেপ — সব হিসাব অটোমেটিক", "নিচের তারিখ দুটি খালি রাখলে সব সময়ের হিসাব দেখাবে", 6);

  s2.getCell(3, 1).value = "থেকে তারিখ";
  textCell(s2.getCell(3, 1), { bold: true, fill: AMBER_LIGHT, color: AMBER });
  s2.getCell(3, 2).value = null;
  s2.getCell(3, 2).numFmt = "yyyy-mm-dd";
  textCell(s2.getCell(3, 2), { bold: true, fill: AMBER_LIGHT, center: true });
  s2.getCell(4, 1).value = "পর্যন্ত তারিখ";
  textCell(s2.getCell(4, 1), { bold: true, fill: AMBER_LIGHT, color: AMBER });
  s2.getCell(4, 2).value = null;
  s2.getCell(4, 2).numFmt = "yyyy-mm-dd";
  textCell(s2.getCell(4, 2), { bold: true, fill: AMBER_LIGHT, center: true });
  s2.getCell(3, 5).value = "ফাঁকা রাখলে সব তারিখের হিসাব দেখাবে";
  textCell(s2.getCell(3, 5), { color: AMBER });
  s2.getCell(4, 5).value = "উদাহরণ: ২১/১২/২০২৬";
  textCell(s2.getCell(4, 5), { color: AMBER });

  const rangeCond = `'দৈনিক হিসাব'!$A$4:$A$503,">="&IF($B$3="",0,$B$3),'দৈনিক হিসাব'!$A$4:$A$503,"<="&IF($B$4="",999999,$B$4)`;
  const sumIf = (type: string, col: string) => `SUMIFS('দৈনিক হিসাব'!$${col}$4:$${col}$503,'দৈনিক হিসাব'!$D$4:$D$503,"${type}",${rangeCond})`;

  headers(s2, 6, ["খাত", "আয় (৳)", "ব্যয় (৳)"], GREEN);
  const rows: { label: string; type: string; income?: boolean }[] = [
    { label: "মোট বিক্রয়", type: "বিক্রয়", income: true },
    { label: "অন্য আয়", type: "অন্য আয়", income: true },
    { label: "মোট ক্রয়", type: "ক্রয়" },
    { label: "অতিরিক্ত খরচ", type: "খরচ" },
    { label: "স্টাফ বেতন", type: "বেতন" },
    { label: "স্টাফ কমিশন", type: "কমিশন" },
  ];
  let rr = 7;
  for (const row of rows) {
    s2.getCell(rr, 1).value = row.label;
    textCell(s2.getCell(rr, 1), { bold: true });
    s2.getCell(rr, 2).value = row.income ? { formula: sumIf(row.type, "E") } : 0;
    money(s2.getCell(rr, 2));
    s2.getCell(rr, 3).value = !row.income ? { formula: sumIf(row.type, "F") } : 0;
    money(s2.getCell(rr, 3), true);
    rr++;
  }
  // rr = 13 (মোট আয়), 14 (মোট ব্যয়), 15 (লাভ)
  const TOT_IN = `SUM(B7:B8)`;
  const TOT_OUT = `SUM(C9:C12)`;
  const totalRows = [
    { label: "মোট আয়", formula: TOT_IN, red: false, strong: true },
    { label: "মোট ব্যয়", formula: TOT_OUT, red: true, strong: true },
    { label: "নিট লাভ / লস", formula: `${TOT_IN}-${TOT_OUT}`, red: false, strong: true },
  ];
  for (const t of totalRows) {
    s2.getCell(rr, 1).value = t.label;
    textCell(s2.getCell(rr, 1), { bold: true, fill: GREEN_LIGHT, color: GREEN });
    s2.mergeCells(rr, 2, rr, 3);
    s2.getCell(rr, 2).value = { formula: t.formula };
    textCell(s2.getCell(rr, 2), { bold: true, fill: GREEN_LIGHT });
    money(s2.getCell(rr, 2), t.red);
    textCell(s2.getCell(rr, 2), { bold: true, fill: GREEN_LIGHT });
    money(s2.getCell(rr, 2), t.red);
    rr++;
  }
  s2.getCell(rr, 1).value = "মার্জিন (লাভ %)";
  textCell(s2.getCell(rr, 1), { bold: true });
  s2.getCell(rr, 2).value = { formula: `IF(B13=0,0,(B15/B13)*100)` };
  s2.getCell(rr, 2).numFmt = '0.0"%"';
  textCell(s2.getCell(rr, 2), { bold: true, center: true });
  rr += 2;
  s2.getCell(rr, 1).value = "মোট এন্ট্রি সংখ্যা";
  textCell(s2.getCell(rr, 1), { bold: true });
  s2.getCell(rr, 2).value = {
    formula: `COUNTIFS('দৈনিক হিসাব'!$D$4:$D$503,"<>",${rangeCond})`,
  };
  textCell(s2.getCell(rr, 2), { bold: true, center: true });
  rr++;
  s2.getCell(rr, 1).value = "গড় দৈনিক বিক্রয়";
  textCell(s2.getCell(rr, 1), { bold: true });
  s2.getCell(rr, 2).value = { formula: `IFERROR(B7/MAX(1,COUNTIFS('দৈনিক হিসাব'!$E$4:$E$503,">0",${rangeCond})),0)` };
  money(s2.getCell(rr, 2));
  textCell(s2.getCell(rr, 2), { bold: true });
  money(s2.getCell(rr, 2));

  /* ---------- শিট ৩: দৈনিক হিসাব (মূল এন্ট্রি) ---------- */
  const s3 = wb.addWorksheet("দৈনিক হিসাব", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s3, [13, 34, 24, 14, 14, 14, 16, 18, 22]);
  title(s3, "দৈনিক হিসাব খাতা", "প্রতিদিনের আয়-ব্যয় এখানে লিখুন • 'ধরন' ঘরে ড্রপডাউন আছে • মোট উপরে অটো হিসাব হয়", 9);
  headers(s3, 3, ["তারিখ", "বিবরণ", "খাত", "ধরন", "আয় (৳)", "ব্যয় (৳)", "পেমেন্ট মাধ্যম", "স্টাফ", "মন্তব্য"], GREEN);
  const FIRST = 4;
  const LAST = 503;
  const typeDv = { type: "list" as const, allowBlank: true, formulae: [inlineList(TYPES)], showErrorMessage: true, errorTitle: "ভুল ধরন", error: "তালিকা থেকে সিলেক্ট করুন", promptTitle: "ধরন", prompt: "বিক্রয় / অন্য আয় / ক্রয় / খরচ / বেতন / কমিশন" };
  const payDv = { type: "list" as const, allowBlank: true, formulae: [inlineList(PAYMENTS)], showErrorMessage: false };
  const staffDv = { type: "list" as const, allowBlank: true, formulae: [`'স্টাফ তালিকা'!$A$4:$A$43`], showErrorMessage: false };

  for (let i = FIRST; i <= LAST; i++) {
    s3.getCell(i, 4).dataValidation = typeDv;
    s3.getCell(i, 7).dataValidation = payDv;
    s3.getCell(i, 8).dataValidation = staffDv;
    s3.getCell(i, 1).numFmt = "yyyy-mm-dd";
    s3.getCell(i, 5).numFmt = "#,##0";
    s3.getCell(i, 6).numFmt = "#,##0";
    s3.getCell(i, 5).font = { color: { argb: "FF0F5132" } };
    s3.getCell(i, 6).font = { color: { argb: RED } };
    for (let c = 1; c <= 9; c++) s3.getCell(i, c).border = BORDER;
  }
  // মোট সারি (উপরে, ফ্রিজ করা)
  s3.getCell(2, 1).value = "মোট →";
  textCell(s3.getCell(2, 1), { bold: true, fill: GREEN_LIGHT, color: GREEN });
  s3.getCell(2, 5).value = { formula: `SUM(E${FIRST}:E${LAST})` };
  money(s3.getCell(2, 5));
  textCell(s3.getCell(2, 5), { bold: true, fill: GREEN_LIGHT });
  money(s3.getCell(2, 5));
  s3.getCell(2, 6).value = { formula: `SUM(F${FIRST}:F${LAST})` };
  money(s3.getCell(2, 6), true);
  textCell(s3.getCell(2, 6), { bold: true, fill: GREEN_LIGHT });
  money(s3.getCell(2, 6), true);
  s3.getCell(2, 9).value = { formula: `CONCATENATE("লাভ/লস: ",TEXT(E2-F2,"#,##0"))` };
  textCell(s3.getCell(2, 9), { bold: true, fill: GREEN_LIGHT, color: GREEN });

  // ৪টি উদাহরণ সারি — ব্যবহার শেখার জন্য
  const samples: (string | number | Date | null)[][] = [
    [new Date(), "উদাহরণ: কাশ্মীরি শাড়ি — আফসানা", "অনলাইন অর্ডার বিক্রয়", "বিক্রয়", 4000, null, "bKash", staffNames[0] ?? "", "এই সারিগুলো মুছে দিয়ে নিজের এন্ট্রি দিন"],
    [new Date(), "উদাহরণ: অফিস ভাড়া (চলতি মাস)", "অফিস ভাড়া", "খরচ", null, 12000, "Bank Transfer", "", ""],
    [new Date(), "উদাহরণ: ডেলিভারি কমিশন", "কুরিয়ার চার্জ", "কমিশন", null, 25, "Cash", staffNames[0] ?? "", ""],
    [new Date(), "উদাহরণ: বাড়তি ডেলিভারি চার্জ", "অন্য আয়", "অন্য আয়", 120, null, "Cash", "", ""],
  ];
  samples.forEach((row, idx) => {
    const i = FIRST + idx;
    row.forEach((v, c) => {
      s3.getCell(i, c + 1).value = v as ExcelJS.CellValue;
    });
    s3.getCell(i, 2).font = { italic: true, color: { argb: "FF64748B" } };
  });

  /* ---------- শিট ৪: অর্ডার খাতা ---------- */
  const s4 = wb.addWorksheet("অর্ডার খাতা", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s4, [13, 16, 20, 15, 22, 20, 9, 11, 13, 11, 16, 11, 11, 18, 12, 14, 24]);
  title(s4, "অর্ডার খাতা", "খাতায় লেখা অর্ডারের সব ডিটেলস • 'মোট টাকা' নিজে থেকেই হয় (পরিমাণ × দর)", 17);
  headers(s4, 3, ["তারিখ", "অর্ডার নং", "কাস্টমার", "ফোন", "ঠিকানা", "পণ্য", "পরিমাণ", "দর", "মোট টাকা", "ডেলিভারি চার্জ", "কুরিয়ার", "কুরিয়ার ফি", "অগ্রিম", "স্টাফ", "স্ট্যাটাস", "ডেলিভারির তারিখ", "নোট"], GREEN);
  const O_FIRST = 4;
  const O_LAST = 303;
  const statDv = { type: "list" as const, allowBlank: true, formulae: [inlineList(STATUSES)], showErrorMessage: true, errorTitle: "ভুল স্ট্যাটাস", error: "তালিকা থেকে সিলেক্ট করুন" };
  const courierDv = { type: "list" as const, allowBlank: true, formulae: [inlineList(COURIERS)], showErrorMessage: false };
  for (let i = O_FIRST; i <= O_LAST; i++) {
    s4.getCell(i, 1).numFmt = "yyyy-mm-dd";
    s4.getCell(i, 16).numFmt = "yyyy-mm-dd";
    [8, 9, 10, 12, 13].forEach((c) => (s4.getCell(i, c).numFmt = "#,##0"));
    s4.getCell(i, 9).value = { formula: `IF(OR(G${i}="",H${i}=""),"",G${i}*H${i})` };
    s4.getCell(i, 9).font = { bold: true, color: { argb: "FF0F5132" } };
    s4.getCell(i, 11).dataValidation = courierDv;
    s4.getCell(i, 14).dataValidation = staffDv;
    s4.getCell(i, 15).dataValidation = statDv;
    for (let c = 1; c <= 17; c++) s4.getCell(i, c).border = BORDER;
  }
  s4.getCell(2, 6).value = "মোট →";
  textCell(s4.getCell(2, 6), { bold: true, fill: GREEN_LIGHT, color: GREEN });
  [7, 9, 10, 12, 13].forEach((c) => {
    const col = s4.getColumn(c).letter;
    s4.getCell(2, c).value = { formula: `SUM(${col}${O_FIRST}:${col}${O_LAST})` };
    money(s4.getCell(2, c));
    textCell(s4.getCell(2, c), { bold: true, fill: GREEN_LIGHT });
    money(s4.getCell(2, c));
  });

  /* ---------- শিট ৫: স্টাফ তালিকা ---------- */
  const s5 = wb.addWorksheet("স্টাফ তালিকা", { views: [{ state: "frozen", ySplit: 3 }] });
  widths(s5, [22, 22, 16, 14, 16, 14]);
  title(s5, "স্টাফ তালিকা", "এখানে নাম বদলালে/যোগ করলে অন্য শিটের ড্রপডাউনেও সেটি আসবে", 6);
  headers(s5, 3, ["স্টাফের নাম", "পদ", "ফোন", "মাসিক বেতন", "কমিশন/ডেলিভারি", "যোগদানের তারিখ"], GREEN);
  const S_FIRST = 4;
  const S_LAST = 43;
  const staffRows = staff.length
    ? staff.map((s) => [s.name, s.role, s.phone, s.salary, s.commission, ""])
    : [["", "", "", "", "", ""]];
  staffRows.forEach((row, idx) => {
    const i = S_FIRST + idx;
    row.forEach((v, c) => {
      s5.getCell(i, c + 1).value = (v as string | number) || null;
    });
    s5.getCell(i, 4).numFmt = "#,##0";
    s5.getCell(i, 5).numFmt = "#,##0";
    for (let c = 1; c <= 6; c++) s5.getCell(i, c).border = BORDER;
  });
  for (let i = S_FIRST + staffRows.length; i <= S_LAST; i++) {
    for (let c = 1; c <= 6; c++) s5.getCell(i, c).border = BORDER;
    s5.getCell(i, 4).numFmt = "#,##0";
    s5.getCell(i, 5).numFmt = "#,##0";
  }

  /* ---------- শিট ৬: বেতন ও হাজিরা ---------- */
  const s6 = wb.addWorksheet("বেতন ও হাজিরা", { views: [{ state: "frozen", ySplit: 4 }] });
  widths(s6, [20, 12, 12, 10, 9, 11, 13, 12, 11, 10, 10, 14, 12, 13, 12]);
  title(s6, "বেতন ও হাজিরা হিসাব", "উপস্থিত দিন ও বেতন লিখলেই দৈনিক হার ও প্রদেয় টাকা নিজে থেকেই হয়ে যাবে", 15);
  s6.getCell(2, 1).value = "এই মাসের নাম:";
  textCell(s6.getCell(2, 1), { bold: true, fill: AMBER_LIGHT, color: AMBER });
  s6.getCell(2, 2).value = bnMonthLabel(currentMonth());
  textCell(s6.getCell(2, 2), { bold: true, center: true, fill: AMBER_LIGHT });
  s6.getCell(2, 4).value = "মোট কর্মদিবস (মাসে):";
  textCell(s6.getCell(2, 4), { bold: true, fill: AMBER_LIGHT, color: AMBER });
  s6.getCell(2, 5).value = 26;
  textCell(s6.getCell(2, 5), { bold: true, center: true, fill: AMBER_LIGHT });
  headers(s6, 4, ["স্টাফের নাম", "মাস", "উপস্থিত দিন", "ছুটি", "অনুপস্থিত", "মূল বেতন", "দৈনিক হার", "বোনাস", "কর্তন", "অগ্রিম", "নিট বেতন", "ডেলিভারি", "কমিশন", "মোট প্রদেয়", "মন্তব্য"], GREEN);
  const P_FIRST = 5;
  const P_LAST = 24;
  for (let i = P_FIRST; i <= P_LAST; i++) {
    s6.getCell(i, 1).dataValidation = staffDv;
    s6.getCell(i, 2).value = bnMonthLabel(currentMonth());
    s6.getCell(i, 7).value = { formula: `IF(OR($E$2="",C${i}="",F${i}=""),"",F${i}/$E$2)` };
    s6.getCell(i, 7).numFmt = "#,##0";
    s6.getCell(i, 11).value = { formula: `IF(F${i}="","",F${i}+IF(H${i}="",0,H${i})-IF(I${i}="",0,I${i})-IF(J${i}="",0,J${i}))` };
    s6.getCell(i, 11).numFmt = "#,##0";
    s6.getCell(i, 14).value = { formula: `IF(K${i}="","",K${i}+IF(M${i}="",0,M${i}))` };
    s6.getCell(i, 14).numFmt = "#,##0";
    [6, 8, 9, 10, 12, 13].forEach((c) => (s6.getCell(i, c).numFmt = "#,##0"));
    for (let c = 1; c <= 15; c++) s6.getCell(i, c).border = BORDER;
  }
  s6.getCell(3, 8).value = "সব মোট →";
  textCell(s6.getCell(3, 8), { bold: true, fill: GREEN_LIGHT, color: GREEN });
  [3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14].forEach((c) => {
    const col = s6.getColumn(c).letter;
    s6.getCell(3, c).value = { formula: `SUM(${col}${P_FIRST}:${col}${P_LAST})` };
    textCell(s6.getCell(3, c), { bold: true, fill: GREEN_LIGHT, center: true });
    if (c >= 6) {
      money(s6.getCell(3, c), c >= 8);
      textCell(s6.getCell(3, c), { bold: true, fill: GREEN_LIGHT });
      money(s6.getCell(3, c), c >= 8);
    }
  });

  return new Uint8Array(await wb.xlsx.writeBuffer());
}

export function makeExcelResponse(bytes: Uint8Array, asciiName: string, utf8Name: string): Response {
  const encoded = encodeURIComponent(utf8Name);
  const body = new Blob([bytes as unknown as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encoded}`,
      "Cache-Control": "no-store",
    },
  });
}
