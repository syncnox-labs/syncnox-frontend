"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ink } from "@/components/ui/kit";

/**
 * Richer charts for the analytics widgets. Same brand inks as the kit; colour only carries meaning.
 * Each has a hover layer, a legend or direct labels, and an aria label that reads the data.
 */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const niceTop = (max: number) => {
  const raw = Math.max(1, max) / 3, p = Math.pow(10, Math.floor(Math.log10(raw))), u = raw / p;
  const step = (u <= 1 ? 1 : u <= 2 ? 2 : u <= 2.5 ? 2.5 : u <= 5 ? 5 : 10) * p;
  return { step, top: Math.ceil(Math.max(1, max) / step) * step };
};

/** Smooth path through points (monotone cubic), so the curve never overshoots below zero. */
function smooth(points: [number, number][]) {
  if (points.length < 2) return "";
  const n = points.length, dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = points[i + 1][0] - points[i][0]; m[i] = (points[i + 1][1] - points[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], h = dx[i] / 3;
    d += ` C${x0 + h},${y0 + t[i] * h} ${x1 - h},${y1 - t[i + 1] * h} ${x1},${y1}`;
  }
  return d;
}

/** Area over a day: gradient fill, the busiest stretch shaded and named, the peak marked with its value. */
export function PeakArea({ values, labels, titles, band, valueLabel, height = 230 }: {
  values: number[]; labels: string[]; titles: string[]; band?: [number, number]; valueLabel: string; height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const left = 34, right = 12, top = 28, bottom = 26;
  const w = Math.max(0, width - left - right), h = height - top - bottom;
  const { step, top: max } = niceTop(Math.max(...values));
  const x = (i: number) => left + (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
  const y = (v: number) => top + h - (v / max) * h;
  const pts = values.map((v, i) => [x(i), y(v)] as [number, number]);
  const line = smooth(pts);
  const area = line ? `${line} L${x(values.length - 1)},${top + h} L${x(0)},${top + h} Z` : "";
  const peak = values.indexOf(Math.max(...values));
  const guides = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const id = "pa" + useId().replace(/:/g, "");
  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }} onMouseLeave={() => setHover(null)}
      role="img" aria-label={`${valueLabel} by hour: ${values.map((v, i) => `${titles[i]} ${v}`).join(", ")}`}>
      {width > 0 && (
        <svg width={width} height={height} className="block overflow-visible"
          onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const i = Math.round(((e.clientX - r.left - left) / w) * (values.length - 1)); setHover(Math.max(0, Math.min(values.length - 1, i))); }}>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#1E8A5C" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#1E8A5C" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {band && (
            <g>
              <rect x={x(band[0])} y={top - 6} width={Math.max(0, x(band[1]) - x(band[0]))} height={h + 6} fill="#E7F3ED" />
              <text x={(x(band[0]) + x(band[1])) / 2} y={top + h - 8} textAnchor="middle" fontSize="11" fontWeight="600" fill={ink.accent}>Busiest 3 hours</text>
            </g>
          )}
          {guides.map((g) => (
            <g key={g}>
              <line x1={left} x2={left + w} y1={y(g)} y2={y(g)} stroke={g === 0 ? ink.line : "#E3E8E5"} strokeDasharray={g === 0 ? undefined : "3 4"} />
              <text x={left - 8} y={y(g)} textAnchor="end" dominantBaseline="central" fontSize="11" fill={ink.muted}>{g}</text>
            </g>
          ))}
          <path d={area} fill={`url(#${id})`} />
          <path d={line} fill="none" stroke="#0B5D3B" strokeWidth="2.25" strokeLinejoin="round" />
          {labels.map((l, i) => l && <text key={i} x={x(i)} y={top + h + 17} textAnchor="middle" fontSize="11" fill={ink.muted}>{l}</text>)}
          {/* Peak: a ringed dot and a callout with the number */}
          <circle cx={x(peak)} cy={y(values[peak])} r="5.5" fill="#fff" stroke="#0B5D3B" strokeWidth="2.5" />
          <g transform={`translate(${Math.min(Math.max(x(peak), left + 50), left + w - 50)},${y(values[peak]) - 16})`}>
            <rect x="-48" y="-20" width="96" height="22" fill={ink.text} />
            <text x="0" y="-9" textAnchor="middle" dominantBaseline="central" fontSize="11.5" fontWeight="600" fill="#fff">{values[peak]} {valueLabel} · {titles[peak].slice(0, 5)}</text>
          </g>
          {hover != null && hover !== peak && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={top} y2={top + h} stroke={ink.text} strokeOpacity="0.35" />
              <circle cx={x(hover)} cy={y(values[hover])} r="4.5" fill="#0B5D3B" stroke="#fff" strokeWidth="2" />
            </g>
          )}
        </svg>
      )}
      {hover != null && width > 0 && (
        <div role="tooltip" className="pointer-events-none absolute z-10 px-2.5 py-2 shadow-[0_4px_12px_rgba(9,30,66,0.25)]"
          style={{ background: ink.text, left: Math.min(Math.max(x(hover) - 60, 0), width - 130), top: Math.max(0, y(values[hover]) - 62) }}>
          <span className="block text-[11px] text-white/70">{titles[hover]}</span>
          <span className="block text-[13px] font-medium tabular-nums text-white">{values[hover]} {valueLabel}</span>
        </div>
      )}
    </div>
  );
}

