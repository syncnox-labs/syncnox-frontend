"use client";

import { useState } from "react";
import { DatePicker, Input, InputNumber, Switch, TimePicker } from "antd";
import dayjs, { Dayjs } from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { AlertTriangle, ChevronDown, Moon, Plus, X } from "lucide-react";
import {
  DAY_LONG, WEEKDAYS, dayIssues, defaultHours, emptyWeek, fromMinutes, nextDay, span, statusAt, toMinutes, windowKind, windowsOn,
  type Enforcement, type HoursException, type HoursWindow, type OpeningHours, type Weekday,
} from "./openingHours";

dayjs.extend(customParseFormat);

const C = { ink: "#12211A", text: "#4A5750", muted: "#626E67", line: "#D5DCD8", rule: "#E3E8E5", green: "#0B5D3B", amber: "#8A5A00", red: "#B42318" };

/**
 * Built for someone new to the system: one plain question first, only the fields that answer it,
 * and everything else (holidays, loading time, planning rule) folded under "More options"
 * with sensible defaults already set.
 */
type Mode = "always" | "same" | "weekdays" | "custom";

const MODES: { value: Mode; title: string; hint: string }[] = [
  { value: "always", title: "Always open", hint: "Any day, any time" },
  { value: "same", title: "Same hours every day", hint: "Monday to Sunday" },
  { value: "weekdays", title: "Weekdays only", hint: "Monday to Friday, closed weekends" },
  { value: "custom", title: "Different hours by day", hint: "Set each day yourself" },
];

const sameDay = (a: HoursWindow[], b: HoursWindow[]) => JSON.stringify(a) === JSON.stringify(b);
function modeOf(h: OpeningHours | null): Mode {
  if (!h) return "always";
  const w = h.weekly;
  if (WEEKDAYS.every((d) => w[d].length > 0 && sameDay(w[d], w.monday))) return "same";
  if (WEEKDAYS.slice(0, 5).every((d) => w[d].length > 0 && sameDay(w[d], w.monday)) && !w.saturday.length && !w.sunday.length) return "weekdays";
  return "custom";
}
const firstOpenDay = (h: OpeningHours) => WEEKDAYS.map((d) => h.weekly[d]).find((ws) => ws.length) ?? [{ open: "08:00", close: "17:00" }];
function weekFor(mode: Mode, windows: HoursWindow[], current?: Record<Weekday, HoursWindow[]>) {
  const w = emptyWeek();
  for (const d of WEEKDAYS) {
    if (mode === "same" || (mode === "weekdays" && WEEKDAYS.indexOf(d) < 5)) w[d] = windows.map((x) => ({ ...x }));
    if (mode === "custom") w[d] = current ? current[d] : windows.map((x) => ({ ...x }));
  }
  return w;
}

const asTime = (v: string) => (toMinutes(v) == null ? null : dayjs(v, "HH:mm"));
const asText = (v: Dayjs | null) => (v ? v.format("HH:mm") : "");

function Time({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <TimePicker format="HH:mm" minuteStep={5} needConfirm={false} allowClear={false} style={{ width: 96 }} placeholder="--:--"
      value={asTime(value)} onChange={(v) => onChange(asText(v))} aria-label={label} getPopupContainer={() => document.body} />
  );
}

