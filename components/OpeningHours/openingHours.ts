/**
 * Opening hours for depots and additional locations.
 * Shape follows the backend proposal (project doc "location opening hours backend spec", 28 Nov 2026):
 *  - weekly: per weekday a list of windows; [] = closed
 *  - a window whose close is earlier than its open runs overnight into the next day; open == close = 24 hours
 *  - exceptions: dated overrides (closed, or special windows)
 * Pure functions only, so the same rules can be tested and mirrored by the backend.
 */

export const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const DAY_SHORT: Record<Weekday, string> = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu", friday: "Fri", saturday: "Sat", sunday: "Sun",
};
export const DAY_LONG: Record<Weekday, string> = {
  monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday",
};

export interface HoursWindow { open: string; close: string }
export interface HoursException { id: string; from: string; to: string; windows: HoursWindow[]; note?: string }
export type Enforcement = "hard" | "soft" | "info";

export interface OpeningHours {
  enforcement: Enforcement;
  late_tolerance_minutes: number;
  service_must_finish_by_close: boolean;
  weekly: Record<Weekday, HoursWindow[]>;
  exceptions: HoursException[];
  /** Depot only */
  loading_minutes?: number;
  unloading_minutes?: number;
}

export const toMinutes = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? "");
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
};
export const fromMinutes = (total: number): string => {
  const t = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

export type WindowKind = "day" | "overnight" | "full";
export function windowKind(w: HoursWindow | undefined): WindowKind | null {
  if (!w) return null;
  const o = toMinutes(w.open), c = toMinutes(w.close);
  if (o == null || c == null) return null;
  if (o === c) return "full";
  return c < o ? "overnight" : "day";
}
/** [start, end) in minutes from that day's midnight; end may pass 1440 for overnight. */
export function span(w: HoursWindow): [number, number] | null {
  const o = toMinutes(w.open), c = toMinutes(w.close);
  if (o == null || c == null) return null;
  return [o, c <= o ? c + 1440 : c];
}

export const nextDay = (d: Weekday): Weekday => WEEKDAYS[(WEEKDAYS.indexOf(d) + 1) % 7];
export const prevDay = (d: Weekday): Weekday => WEEKDAYS[(WEEKDAYS.indexOf(d) + 6) % 7];

export function emptyWeek(): Record<Weekday, HoursWindow[]> {
  return { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] };
}

export function defaultHours(kind: "depot" | "location"): OpeningHours {
  const weekly = emptyWeek();
  for (const d of WEEKDAYS) weekly[d] = d === "saturday" || d === "sunday" ? [] : [{ open: "06:00", close: "22:00" }];
  return {
    enforcement: kind === "depot" ? "hard" : "info",
    late_tolerance_minutes: 10,
    service_must_finish_by_close: false,
    weekly,
    exceptions: [],
    ...(kind === "depot" ? { loading_minutes: 15, unloading_minutes: 15 } : {}),
  };
}

export const PRESETS: { key: string; label: string; build: () => Record<Weekday, HoursWindow[]> }[] = [
  { key: "weekdays", label: "Weekdays 08:00 to 17:00", build: () => {
    const w = emptyWeek(); for (const d of WEEKDAYS.slice(0, 5)) w[d] = [{ open: "08:00", close: "17:00" }]; return w; } },
  { key: "everyday", label: "Every day 06:00 to 22:00", build: () => {
    const w = emptyWeek(); for (const d of WEEKDAYS) w[d] = [{ open: "06:00", close: "22:00" }]; return w; } },
  { key: "lunch", label: "Weekdays with a lunch break", build: () => {
    const w = emptyWeek(); for (const d of WEEKDAYS.slice(0, 5)) w[d] = [{ open: "07:00", close: "12:00" }, { open: "13:00", close: "18:00" }]; return w; } },
  { key: "metro", label: "Metro hours 05:30 to 01:00", build: () => {
    const w = emptyWeek(); for (const d of WEEKDAYS) w[d] = [{ open: "05:30", close: d === "friday" || d === "saturday" ? "01:30" : "01:00" }]; return w; } },
  { key: "nights", label: "Nights 22:00 to 06:00", build: () => {
    const w = emptyWeek(); for (const d of WEEKDAYS) w[d] = [{ open: "22:00", close: "06:00" }]; return w; } },
  { key: "always", label: "24 hours, every day", build: () => {
    const w = emptyWeek(); for (const d of WEEKDAYS) w[d] = [{ open: "00:00", close: "00:00" }]; return w; } },
];

