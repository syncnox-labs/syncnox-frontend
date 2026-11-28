"use client";

import { useMemo, useState } from "react";
import { DatePicker, Dropdown, Input, InputNumber, Switch, TimePicker } from "antd";
import dayjs, { Dayjs } from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { AlertTriangle, CalendarDays, Copy, Eye, Moon, Plus, ShieldCheck, Timer, X } from "lucide-react";
import {
  DAY_LONG, DAY_SHORT, PRESETS, WEEKDAYS, dayIssues, defaultHours, fromMinutes, nextDay, prevDay, span,
  statusAt, summarize, toMinutes, windowKind, windowsOn,
  type Enforcement, type HoursException, type HoursWindow, type OpeningHours, type Weekday,
} from "./openingHours";

dayjs.extend(customParseFormat);

const C = { ink: "#12211A", text: "#4A5750", muted: "#626E67", line: "#D5DCD8", rule: "#E3E8E5", soft: "#F4F6F3", green: "#0B5D3B", amber: "#8A5A00", red: "#B42318" };

const asTime = (v: string) => (toMinutes(v) == null ? null : dayjs(v, "HH:mm"));
const asText = (v: Dayjs | null) => (v ? v.format("HH:mm") : "");
const linkBtn = "inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium hover:underline";
const iconBtn = "inline-flex h-6 w-6 cursor-pointer items-center justify-center border-0 bg-transparent p-0 hover:bg-[#EEF1EF]";

/** One opening: two time fields, and a plain note when it runs overnight or all day. */
function WindowFields({ value, onChange, onRemove, day, label }: {
  value: HoursWindow; onChange: (w: HoursWindow) => void; onRemove?: () => void; day?: Weekday; label: string;
}) {
  const kind = windowKind(value);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <TimePicker size="small" format="HH:mm" minuteStep={5} needConfirm={false} allowClear={false} style={{ width: 84 }}
        value={asTime(value.open)} onChange={(v) => onChange({ ...value, open: asText(v) })} aria-label={`${label} opens`} getPopupContainer={() => document.body} />
      <span className="text-xs" style={{ color: C.muted }}>to</span>
      <TimePicker size="small" format="HH:mm" minuteStep={5} needConfirm={false} allowClear={false} style={{ width: 84 }}
        value={asTime(value.close)} onChange={(v) => onChange({ ...value, close: asText(v) })} aria-label={`${label} closes`} getPopupContainer={() => document.body} />
      {kind === "overnight" && (
        <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: C.green }}>
          <Moon size={13} aria-hidden="true" />{day ? `until ${DAY_SHORT[nextDay(day)]} ${value.close}` : "overnight"}
        </span>
      )}
      {kind === "full" && <span className="text-xs font-medium" style={{ color: C.green }}>24 hours</span>}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${label} opening`} title="Remove this opening" className={iconBtn} style={{ color: C.muted }}>
          <X size={14} />
        </button>
      )}
    </span>
  );
}

/** A 24-hour strip for one day: its openings, plus last night's opening still running (striped). */
function DayBar({ day, weekly }: { day: Weekday; weekly: Record<Weekday, HoursWindow[]> }) {
  const segs: { a: number; b: number; carried?: boolean }[] = [];
  for (const w of weekly[prevDay(day)]) { const sp = span(w); if (sp && sp[1] > 1440) segs.push({ a: 0, b: sp[1] - 1440, carried: true }); }
  for (const w of weekly[day]) { const sp = span(w); if (sp) segs.push({ a: sp[0], b: Math.min(sp[1], 1440) }); }
  return (
    <div className="relative h-2.5 w-full" style={{ background: "#E9EDEA" }} aria-hidden="true">
      {[360, 720, 1080].map((m) => <span key={m} className="absolute top-0 h-full w-px bg-white" style={{ left: `${(m / 1440) * 100}%` }} />)}
      {segs.map((g, i) => (
        <span key={i} className="absolute top-0 h-full" style={{
          left: `${(g.a / 1440) * 100}%`, width: `${((g.b - g.a) / 1440) * 100}%`,
          background: g.carried ? `repeating-linear-gradient(135deg, ${C.green} 0 3px, #7FB59A 3px 6px)` : C.green,
        }} />
      ))}
    </div>
  );
}