/** One day's hours as people say them: "Opens 07:00, closes 18:00", with an optional break (stored as two openings). */
function DayHours({ windows, onChange, label, day }: { windows: HoursWindow[]; onChange: (w: HoursWindow[]) => void; label: string; day?: Weekday }) {
  const opens = windows[0]?.open ?? "08:00";
  const closes = windows[windows.length - 1]?.close ?? "17:00";
  const hasBreak = windows.length === 2;
  const whole: HoursWindow = { open: opens, close: closes };
  const kind = windowKind(whole);
  const set = (o: string, c: string, br?: [string, string]) => onChange(br ? [{ open: o, close: br[0] }, { open: br[1], close: c }] : [{ open: o, close: c }]);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-[13px]" style={{ color: C.text }}>
        <span>Opens</span>
        <Time value={opens} label={`${label} opens`} onChange={(v) => set(v, closes, hasBreak ? [windows[0].close, windows[1].open] : undefined)} />
        <span>closes</span>
        <Time value={closes} label={`${label} closes`} onChange={(v) => set(opens, v, hasBreak ? [windows[0].close, windows[1].open] : undefined)} />
        {kind === "overnight" && (
          <span className="inline-flex items-center gap-1 text-xs" style={{ color: C.green }}>
            <Moon size={13} aria-hidden="true" />closes the next {day ? `day (${DAY_LONG[nextDay(day)]})` : "morning"}
          </span>
        )}
        {kind === "full" && <span className="text-xs" style={{ color: C.green }}>open 24 hours</span>}
      </div>
      {hasBreak ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px]" style={{ color: C.text }}>
          <span>Closed for a break from</span>
          <Time value={windows[0].close} label={`${label} break starts`} onChange={(v) => set(opens, closes, [v, windows[1].open])} />
          <span>to</span>
          <Time value={windows[1].open} label={`${label} break ends`} onChange={(v) => set(opens, closes, [windows[0].close, v])} />
          <button type="button" onClick={() => set(opens, closes)} className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs hover:underline" style={{ color: C.muted }}>
            <X size={13} aria-hidden="true" />Remove break
          </button>
        </div>
      ) : kind === "day" && (
        <button type="button" onClick={() => {
          const sp = span(whole)!; const mid = Math.round((sp[0] + sp[1]) / 2 / 60) * 60;
          set(opens, closes, [fromMinutes(mid), fromMinutes(mid + 60)]);
        }} className="inline-flex w-fit cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs hover:underline" style={{ color: C.green }}>
          <Plus size={13} aria-hidden="true" />Closes for a break during the day
        </button>
      )}
    </div>
  );
}

function sentence(h: OpeningHours | null, name: string): string {
  if (!h) return `${name} is open at any time, every day.`;
  const fmt = (ws: HoursWindow[]) => {
    const o = ws[0].open, c = ws[ws.length - 1].close;
    if (windowKind({ open: o, close: c }) === "full") return "all day";
    const br = ws.length === 2 ? `, with a break ${ws[0].close} to ${ws[1].open}` : "";
    return `${o} to ${c}${windowKind({ open: o, close: c }) === "overnight" ? " (overnight)" : ""}${br}`;
  };
  const m = modeOf(h);
  if (m === "same") return `${name} is open every day, ${fmt(h.weekly.monday)}.`;
  if (m === "weekdays") return `${name} is open Monday to Friday, ${fmt(h.weekly.monday)}. Closed on weekends.`;
  const open = WEEKDAYS.filter((d) => h.weekly[d].length);
  if (!open.length) return `${name} is closed every day, so nothing can be planned here.`;
  const closed = WEEKDAYS.filter((d) => !h.weekly[d].length).map((d) => DAY_LONG[d]);
  const list = closed.length <= 1 ? closed.join("") : `${closed.slice(0, -1).join(", ")} and ${closed[closed.length - 1]}`;
  return `${name} is open ${open.length} days a week${closed.length ? `, closed ${list}` : ""}.`;
}

const RULES: { value: Enforcement; title: string }[] = [
  { value: "hard", title: "Don't plan it. Show it in Unassigned with the reason." },
  { value: "soft", title: "Plan it, but warn me about the late stop." },
  { value: "info", title: "Ignore the hours. They are for information only." },
];

let seq = 0;