export interface DayIssue { day: Weekday; message: string; severity: "error" | "warning" }
/** The same checks the backend should run on save (spec section 3). */
export function dayIssues(weekly: Record<Weekday, HoursWindow[]>): DayIssue[] {
  const issues: DayIssue[] = [];
  for (const day of WEEKDAYS) {
    const spans = weekly[day].map(span);
    if (spans.some((s) => s == null)) { issues.push({ day, message: "Enter both times as HH:MM.", severity: "error" }); continue; }
    const ok = spans as [number, number][];
    const sorted = ok.slice().sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i][0] < sorted[i - 1][1]) { issues.push({ day, message: "Two openings overlap. Move one so they don't.", severity: "error" }); break; }
    }
    if (weekly[day].some((w) => windowKind(w) === "full") && weekly[day].length > 1) {
      issues.push({ day, message: "24 hours already covers the whole day; remove the other openings.", severity: "error" });
    }
    // An overnight opening must end before the next day's first opening
    const spill = Math.max(0, ...ok.map(([, e]) => e - 1440));
    const nd = nextDay(day);
    const firstNext = Math.min(1440, ...weekly[nd].map((w) => toMinutes(w.open) ?? 1440));
    if (spill > 0 && weekly[nd].length > 0 && firstNext < spill) {
      issues.push({ day, message: `Runs into ${DAY_LONG[nd]} until ${fromMinutes(spill)}, but ${DAY_LONG[nd]} already opens at ${fromMinutes(firstNext)}.`, severity: "warning" });
    }
  }
  return issues;
}

const fmtWindow = (w: HoursWindow) => (windowKind(w) === "full" ? "24 hours" : `${w.open} to ${w.close}`);
const dayText = (ws: HoursWindow[]) => (ws.length === 0 ? "Closed" : ws.map(fmtWindow).join(", "));

/** "Mon to Fri 06:00 to 22:00 · Sat, Sun closed": days in a row with the same hours are grouped. */
export function summarize(hours: OpeningHours | null): string {
  if (!hours) return "Always open";
  const groups: { days: Weekday[]; text: string }[] = [];
  for (const d of WEEKDAYS) {
    const text = dayText(hours.weekly[d]);
    const last = groups[groups.length - 1];
    if (last && last.text === text) last.days.push(d); else groups.push({ days: [d], text });
  }
  if (groups.length === 1) return groups[0].text === "Closed" ? "Closed every day" : `Every day ${groups[0].text}`;
  return groups.map((g) => {
    const label = g.days.length === 1 ? DAY_SHORT[g.days[0]]
      : g.days.length === 2 ? `${DAY_SHORT[g.days[0]]}, ${DAY_SHORT[g.days[1]]}`
      : `${DAY_SHORT[g.days[0]]} to ${DAY_SHORT[g.days[g.days.length - 1]]}`;
    return `${label} ${g.text === "Closed" ? "closed" : g.text}`;
  }).join(" · ");
}

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const weekdayOf = (d: Date): Weekday => WEEKDAYS[(d.getDay() + 6) % 7];

/** Openings on a calendar date: a holiday or special day wins over the weekly hours. */
export function windowsOn(hours: OpeningHours, date: Date): { windows: HoursWindow[]; exception?: HoursException } {
  const key = isoDate(date);
  const exception = hours.exceptions.find((e) => e.from <= key && key <= (e.to || e.from));
  return exception ? { windows: exception.windows, exception } : { windows: hours.weekly[weekdayOf(date)] };
}

export interface HoursStatus { open: boolean; text: string }
/** "Open now, closes 22:00" / "Closed, opens tomorrow 05:30". Uses this device's clock until locations carry a time zone. */
export function statusAt(hours: OpeningHours | null, now: Date): HoursStatus {
  if (!hours) return { open: true, text: "Always open" };
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const day = (offset: number) => { const d = new Date(now); d.setDate(d.getDate() + offset); return d; };
  for (const w of windowsOn(hours, day(-1)).windows) {
    const s = span(w); if (s && s[1] > 1440 && nowMin < s[1] - 1440) return { open: true, text: `Open now, closes ${w.close}` };
  }
  for (const w of windowsOn(hours, day(0)).windows) {
    const s = span(w); if (!s) continue;
    if (windowKind(w) === "full") return { open: true, text: "Open now, 24 hours today" };
    if (nowMin >= s[0] && nowMin < s[1]) return { open: true, text: `Open now, closes ${s[1] > 1440 ? "tomorrow " : ""}${w.close}` };
  }
  for (let offset = 0; offset < 8; offset++) {
    const d = day(offset);
    const starts = windowsOn(hours, d).windows.map((w) => toMinutes(w.open) ?? 9999).filter((m) => offset > 0 || m > nowMin).sort((a, b) => a - b);
    if (starts.length) return { open: false, text: `Closed, opens ${offset === 0 ? "" : offset === 1 ? "tomorrow " : `${DAY_SHORT[weekdayOf(d)]} `}${fromMinutes(starts[0])}` };
  }
  return { open: false, text: "Closed, no opening in the next week" };
}
