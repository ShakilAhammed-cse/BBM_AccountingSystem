"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { num, taka } from "@/lib/domain";

/** Functions cannot be passed from server pages, so charts take a format name. */
type Format = "taka" | "num";
const FORMATS: Record<Format, (n: number) => string> = { taka: (n) => taka(Math.round(n / 100) * 100), num };

export type ChartSeries = { key: string; label: string; color: string };
export type ChartRow = { label: string } & Record<string, string | number>;

/** Draws at the real width, so chart text keeps its size on phones and in narrow cards. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(420);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e.contentRect.width))));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceMax(v: number): number {
  if (v <= 0) return 10;
  const mag = Math.pow(10, Math.floor(Math.log10(v)));
  const norm = v / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return step * mag;
}

function Legend({ series }: { series: ChartSeries[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {series.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-600">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

/* ------------------------------ গ্রুপড বার চার্ট ------------------------------ */
export function GroupedBarChart({
  data,
  series,
  height = 240,
  format = "taka",
  maxLabels = 8,
}: {
  data: ChartRow[];
  series: ChartSeries[];
  height?: number;
  format?: Format;
  maxLabels?: number;
}) {
  const valueFormat = FORMATS[format];
  const [hover, setHover] = useState<{ x: number; y: number; label: string; name: string; value: string; color: string } | null>(null);
  const [box, W] = useWidth();
  const H = height;
  const pad = { l: 84, r: 16, t: 16, b: 34 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const max = niceMax(Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0))));
  const n = Math.max(1, data.length);
  const gw = plotW / n;
  const bw = Math.min(30, (gw * 0.7) / Math.max(1, series.length));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => max * f);
  const labelStep = Math.ceil(n / Math.max(1, Math.min(maxLabels, Math.floor(plotW / 62))));

  return (
    <div className="relative" ref={box}>
      <Legend series={series} />
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" style={{ height }}>
        {ticks.map((t, i) => {
          const y = pad.t + plotH - (t / max) * plotH;
          return (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={pad.l - 8} y={y + 4} textAnchor="end" fontSize="13" fill="#475569">
                {valueFormat(t)}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const x0 = pad.l + i * gw;
          const groupW = bw * series.length + 4 * (series.length - 1);
          const startX = x0 + (gw - groupW) / 2;
          return (
            <g key={i} onMouseLeave={() => setHover(null)}>
              {series.map((s, si) => {
                const v = Number(d[s.key]) || 0;
                const h = (v / max) * plotH;
                const x = startX + si * (bw + 4);
                const y = pad.t + plotH - h;
                return (
                  <rect
                    key={s.key}
                    x={x}
                    y={y}
                    width={bw}
                    height={Math.max(v > 0 ? 2 : 0, h)}
                    rx={3}
                    fill={s.color}
                    opacity={hover && hover.name === s.label && hover.label === d.label ? 1 : 0.92}
                    onMouseEnter={() =>
                      setHover({
                        x: (x + bw / 2) * (100 / W),
                        y,
                        label: d.label,
                        name: s.label,
                        value: valueFormat(v),
                        color: s.color,
                      })
                    }
                  />
                );
              })}
              {i % labelStep === 0 && (
                <text x={x0 + gw / 2} y={H - 10} textAnchor="middle" fontSize="13" fill="#475569">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + plotH} y2={pad.t + plotH} stroke="#cbd5e1" strokeWidth="1" />
      </svg>
      {hover && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-[13px] font-semibold text-white shadow-lg"
          style={{ left: `${hover.x}%`, top: `${(hover.y / H) * 100}%` }}
        >
          <span className="block text-slate-300">{hover.label}</span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: hover.color }} />
            {hover.name}: {hover.value}
          </span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ লাইন / এরিয়া চার্ট ------------------------------ */
export function TrendLineChart({
  data,
  series,
  height = 240,
  format = "taka",
  maxLabels = 8,
}: {
  data: ChartRow[];
  series: ChartSeries[];
  height?: number;
  format?: Format;
  maxLabels?: number;
}) {
  const valueFormat = FORMATS[format];
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [box, W] = useWidth();
  const H = height;
  const pad = { l: 84, r: 16, t: 16, b: 34 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const values = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0));
  const max = niceMax(Math.max(1, ...values));
  const lowest = Math.min(0, ...values);
  const min = lowest < 0 ? -niceMax(-lowest) : 0;
  const n = Math.max(1, data.length);
  const xAt = (i: number) => pad.l + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const yAt = (v: number) => pad.t + plotH - ((v - min) / (max - min)) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => min + (max - min) * f);
  const labelStep = Math.ceil(n / Math.max(1, Math.min(maxLabels, Math.floor(plotW / 62))));
  const hover = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="relative" ref={box}>
      <Legend series={series} />
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" style={{ height }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((t, i) => {
          const y = yAt(t);
          return (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={pad.l - 8} y={y + 4} textAnchor="end" fontSize="13" fill="#475569">
                {valueFormat(t)}
              </text>
            </g>
          );
        })}
        {series.map((s) => {
          const pts = data.map((d, i) => `${xAt(i)},${yAt(Number(d[s.key]) || 0)}`);
          const area = `M ${pts.join(" L ")} L ${xAt(n - 1)},${yAt(0)} L ${xAt(0)},${yAt(0)} Z`;
          return (
            <g key={s.key}>
              <path d={area} fill={`url(#${uid}-${s.key})`} />
              <polyline points={pts.join(" ")} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          );
        })}
        {hoverIdx !== null && (
          <line x1={xAt(hoverIdx)} x2={xAt(hoverIdx)} y1={pad.t} y2={pad.t + plotH} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
        )}
        {series.map((s) => (
          <g key={`p-${s.key}`}>
            {data.map((d, i) => (
              <circle key={i} cx={xAt(i)} cy={yAt(Number(d[s.key]) || 0)} r={hoverIdx === i ? 4.5 : 2.5} fill="#fff" stroke={s.color} strokeWidth="2" />
            ))}
          </g>
        ))}
        {data.map((d, i) => (
          <rect
            key={`h-${i}`}
            x={xAt(i) - plotW / (2 * Math.max(1, n - 1))}
            y={pad.t}
            width={plotW / Math.max(1, n - 1)}
            height={plotH}
            fill="transparent"
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
          />
        ))}
        {data.map((d, i) =>
          i % labelStep === 0 ? (
            <text key={`l-${i}`} x={xAt(i)} y={H - 10} textAnchor="middle" fontSize="13" fill="#475569">
              {d.label}
            </text>
          ) : null,
        )}
      </svg>
      {hover && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-2.5 py-2 text-[13px] font-semibold text-white shadow-lg"
          style={{
            left: `${(xAt(hoverIdx ?? 0) / W) * 100}%`,
            top: `${(Math.min(...series.map((s) => yAt(Number(hover[s.key]) || 0))) / H) * 100}%`,
          }}
        >
          <span className="block text-slate-300">{hover.label}</span>
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              {s.label}: {valueFormat(Number(hover[s.key]) || 0)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ ডোনাট চার্ট ------------------------------ */
export function DonutChart({
  data,
  size = 210,
  thickness = 26,
  centerLabel = "মোট",
  centerValue,
  format = "taka",
}: {
  data: { name: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
  format?: Format;
}) {
  const valueFormat = FORMATS[format];
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((a, b) => a + b.value, 0);
  const r = size / 2 - thickness / 2 - 2;
  const cx = size / 2;
  const cy = size / 2;
  let acc = -Math.PI / 2;
  const arcs = data.map((d) => {
    const frac = total > 0 ? d.value / total : 0;
    const start = acc;
    const end = acc + frac * Math.PI * 2;
    acc = end;
    const large = end - start > Math.PI ? 1 : 0;
    const x1 = cx + r * Math.cos(start);
    const y1 = cy + r * Math.sin(start);
    const x2 = cx + r * Math.cos(end);
    const y2 = cy + r * Math.sin(end);
    const mid = (start + end) / 2;
    const full = `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${cx + r * Math.cos(mid)} ${cy + r * Math.sin(mid)} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
    return { ...d, path: frac > 0.999 ? full : `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`, frac, pctv: frac * 100 };
  });

  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#f1f5f9" strokeWidth={thickness} />
        {arcs.map((a, i) => (
          <path
            key={a.name}
            d={a.path}
            fill="none"
            stroke={a.color}
            strokeWidth={hover === i ? thickness + 6 : thickness}
            strokeLinecap="butt"
            opacity={hover === null || hover === i ? 1 : 0.45}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize="13" fill="#475569">
          {hover !== null ? `${arcs[hover].pctv.toFixed(1)}%` : centerLabel}
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" fontSize="15" fontWeight="700" fill="#0f172a">
          {hover !== null ? valueFormat(arcs[hover].value) : centerValue ?? valueFormat(total)}
        </text>
      </svg>
      <div className="min-w-[150px] flex-1 space-y-1.5">
        {arcs.map((a, i) => (
          <div
            key={a.name}
            className={`flex items-center justify-between gap-3 rounded-lg px-2 py-1 text-xs ${hover === i ? "bg-slate-100" : ""}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: a.color }} />
              <span className="truncate font-semibold text-slate-700">{a.name}</span>
            </span>
            <span className="shrink-0 font-bold text-slate-600">{valueFormat(a.value)}</span>
          </div>
        ))}
        {arcs.length === 0 && <p className="text-sm text-slate-500">ডেটা নেই</p>}
      </div>
    </div>
  );
}

/* ------------------------------ হরিজন্টাল বার (স্টাফ তুলনা) ------------------------------ */
export function HBarChart({
  data,
  color = "#10b981",
  format = "taka",
}: {
  data: { name: string; value: number; color?: string }[];
  color?: string;
  format?: Format;
}) {
  const valueFormat = FORMATS[format];
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="space-y-2.5">
      {data.map((d) => (
        <div key={d.name} className="flex items-center gap-3">
          <span className="w-28 shrink-0 truncate text-xs font-semibold text-slate-600">{d.name}</span>
          <div className="h-2.5 flex-1 rounded-full bg-slate-100">
            <div
              className="h-2.5 rounded-full transition-all"
              style={{ width: `${d.value > 0 ? Math.max(3, (d.value / max) * 100) : 0}%`, background: d.color ?? color }}
            />
          </div>
          <span className="min-w-16 shrink-0 text-right text-xs font-bold text-slate-700">{valueFormat(d.value)}</span>
        </div>
      ))}
      {data.length === 0 && <p className="text-sm text-slate-500">ডেটা নেই</p>}
    </div>
  );
}