export default function OpeningHoursEditor({ kind, value, onChange, name }: {
  kind: "depot" | "location";
  value: OpeningHours | null;
  onChange: (next: OpeningHours | null) => void;
  name?: string;
}) {
  const [now] = useState(() => new Date());
  const [more, setMore] = useState(false);
  const label = name || (kind === "depot" ? "This depot" : "This location");
  const mode = modeOf(value);
  const status = statusAt(value, now);
  const problems = value && mode === "custom" ? dayIssues(value.weekly) : [];

  const pick = (m: Mode) => {
    if (m === "always") return onChange(null);
    const base = value ?? defaultHours(kind);
    const ws = value ? firstOpenDay(value) : [{ open: "08:00", close: "17:00" }];
    onChange({ ...base, weekly: weekFor(m, ws, value?.weekly) });
  };
  const setAll = (ws: HoursWindow[]) => value && onChange({ ...value, weekly: weekFor(mode, ws) });
  const setDay = (d: Weekday, ws: HoursWindow[]) => value && onChange({ ...value, weekly: { ...value.weekly, [d]: ws } });
  const setEx = (id: string, patch: Partial<HoursException>) => value && onChange({ ...value, exceptions: value.exceptions.map((e) => (e.id === id ? { ...e, ...patch } : e)) });

  const depotTimes = (() => {
    if (kind !== "depot" || !value) return null;
    for (let i = 0; i < 8; i++) {
      const d = new Date(now); d.setDate(d.getDate() + i);
      const ws = windowsOn(value, d).windows;
      if (!ws.length) continue;
      const a = span(ws[0]), b = span(ws[ws.length - 1]);
      if (!a || !b) return null;
      const leave = a[0] + (value.loading_minutes ?? 0), back = b[1] - (value.unloading_minutes ?? 0);
      return back > leave ? `So vehicles can leave from ${fromMinutes(leave)} and must be back by ${fromMinutes(back)}.` : "Loading and unloading take longer than the opening hours.";
    }
    return null;
  })();

  return (
    <div className="flex flex-col gap-5">
      {/* Step 1: one plain question */}
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-2 p-0 text-[13px] font-medium" style={{ color: C.ink }}>When is it open?</legend>
        <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
          {MODES.map((m) => {
            const active = mode === m.value;
            return (
              <button key={m.value} type="button" role="radio" aria-checked={active} onClick={() => pick(m.value)}
                className="flex cursor-pointer items-start gap-2.5 border p-3 text-left"
                style={{ borderColor: active ? C.green : C.line, background: active ? "#F3F8F5" : "#fff", boxShadow: active ? `inset 0 0 0 1px ${C.green}` : undefined }}>
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border" style={{ borderColor: active ? C.green : "#9AA39E" }} aria-hidden="true">
                  {active && <span className="h-2 w-2 rounded-full" style={{ background: C.green }} />}
                </span>
                <span className="flex flex-col">
                  <span className="text-[13px] font-medium" style={{ color: C.ink }}>{m.title}</span>
                  <span className="text-xs" style={{ color: C.muted }}>{m.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Step 2: only the fields that answer it */}
      {value && (mode === "same" || mode === "weekdays") && (
        <DayHours windows={value.weekly.monday} onChange={setAll} label={mode === "same" ? "Every day" : "Weekdays"} />
      )}

      {value && mode === "custom" && (
        <div className="border" style={{ borderColor: C.line }}>
          {WEEKDAYS.map((d) => {
            const ws = value.weekly[d];
            const issue = problems.find((p) => p.day === d);
            return (
              <div key={d} className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b px-3 py-2.5 last:border-b-0" style={{ borderColor: C.rule }}>
                <label className="flex w-[120px] shrink-0 cursor-pointer items-center gap-2 pt-1.5">
                  <Switch size="small" checked={ws.length > 0} aria-label={`${DAY_LONG[d]} open`}
                    onChange={(on) => setDay(d, on ? [{ open: "08:00", close: "17:00" }] : [])} />
                  <span className="text-[13px]" style={{ color: ws.length ? C.ink : C.muted, fontWeight: ws.length ? 500 : 400 }}>{DAY_LONG[d]}</span>
                </label>
                <div className="min-w-0 flex-1">
                  {ws.length ? <DayHours windows={ws} onChange={(n) => setDay(d, n)} label={DAY_LONG[d]} day={d} />
                    : <span className="inline-block pt-1.5 text-[13px]" style={{ color: C.muted }}>Closed</span>}
                  {issue && (
                    <p role="alert" className="m-0 mt-1.5 flex items-center gap-1 text-xs" style={{ color: issue.severity === "error" ? C.red : C.amber }}>
                      <AlertTriangle size={13} aria-hidden="true" />{issue.message}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Read back in plain words, so people can check what they set */}
      <div className="border-l-2 py-0.5 pl-3" style={{ borderColor: C.green }}>
        <p className="m-0 text-[13px]" style={{ color: C.ink }}>{sentence(value, label)}</p>
        {value && <p className="m-0 mt-0.5 text-xs" style={{ color: status.open ? C.green : C.muted }}>{status.text}.</p>}
      </div>

      {/* Everything else waits here, with defaults already set */}
      {value && (
        <div className="border-t pt-3" style={{ borderColor: C.rule }}>
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)}
            className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[13px] font-medium" style={{ color: C.text }}>
            <ChevronDown size={15} aria-hidden="true" style={{ transform: more ? "rotate(180deg)" : undefined }} />
            More options
            <span className="font-normal" style={{ color: C.muted }}>
              · holidays{kind === "depot" ? ", loading time" : ""}, what happens if a stop doesn&apos;t fit
            </span>
          </button>

          {more && (
            <div className="mt-4 flex flex-col gap-6">
              <section aria-label="Holidays and special days">
                <p className="m-0 text-[13px] font-medium" style={{ color: C.ink }}>Holidays and special days</p>
                <p className="m-0 mb-2 text-xs" style={{ color: C.muted }}>Days when it is closed, or open different hours. These replace the normal hours on those dates.</p>
                {value.exceptions.length > 0 && (
                  <div className="mb-2 border" style={{ borderColor: C.line }}>
                    {[...value.exceptions].sort((a, b) => a.from.localeCompare(b.from)).map((e) => (
                      <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2.5 last:border-b-0" style={{ borderColor: C.rule }}>
                        <DatePicker.RangePicker format="MMM D, YYYY" allowClear={false} style={{ width: 250 }}
                          value={[dayjs(e.from), dayjs(e.to || e.from)]} getPopupContainer={() => document.body}
                          onChange={(r) => r?.[0] && setEx(e.id, { from: r[0].format("YYYY-MM-DD"), to: (r[1] ?? r[0]).format("YYYY-MM-DD") })} />
                        <label className="flex items-center gap-2 text-[13px]" style={{ color: C.text }}>
                          <Switch size="small" checked={e.windows.length > 0} onChange={(on) => setEx(e.id, { windows: on ? [{ open: "08:00", close: "14:00" }] : [] })} />
                          {e.windows.length ? "Open" : "Closed"}
                        </label>
                        {e.windows.length > 0 && <DayHours windows={e.windows} onChange={(w) => setEx(e.id, { windows: w })} label="Special day" />}
                        <Input placeholder="Name, e.g. Christmas" value={e.note} onChange={(ev) => setEx(e.id, { note: ev.target.value })} style={{ width: 180 }} aria-label="Name of the day" />
                        <button type="button" aria-label="Remove this date" onClick={() => onChange({ ...value, exceptions: value.exceptions.filter((x) => x.id !== e.id) })}
                          className="ml-auto inline-flex h-7 w-7 cursor-pointer items-center justify-center border-0 bg-transparent p-0 hover:bg-[#EEF1EF]" style={{ color: C.muted }}>
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <button type="button" onClick={() => { const d = dayjs().add(1, "day").format("YYYY-MM-DD"); onChange({ ...value, exceptions: [...value.exceptions, { id: `ex-${Date.now()}-${seq++}`, from: d, to: d, windows: [], note: "" }] }); }}
                  className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[13px] hover:underline" style={{ color: C.green }}>
                  <Plus size={14} aria-hidden="true" />Add a date
                </button>
              </section>

              {kind === "depot" && (
                <section aria-label="Loading and unloading">
                  <p className="m-0 mb-2 text-[13px] font-medium" style={{ color: C.ink }}>Time to load and unload vehicles</p>
                  <div className="flex flex-wrap gap-x-6 gap-y-2 text-[13px]" style={{ color: C.text }}>
                    <label className="flex items-center gap-2">Loading after it opens
                      <InputNumber min={0} max={240} step={5} value={value.loading_minutes ?? 0} style={{ width: 80 }} onChange={(v) => onChange({ ...value, loading_minutes: Number(v ?? 0) })} />min</label>
                    <label className="flex items-center gap-2">Unloading before it closes
                      <InputNumber min={0} max={240} step={5} value={value.unloading_minutes ?? 0} style={{ width: 80 }} onChange={(v) => onChange({ ...value, unloading_minutes: Number(v ?? 0) })} />min</label>
                  </div>
                  {depotTimes && <p className="m-0 mt-2 text-xs" style={{ color: C.muted }}>{depotTimes}</p>}
                </section>
              )}

              <section aria-label="If a stop doesn't fit the hours">
                <p className="m-0 mb-2 text-[13px] font-medium" style={{ color: C.ink }}>If a stop can&apos;t fit these hours</p>
                <div role="radiogroup" className="flex flex-col gap-1.5">
                  {RULES.map((r) => (
                    <label key={r.value} className="flex cursor-pointer items-start gap-2 text-[13px]" style={{ color: C.text }}>
                      <input type="radio" name={`rule-${kind}`} checked={value.enforcement === r.value} onChange={() => onChange({ ...value, enforcement: r.value })}
                        className="mt-0.5" style={{ accentColor: C.green }} />
                      {r.title}
                    </label>
                  ))}
                </div>
                {kind === "location" && (
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-[13px]" style={{ color: C.text }}>
                    <input type="checkbox" checked={value.service_must_finish_by_close} onChange={(e) => onChange({ ...value, service_must_finish_by_close: e.target.checked })}
                      className="mt-0.5" style={{ accentColor: C.green }} />
                    The driver must finish the stop before it closes, not just arrive.
                  </label>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