/** A thick ring with the total inside, and each part as a tile: big percent, count and a short bar. */
export function MixRing({ segments, totalLabel }: { segments: { label: string; value: number; color: string }[]; totalLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = segments.reduce((s, x) => s + x.value, 0);
  const size = 176, stroke = 22, r = (size - stroke) / 2, c = 2 * Math.PI * r, gap = segments.filter((s) => s.value > 0).length > 1 ? 4 : 0;
  let off = 0;
  const shown = hover != null ? segments[hover] : null;
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label={segments.map((s) => `${s.label} ${s.value}`).join(", ")}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E3E8E5" strokeWidth={stroke} />
          {total > 0 && segments.map((s, i) => {
            if (s.value <= 0) return null;
            const len = (s.value / total) * c;
            const el = <circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth={hover === i ? stroke + 6 : stroke}
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-off} opacity={hover != null && hover !== i ? 0.35 : 1}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} style={{ transition: "stroke-width 120ms, opacity 120ms", cursor: "default" }} />;
            off += len;
            return el;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[30px] font-semibold leading-none tabular-nums" style={{ color: ink.text }}>{(shown ? shown.value : total).toLocaleString()}</span>
          <span className="mt-1.5 max-w-[110px] text-xs leading-tight" style={{ color: ink.subtle }}>{shown ? shown.label : totalLabel}</span>
        </div>
      </div>
      <div className="grid min-w-[200px] flex-1 gap-2.5">
        {segments.map((s, i) => {
          const pct = total ? Math.round((s.value / total) * 100) : 0;
          return (
            <div key={s.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className="px-3.5 py-2.5" data-tile=""
              style={{ boxShadow: hover === i ? `inset 3px 0 0 ${s.color}` : "inset 3px 0 0 transparent" }}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-2 text-[13px]" style={{ color: ink.text }}>
                  <span aria-hidden="true" className="inline-block h-2.5 w-2.5" style={{ background: s.color }} />{s.label}
                </span>
                <span className="text-[13px] tabular-nums" style={{ color: ink.muted }}>{s.value.toLocaleString()}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <span className="text-[22px] font-semibold leading-none tabular-nums" style={{ color: ink.text }}>{pct}%</span>
                <span className="h-1.5 flex-1" style={{ background: "#E3E8E5" }}><span className="block h-full" style={{ width: `${pct}%`, background: s.color }} /></span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Columns with their value on top, an average line, and one column marked (e.g. today). */
export function LabeledBars({ data, mark, markLabel, valueLabel, height = 210 }: {
  data: { label: string; title: string; value: number; detail?: string; muted?: boolean }[]; mark?: number; markLabel?: string; valueLabel: string; height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const avg = data.reduce((s, d) => s + d.value, 0) / Math.max(1, data.length);
  const plot = height - 52;
  return (
    <>
    <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
      {/* average line */}
      <div aria-hidden="true" className="absolute inset-x-0 flex items-center gap-2" style={{ top: 22 + plot - (avg / max) * plot * 0.86 }}>
        <span className="h-px flex-1" style={{ backgroundImage: `linear-gradient(90deg, ${ink.muted} 50%, transparent 50%)`, backgroundSize: "6px 1px" }} />
      </div>
      <div className="absolute inset-x-0 top-0 flex h-full items-end gap-[6%] px-1">
        {data.map((d, i) => {
          const on = mark === i, hv = hover === i;
          const barH = (d.value / max) * plot * 0.86;
          return (
            <button key={i} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              aria-label={`${d.title}: ${d.value} ${valueLabel}${d.detail ? `, ${d.detail}` : ""}`}
              className="relative flex h-full min-w-0 flex-1 cursor-default flex-col items-center justify-end border-0 bg-transparent p-0 outline-none">
              <span className="mb-1.5 text-[13px] font-semibold tabular-nums" style={{ color: on ? ink.text : ink.subtle }}>{d.value}</span>
              <span className="w-full max-w-[44px] transition-colors" style={{ height: barH, background: on ? "#0B5D3B" : hv ? "#5FA683" : d.muted ? "#D7E6DE" : "#A9CDB9" }} />
              <span className="mt-2 text-xs font-medium" style={{ color: on ? ink.text : ink.subtle }}>{d.label}</span>
              <span className="h-4 text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: ink.accent }}>{on ? markLabel : ""}</span>
              {hv && d.detail && (
                <span role="tooltip" className="pointer-events-none absolute bottom-full z-10 mb-1 w-max max-w-[220px] px-2.5 py-2 text-left shadow-[0_4px_12px_rgba(9,30,66,0.25)]" style={{ background: ink.text }}>
                  <span className="block text-[11px] text-white/70">{d.title}</span>
                  <span className="block text-[13px] font-medium tabular-nums text-white">{d.value} {valueLabel}</span>
                  <span className="block text-[11px] text-white/70">{d.detail}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
    <p className="m-0 mt-1 flex items-center gap-2 text-xs" style={{ color: ink.muted }}>
      <span aria-hidden="true" className="inline-block h-px w-5" style={{ backgroundImage: `linear-gradient(90deg, ${ink.muted} 50%, transparent 50%)`, backgroundSize: "6px 1px" }} />
      Average {Math.round(avg * 10) / 10} {valueLabel} a day
    </p>
    </>
  );
}

/** One small square per unit (a seat), coloured by group, so the size of each group is seen at a glance. */
export function Waffle({ groups, unit, caption }: { groups: { label: string; value: number; color: string; note?: string }[]; unit: string; caption?: ReactNode }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = groups.reduce((s, g) => s + g.value, 0);
  const per = total > 300 ? Math.ceil(total / 300) : 1; // keep it to about 300 squares
  const cells = groups.flatMap((g, gi) => Array.from({ length: Math.round(g.value / per) }, () => gi));
  return (
    <div>
      <div role="img" aria-label={groups.map((g) => `${g.label} ${g.value} ${unit}`).join(", ")}
        className="grid gap-[3px]" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(13px, 1fr))" }}>
        {cells.map((gi, i) => (
          <span key={i} onMouseEnter={() => setHover(gi)} onMouseLeave={() => setHover(null)} className="aspect-square transition-opacity"
            style={{ background: groups[gi].color, opacity: hover != null && hover !== gi ? 0.25 : 1 }} />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {groups.map((g, i) => (
          <div key={g.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className="px-3 py-2" data-tile=""
            style={{ boxShadow: hover === i ? `inset 0 -3px 0 ${g.color}` : undefined }}>
            <span className="flex items-center gap-2 text-xs" style={{ color: ink.subtle }}><span aria-hidden="true" className="inline-block h-2.5 w-2.5" style={{ background: g.color }} />{g.label}</span>
            <span className="mt-1 block text-[20px] font-semibold leading-tight tabular-nums" style={{ color: ink.text }}>{g.value.toLocaleString()}<span className="ml-1 text-xs font-normal" style={{ color: ink.muted }}>{unit}</span></span>
            {g.note && <span className="block text-[11px]" style={{ color: ink.muted }}>{g.note}</span>}
          </div>
        ))}
      </div>
      {(caption || per > 1) && <p className="m-0 mt-3 text-xs" style={{ color: ink.muted }}>{per > 1 ? `Each square is ${per} ${unit}. ` : `Each square is one ${unit.replace(/s$/, "")}. `}{caption}</p>}
    </div>
  );
}

/** Compact area for a dark hero card: white line, soft white fill, the peak dotted, a few hour labels. */
export function HeroArea({ values, labels, height = 150 }: { values: number[]; labels: string[]; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const gid = "ha" + useId().replace(/:/g, "");
  const top = 18, bottom = 22, w = width, h = height - top - bottom;
  const max = Math.max(1, ...values);
  const x = (i: number) => (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
  const y = (v: number) => top + h - (v / max) * h;
  const line = smooth(values.map((v, i) => [x(i), y(v)] as [number, number]));
  const peak = values.indexOf(max);
  return (
    <div ref={ref} className="w-full" style={{ height }} aria-hidden="true">
      {width > 0 && (
        <svg width={width} height={height} className="block overflow-visible">
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#8FE3B6" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#8FE3B6" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.5, 1].map((f) => <line key={f} x1="0" x2={w} y1={top + h - f * h} y2={top + h - f * h} stroke="#FFFFFF" strokeOpacity="0.08" />)}
          <line x1="0" x2={w} y1={top + h} y2={top + h} stroke="#FFFFFF" strokeOpacity="0.18" />
          <path d={`${line} L${x(values.length - 1)},${top + h} L0,${top + h} Z`} fill={`url(#${gid})`} />
          <path d={line} fill="none" stroke="#B8F0D0" strokeWidth="2" />
          <circle cx={x(peak)} cy={y(max)} r="4.5" fill="#0B2A1D" stroke="#B8F0D0" strokeWidth="2.5" />
          {labels.map((l, i) => l && <text key={i} x={x(i)} y={height - 4} textAnchor="middle" fontSize="10.5" fill="#FFFFFF" fillOpacity="0.55">{l}</text>)}
        </svg>
      )}
    </div>
  );
}

/** Stacked columns over a day: each column split by series, a legend with totals, hover for the hour's breakdown. */
export function StackedColumns({ series, labels, titles, valueLabel, height = 240 }: {
  series: { label: string; color: string; values: number[] }[]; labels: string[]; titles: string[]; valueLabel: string; height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const totals = Array.from({ length: n }, (_, i) => series.reduce((s, x) => s + (x.values[i] || 0), 0));
  const { step, top } = niceTop(Math.max(...totals));
  const plot = height - 26;
  const guides = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  return (
    <div>
      <ul className="m-0 mb-4 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
        {series.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-[13px]" style={{ color: ink.text }}>
            <span aria-hidden="true" className="inline-block h-2.5 w-2.5" style={{ background: s.color }} />{s.label}
            <span className="tabular-nums" style={{ color: ink.muted }}>{s.values.reduce((a, b) => a + b, 0).toLocaleString()}</span>
          </li>
        ))}
      </ul>
      <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}
        role="img" aria-label={`${valueLabel} per hour by ${series.map((s) => s.label).join(" and ")}`}>
        {guides.map((g) => (
          <div key={g} aria-hidden="true" className="absolute inset-x-0 flex items-center gap-2" style={{ top: plot - (g / top) * plot, transform: "translateY(-50%)" }}>
            <span className="w-7 text-right text-[11px] tabular-nums" style={{ color: ink.muted }}>{g}</span>
            <span className="h-px flex-1" style={{ background: g === 0 ? ink.line : "#EDF0EE" }} />
          </div>
        ))}
        <div className="absolute left-9 right-0 top-0 flex items-end gap-[3px]" style={{ height: plot }}>
          {labels.map((l, i) => (
            <div key={i} onMouseEnter={() => setHover(i)} className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              <div className="flex w-full max-w-[22px] flex-col-reverse gap-[2px]" style={{ height: (totals[i] / top) * plot, opacity: hover != null && hover !== i ? 0.45 : 1 }}>
                {series.map((s) => s.values[i] > 0 && (
                  <span key={s.label} style={{ flexGrow: s.values[i], flexBasis: 0, background: s.color, minHeight: 2 }} />
                ))}
              </div>
              <span className="absolute -bottom-5 text-[11px]" style={{ color: ink.muted }}>{l}</span>
              {hover === i && totals[i] > 0 && (
                <span role="tooltip" className="pointer-events-none absolute z-10 w-max px-2.5 py-2 shadow-[0_4px_12px_rgba(9,30,66,0.25)]"
                  style={{ background: ink.text, bottom: (totals[i] / top) * plot + 8, left: "50%", transform: `translateX(${i < 3 ? "-15%" : i > n - 4 ? "-85%" : "-50%"})` }}>
                  <span className="block text-[11px] text-white/70">{titles[i]}</span>
                  {series.map((s) => (
                    <span key={s.label} className="flex items-center gap-2 text-[12.5px] tabular-nums text-white">
                      <span className="inline-block h-2 w-2" style={{ background: s.color }} />{s.label}<span className="ml-auto pl-3 font-medium">{s.values[i]}</span>
                    </span>
                  ))}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="h-5" />
    </div>
  );
}