const ENFORCEMENT: { value: Enforcement; icon: typeof ShieldCheck; title: string; body: string }[] = [
  { value: "hard", icon: ShieldCheck, title: "Strict", body: "Routes are planned only inside these hours. A job that can't fit goes to Unassigned with the reason." },
  { value: "soft", icon: Timer, title: "Allow a little late", body: "Planning keeps to these hours where it can, may run over, and flags every late stop." },
  { value: "info", icon: Eye, title: "Show only", body: "Dispatchers and drivers see the hours, but planning ignores them. Good for curbside pickups." },
];

let exceptionSeq = 0;

export default function OpeningHoursEditor({ kind, value, onChange }: {
  kind: "depot" | "location";
  value: OpeningHours | null;
  onChange: (next: OpeningHours | null) => void;
}) {
  const [now] = useState(() => new Date());
  const issues = useMemo(() => (value ? dayIssues(value.weekly) : []), [value]);
  const status = statusAt(value, now);
  const place = kind === "depot" ? "depot" : "location";

  const setWeek = (day: Weekday, windows: HoursWindow[]) => value && onChange({ ...value, weekly: { ...value.weekly, [day]: windows } });
  const copyDay = (from: Weekday, to: Weekday[]) => {
    if (!value) return;
    const weekly = { ...value.weekly };
    for (const d of to) weekly[d] = value.weekly[from].map((w) => ({ ...w }));
    onChange({ ...value, weekly });
  };
  const addWindow = (day: Weekday) => {
    if (!value) return;
    const ws = value.weekly[day];
    const lastEnd = ws.length ? span(ws[ws.length - 1])?.[1] ?? 720 : null;
    // A second opening starts an hour after the first ends (a break)
    const open = lastEnd == null ? "08:00" : fromMinutes(Math.min(lastEnd + 60, 1380));
    const close = lastEnd == null ? "17:00" : fromMinutes(Math.min(lastEnd + 240, 1439));
    setWeek(day, [...ws, { open, close }]);
  };
  const setException = (id: string, patch: Partial<HoursException>) =>
    value && onChange({ ...value, exceptions: value.exceptions.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const addException = (closed: boolean) => {
    if (!value) return;
    const day = dayjs().add(1, "day").format("YYYY-MM-DD");
    const id = `ex-${Date.now()}-${exceptionSeq++}`;
    onChange({ ...value, exceptions: [...value.exceptions, { id, from: day, to: day, windows: closed ? [] : [{ open: "08:00", close: "14:00" }], note: "" }] });
  };

  // "Today, vehicles can leave from 06:15 and must be back by 21:45."
  const depotSentence = (() => {
    if (kind !== "depot" || !value) return null;
    for (let offset = 0; offset < 8; offset++) {
      const d = new Date(now); d.setDate(d.getDate() + offset);
      const { windows } = windowsOn(value, d);
      if (!windows.length) continue;
      const first = span(windows[0]); const last = span(windows[windows.length - 1]);
      if (!first || !last) return null;
      const leave = first[0] + (value.loading_minutes ?? 0);
      const back = last[1] - (value.unloading_minutes ?? 0);
      const when = offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : `On ${dayjs(d).format("dddd")}`;
      if (back <= leave) return `${when}, loading and unloading take longer than the opening, so no vehicle could go out.`;
      return `${when}, vehicles can leave from ${fromMinutes(leave)} and must be back by ${back > 1440 ? "the next day at " : ""}${fromMinutes(back)}.`;
    }
    return "Closed all week, so no vehicle can leave this depot.";
  })();

  const todayKey = dayjs(now).format("YYYY-MM-DD");
  const exceptions = value ? [...value.exceptions].sort((a, b) => a.from.localeCompare(b.from)) : [];

  return (
    <div className="flex flex-col gap-6">
      {/* Most places are either always open or have set hours */}
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Opening hours" className="inline-flex border" style={{ borderColor: C.line }}>
          {[{ on: false, label: "Always open" }, { on: true, label: "Set hours" }].map((m) => {
            const active = Boolean(value) === m.on;
            return (
              <button key={m.label} type="button" role="radio" aria-checked={active}
                onClick={() => onChange(m.on ? value ?? defaultHours(kind) : null)}
                className="cursor-pointer border-0 px-3 py-1.5 text-[13px] font-medium"
                style={{ background: active ? C.ink : "#fff", color: active ? "#fff" : C.text }}>
                {m.label}
              </button>
            );
          })}
        </div>
        {value && (
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium" style={{ color: status.open ? C.green : C.text }}>
          <span className="inline-block h-2 w-2" style={{ background: status.open ? C.green : "#9AA39E" }} aria-hidden="true" />
          {status.text}
          </span>
        )}
      </div>

      {!value && (
        <p className="m-0 -mt-3 text-[13px]" style={{ color: C.muted }}>
          Route planning can use this {place} at any time of day. Choose Set hours if it opens and closes.
        </p>
      )}

      {value && (
        <>
          <section aria-label="Weekly hours">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="m-0 text-[13px] font-medium" style={{ color: C.ink }}>{summarize(value)}</p>
              <Dropdown trigger={["click"]} menu={{
                items: PRESETS.map((p) => ({ key: p.key, label: p.label })),
                onClick: ({ key }) => { const p = PRESETS.find((x) => x.key === key); if (p) onChange({ ...value, weekly: p.build() }); },
              }}>
                <button type="button" className="cursor-pointer border bg-white px-2.5 py-1 text-xs font-medium" style={{ borderColor: C.line, color: C.text }}>
                  Start from a common pattern
                </button>
              </Dropdown>
            </div>

            <div className="border" style={{ borderColor: C.line }}>
              <div className="hidden items-center gap-3 border-b px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide sm:flex" style={{ borderColor: C.line, color: C.muted, background: C.soft }}>
                <span className="w-[116px] shrink-0">Day</span>
                <span className="flex-1">Hours</span>
                <span className="flex w-[150px] shrink-0 justify-between normal-case tracking-normal"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></span>
              </div>
              {WEEKDAYS.map((day) => {
                const ws = value.weekly[day];
                const open = ws.length > 0;
                const problems = issues.filter((i) => i.day === day);
                return (
                  <div key={day} className="border-b px-3 py-2 last:border-b-0" style={{ borderColor: C.rule }}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <label className="flex w-[116px] shrink-0 cursor-pointer items-center gap-2">
                        <Switch size="small" checked={open} aria-label={`${DAY_LONG[day]} open`}
                          onChange={(on) => setWeek(day, on ? [{ open: "08:00", close: "17:00" }] : [])} />
                        <span className="text-[13px]" style={{ color: open ? C.ink : C.muted, fontWeight: open ? 500 : 400 }}>{DAY_LONG[day]}</span>
                      </label>
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
                        {!open && <span className="text-xs" style={{ color: C.muted }}>Closed</span>}
                        {ws.map((w, i) => (
                          <WindowFields key={i} day={day} value={w} label={`${DAY_LONG[day]} ${i + 1}`}
                            onChange={(nw) => setWeek(day, ws.map((x, j) => (j === i ? nw : x)))}
                            onRemove={ws.length > 1 ? () => setWeek(day, ws.filter((_, j) => j !== i)) : undefined} />
                        ))}
                        {open && windowKind(ws[ws.length - 1]) !== "full" && ws.length < 4 && (
                          <button type="button" onClick={() => addWindow(day)} title="Add a second opening, for example after a lunch break" className={linkBtn} style={{ color: C.green }}>
                            <Plus size={13} aria-hidden="true" />Add opening
                          </button>
                        )}
                        {open && (
                          <Dropdown trigger={["click"]} menu={{
                            items: [
                              { key: "weekdays", label: "Copy to Monday to Friday" },
                              { key: "all", label: "Copy to every day" },
                              { key: "next", label: `Copy to ${DAY_LONG[nextDay(day)]}` },
                            ],
                            onClick: ({ key }) => copyDay(day, key === "weekdays" ? WEEKDAYS.slice(0, 5).filter((d) => d !== day) : key === "all" ? WEEKDAYS.filter((d) => d !== day) : [nextDay(day)]),
                          }}>
                            <button type="button" aria-label={`Copy ${DAY_LONG[day]} hours`} title="Copy these hours to other days" className={iconBtn} style={{ color: C.muted }}>
                              <Copy size={14} />
                            </button>
                          </Dropdown>
                        )}
                      </div>
                      <div className="w-full sm:w-[150px] sm:shrink-0"><DayBar day={day} weekly={value.weekly} /></div>
                    </div>
                    {problems.map((p, i) => (
                      <p key={i} role="alert" className="m-0 mt-1.5 flex items-center gap-1 text-xs" style={{ color: p.severity === "error" ? C.red : C.amber }}>
                        <AlertTriangle size={13} aria-hidden="true" />{p.message}
                      </p>
                    ))}
                  </div>
                );
              })}
            </div>
            <p className="m-0 mt-1.5 text-xs" style={{ color: C.muted }}>
              Local time at this {place}. A closing time earlier than the opening runs overnight. Striped = last night&apos;s opening still running.
            </p>
          </section>

          <section aria-label="Holidays and special days">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="m-0 flex items-center gap-1.5 text-[13px] font-medium" style={{ color: C.ink }}>
                <CalendarDays size={15} aria-hidden="true" />Holidays and special days
              </p>
              <span className="flex gap-4">
                <button type="button" onClick={() => addException(true)} className={linkBtn} style={{ color: C.green }}><Plus size={13} aria-hidden="true" />Closed day</button>
                <button type="button" onClick={() => addException(false)} className={linkBtn} style={{ color: C.green }}><Plus size={13} aria-hidden="true" />Special hours</button>
              </span>
            </div>
            {exceptions.length === 0 ? (
              <p className="m-0 border border-dashed px-3 py-2.5 text-xs" style={{ borderColor: C.line, color: C.muted }}>
                No dates yet. Add public holidays or days with shorter hours; on those dates they replace the weekly hours.
              </p>
            ) : (
              <div className="border" style={{ borderColor: C.line }}>
                {exceptions.map((e) => {
                  const past = (e.to || e.from) < todayKey;
                  const closed = e.windows.length === 0;
                  return (
                    <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2 last:border-b-0" style={{ borderColor: C.rule, opacity: past ? 0.6 : 1 }}>
                      <DatePicker.RangePicker size="small" format="ddd MMM D" allowClear={false} style={{ width: 250 }}
                        value={[dayjs(e.from), dayjs(e.to || e.from)]}
                        onChange={(r) => r?.[0] && setException(e.id, { from: r[0].format("YYYY-MM-DD"), to: (r[1] ?? r[0]).format("YYYY-MM-DD") })}
                        getPopupContainer={() => document.body} />
                      <div role="radiogroup" aria-label="Closed or special hours" className="inline-flex border" style={{ borderColor: C.line }}>
                        {[{ c: true, l: "Closed" }, { c: false, l: "Special hours" }].map((o) => (
                          <button key={o.l} type="button" role="radio" aria-checked={closed === o.c}
                            onClick={() => setException(e.id, { windows: o.c ? [] : [{ open: "08:00", close: "14:00" }] })}
                            className="cursor-pointer border-0 px-2 py-1 text-xs" style={{ background: closed === o.c ? C.ink : "#fff", color: closed === o.c ? "#fff" : C.text }}>{o.l}</button>
                        ))}
                      </div>
                      {!closed && e.windows.map((w, i) => (
                        <WindowFields key={i} value={w} label={`Special day ${i + 1}`} onChange={(nw) => setException(e.id, { windows: e.windows.map((x, j) => (j === i ? nw : x)) })} />
                      ))}
                      <Input size="small" placeholder="Note, e.g. Christmas" value={e.note} onChange={(ev) => setException(e.id, { note: ev.target.value })} style={{ width: 160 }} aria-label="Note" />
                      {past && <span className="text-xs" style={{ color: C.muted }}>Past</span>}
                      <button type="button" onClick={() => onChange({ ...value, exceptions: value.exceptions.filter((x) => x.id !== e.id) })}
                        aria-label="Remove this date" className={`${iconBtn} ml-auto`} style={{ color: C.muted }}>
                        <X size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section aria-label="How route planning uses these hours">
            <p className="m-0 mb-2 text-[13px] font-medium" style={{ color: C.ink }}>How route planning uses these hours</p>
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
              {ENFORCEMENT.map((o) => {
                const active = value.enforcement === o.value;
                const Icon = o.icon;
                return (
                  <button key={o.value} type="button" role="radio" aria-checked={active} onClick={() => onChange({ ...value, enforcement: o.value })}
                    className="flex cursor-pointer flex-col gap-1 border bg-white p-3 text-left"
                    style={{ borderColor: active ? C.green : C.line, boxShadow: active ? `inset 0 0 0 1px ${C.green}` : undefined, background: active ? "#F3F8F5" : "#fff" }}>
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium" style={{ color: active ? C.green : C.ink }}>
                      <Icon size={15} aria-hidden="true" />{o.title}
                    </span>
                    <span className="text-xs leading-snug" style={{ color: C.text }}>{o.body}</span>
                  </button>
                );
              })}
            </div>
            {value.enforcement === "soft" && (
              <label className="mt-2 flex flex-wrap items-center gap-2 text-[13px]" style={{ color: C.text }}>
                Up to
                <InputNumber size="small" min={0} max={240} step={5} value={value.late_tolerance_minutes} style={{ width: 72 }}
                  onChange={(v) => onChange({ ...value, late_tolerance_minutes: Number(v ?? 0) })} />
                minutes late is accepted without a warning.
              </label>
            )}
          </section>

          {kind === "depot" ? (
            <section aria-label="Loading and unloading">
              <p className="m-0 mb-2 text-[13px] font-medium" style={{ color: C.ink }}>Loading and unloading</p>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-[13px]" style={{ color: C.text }}>
                <label className="flex items-center gap-2">Loading after opening
                  <InputNumber size="small" min={0} max={240} step={5} value={value.loading_minutes ?? 0} style={{ width: 72 }}
                    onChange={(v) => onChange({ ...value, loading_minutes: Number(v ?? 0) })} />min</label>
                <label className="flex items-center gap-2">Unloading before closing
                  <InputNumber size="small" min={0} max={240} step={5} value={value.unloading_minutes ?? 0} style={{ width: 72 }}
                    onChange={(v) => onChange({ ...value, unloading_minutes: Number(v ?? 0) })} />min</label>
              </div>
              {depotSentence && <p className="m-0 mt-2 border-l-2 pl-2.5 text-[13px]" style={{ color: C.ink, borderColor: C.green }}>{depotSentence}</p>}
            </section>
          ) : (
            <label className="flex cursor-pointer items-start gap-2 text-[13px]" style={{ color: C.text }}>
              <Switch size="small" className="mt-0.5" checked={value.service_must_finish_by_close}
                onChange={(on) => onChange({ ...value, service_must_finish_by_close: on })} />
              <span><span className="font-medium" style={{ color: C.ink }}>The whole stop must finish before closing.</span> When off, a driver may arrive just before closing and finish after it.</span>
            </label>
          )}
        </>
      )}
    </div>
  );
}
