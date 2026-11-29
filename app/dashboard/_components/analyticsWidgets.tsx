"use client";
import { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { Spin } from "antd";
import { Card, Empty, ink } from "@/components/ui/kit";
import { LabeledBars, MixRing, PeakArea, Waffle } from "./charts";
import { fetchJobs } from "@/apis/jobs.api";
import { TYPE_DEFAULT_SEATS } from "@/app/vehicle/_components/VehicleLoadEditor";
import type { Job } from "@/types/job.type";
import type { Team } from "@/types/team.type";
import type { Vehicle } from "@/types/vehicle.type";
import type { WidgetContext, WidgetDefinition } from "./widgets";

/**
 * Analytics widgets: fleet capacity, driver availability by weekday, demand by hour and job mix
 * for the next day with work. Every figure is computed from lists the app already loads; nothing is estimated.
 *
 * Categorical palette, fixed order, validated with the dataviz checker (lightness, chroma, colour-blind
 * separation, contrast on white): green, blue, orange, purple. A fifth group folds into "Other" (gray).
 */
dayjs.extend(customParseFormat);

const CATEGORY = ["#1E8A5C", "#3E6FB8", "#B0652B", "#7B5BA6"];
const OTHER = "#B3B9C4";

// ── Shared: the jobs of the next day that has work (one fetch, shared by two widgets) ─────────────────────
const nextDayJobs = new Map<string, Promise<Job[]>>();
function loadDay(date: string) {
  if (!nextDayJobs.has(date)) {
    nextDayJobs.set(date, (async () => {
      const all: Job[] = [], limit = 1000;
      for (;;) { const page = await fetchJobs({ date, skip: all.length, limit }); all.push(...page); if (page.length < limit) return all; }
    })());
  }
  return nextDayJobs.get(date)!;
}
/** The server sends upcoming days as "Nov 30" (no year); ISO dates are accepted too. Dates in early January roll into next year. */
function isoOf(raw: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const parsed = dayjs(`${raw} ${dayjs().year()}`, "MMM D YYYY");
  if (!parsed.isValid()) return null;
  return (parsed.isBefore(dayjs().subtract(60, "day")) ? parsed.add(1, "year") : parsed).format("YYYY-MM-DD");
}
function nextWorkDay(ctx: WidgetContext) {
  const today = dayjs().format("YYYY-MM-DD");
  return ctx.data.upcoming.filter((u) => u.jobs > 0).map((u) => isoOf(String(u.date))).filter((d): d is string => !!d && d >= today).sort()[0] ?? null;
}
function useDayJobs(date: string | null) {
  const [state, setState] = useState<{ date: string | null; jobs: Job[] | null | undefined }>({ date: null, jobs: undefined });
  useEffect(() => {
    if (!date) return;
    let live = true;
    loadDay(date).then((jobs) => live && setState({ date, jobs })).catch(() => live && setState({ date, jobs: null }));
    return () => { live = false; };
  }, [date]);
  return state.date === date ? state.jobs : undefined;
}
function DayBody({ date, children }: { date: string | null; children: (jobs: Job[]) => React.ReactNode }) {
  const jobs = useDayJobs(date);
  if (!date) return <Empty>No upcoming day has jobs yet.</Empty>;
  if (jobs === undefined) return <div className="flex justify-center py-10"><Spin size="small" /></div>;
  if (jobs === null) return <Empty>Could not load the jobs for {dayjs(date).format("MMM D")}. Reload the page to try again.</Empty>;
  if (jobs.length === 0) return <Empty>No jobs on {dayjs(date).format("dddd, MMM D")}.</Empty>;
  return <>{children(jobs)}</>;
}

/** Hour a job starts, from "07:00", "7:00 AM" or an ISO date-time; null when the job has no time. */
function hourOf(job: Job): number | null {
  const raw = String(job.time_window_start ?? (job as { custom_fields?: Record<string, unknown> }).custom_fields?.start_hour ?? "").trim();
  if (!raw) return null;
  if (/T\d{2}:/.test(raw)) { const d = dayjs(raw); return d.isValid() ? d.hour() : null; }
  const m = /^(\d{1,2}):(\d{2})(?:\s*([AaPp])[Mm])?/.exec(raw);
  if (!m) return null;
  let h = Number(m[1]) % 24;
  if (m[3]) h = (h % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  return h;
}
const JOB_TYPE_LABEL: Record<string, string> = { one_way: "One way", round_trip: "Round trip", return_only: "Return only", pickup: "Pickup", delivery: "Delivery", service: "Service", transport: "Transport" };

// ── Fleet: seats per vehicle (the same rule route planning uses) ─────────────────────────────────────────
function seatsOf(v: Vehicle): { seats: number; fromType: boolean } {
  for (const c of v.load_constraints ?? []) {
    const t = String(c.constraint_type).toLowerCase(), l = String(c.label ?? "").toLowerCase(), u = String(c.unit ?? "").toLowerCase();
    if ((["capacity", "seats", "passengers", "item_count"].includes(t) || /seat|passenger/.test(l + u)) && Number(c.max_value) > 0) return { seats: Number(c.max_value), fromType: false };
  }
  return { seats: TYPE_DEFAULT_SEATS[String(v.type ?? "").toLowerCase()] ?? 4, fromType: true };
}
const typeName = (t: string | null) => (t ? t.split("_").join(" ").replace(/^\w/, (c) => c.toUpperCase()) : "Not set");

// ── Drivers: who works which weekday ─────────────────────────────────────────────────────────────────────
const WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
function worksOn(member: Team, day: (typeof WEEK)[number]) {
  const plan = member.day_schedules as Record<string, { enabled?: boolean; start_time?: string | null; end_time?: string | null }> | null | undefined;
  if (!plan || !Object.keys(plan).length) return { works: true, start: member.work_start_time ?? null, end: member.work_end_time ?? null };
  const item = plan[day];
  return item && item.enabled !== false ? { works: true, start: item.start_time ?? null, end: item.end_time ?? null } : { works: false, start: null, end: null };
}

export const ANALYTICS_WIDGETS: WidgetDefinition[] = [
  {
    id: "demand-by-hour", title: "Demand by hour", size: "full",
    about: { source: "The jobs list for the next day that has work, the same jobs the Jobs tab shows.", how: "Each job is counted in the hour its time window starts. The darkest column is the busiest hour.", note: "Jobs without a start time are counted under the chart, not in a column." },
    description: "Jobs per hour on the next day with work, with the busiest hour picked out.",
    render: (ctx) => {
      const date = nextWorkDay(ctx);
      return (
        <Card kicker={date ? dayjs(date).format("dddd, MMM D") : "Next day with jobs"} title="Demand by hour" link={{ label: "Open jobs", onClick: ctx.go("/plan", "jobs") }}>
          <DayBody date={date}>{(jobs) => {
            const counts = Array.from({ length: 24 }, () => 0); let untimed = 0;
            jobs.forEach((j) => { const h = hourOf(j); if (h == null) untimed += 1; else counts[h] += 1; });
            const peak = counts.indexOf(Math.max(...counts));
            const first = counts.findIndex((c) => c > 0), last = 23 - [...counts].reverse().findIndex((c) => c > 0);
            const busy = counts.slice(peak, peak + 1)[0];
            // The three busiest hours in a row, a plain answer to "when do we need the most drivers?"
            let bestStart = 0, bestSum = -1;
            for (let h = 0; h <= 21; h++) { const s = counts[h] + counts[h + 1] + counts[h + 2]; if (s > bestSum) { bestSum = s; bestStart = h; } }
            const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
            const tiles = [
              // With no start times at all there is no busiest hour; say so instead of showing 00:00.
              { k: "Busiest hour", v: busy > 0 ? hh(peak) : "–", n: busy > 0 ? `${busy} ${busy === 1 ? "job starts" : "jobs start"}` : "no start times" },
              { k: "Busiest 3 hours", v: bestSum > 0 ? `${hh(bestStart).slice(0, 2)}–${hh((bestStart + 3) % 24).slice(0, 2)}` : "–", n: bestSum > 0 ? `${bestSum} jobs · ${Math.round((bestSum / jobs.length) * 100)}% of the day` : "" },
              { k: "Working span", v: first >= 0 ? `${last + 1 - first} hours` : "–", n: first >= 0 ? `${hh(first)} to ${last === 23 ? "midnight" : hh(last + 1)}` : "" },
              { k: "Jobs", v: jobs.length.toLocaleString(), n: untimed ? `${untimed} without a start time` : "all with a start time" },
            ];
            return (
              <>
                <div className="mb-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                  {tiles.map((t) => (
                    <div key={t.k} className="bg-white px-3.5 py-3">
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em]" style={{ color: ink.muted }}>{t.k}</div>
                      <div className="mt-1 text-[24px] font-semibold leading-tight tabular-nums" style={{ color: ink.text }}>{t.v}</div>
                      <div className="text-xs" style={{ color: ink.subtle }}>{t.n}</div>
                    </div>
                  ))}
                </div>
                <PeakArea valueLabel="jobs" values={counts} band={bestSum > 0 ? [bestStart - 0.45, bestStart + 2.45] : undefined}
                  labels={counts.map((_, h) => (h % 3 === 0 ? String(h).padStart(2, "0") : ""))}
                  titles={counts.map((_, h) => `${hh(h)} to ${hh((h + 1) % 24)}`)} />
              </>
            );
          }}</DayBody>
        </Card>
      );
    },
  },
  {
    id: "job-mix", title: "Job mix", size: "half",
    about: { source: "The jobs list for the next day that has work.", how: "Jobs counted by their type. The four largest types get a colour; the rest are grouped as Other." },
    description: "How the next day's jobs split by type, such as one way and round trip.",
    render: (ctx) => {
      const date = nextWorkDay(ctx);
      return (
        <Card kicker={date ? dayjs(date).format("dddd, MMM D") : "Next day with jobs"} title="Job mix">
          <DayBody date={date}>{(jobs) => {
            const tally = new Map<string, number>();
            jobs.forEach((j) => { const k = String(j.job_type || "other"); tally.set(k, (tally.get(k) || 0) + 1); });
            const sorted = [...tally.entries()].sort((a, b) => b[1] - a[1]);
            const top = sorted.slice(0, 4), rest = sorted.slice(4).reduce((s, [, n]) => s + n, 0);
            const segments = top.map(([k, n], i) => ({ label: JOB_TYPE_LABEL[k] ?? typeName(k), value: n, color: CATEGORY[i] }));
            if (rest) segments.push({ label: "Other", value: rest, color: OTHER });
            return <MixRing totalLabel="jobs" segments={segments} />;
          }}</DayBody>
        </Card>
      );
    },
  },
  {
    id: "driver-availability", title: "Driver availability", size: "half", needs: ["team"],
    about: { source: "The team list, with each driver's working hours from Settings > Team.", how: "For each weekday, active drivers whose working hours include that day. A driver with no day-by-day hours counts every day.", note: "This is who can work, not who is booked." },
    description: "How many active drivers can work on each day of the week.",
    render: (ctx) => (
      <Card kicker="Active drivers per weekday" title="Driver availability" link={{ label: "Open team", onClick: ctx.go("/team", "team") }}>
        {ctx.extras.team === undefined ? <div className="flex justify-center py-10"><Spin size="small" /></div>
          : ctx.extras.team === null ? <Empty>Could not load the team.</Empty> : (() => {
            const drivers = ctx.extras.team.filter((m) => m.role_type === "driver" && m.status === "active");
            if (!drivers.length) return <Empty>No active drivers yet.</Empty>;
            const today = (dayjs().day() + 6) % 7;
            const data = WEEK.map((day, i) => {
              const on = drivers.map((d) => worksOn(d, day)).filter((x) => x.works);
              const starts = on.map((x) => x.start).filter(Boolean).sort() as string[];
              const ends = on.map((x) => x.end).filter(Boolean).sort() as string[];
              return { label: dayjs().day(i + 1).format("ddd"), title: dayjs().day(i + 1).format("dddd"), value: on.length,
                detail: starts.length ? `earliest start ${starts[0].slice(0, 5)}, latest finish ${ends[ends.length - 1]?.slice(0, 5) ?? ""}` : undefined };
            });
            const low = data.reduce((m, d, i) => (d.value < data[m].value ? i : m), 0);
            return (
              <>
                <div className="mb-3 flex items-baseline gap-2">
                  <span className="text-[30px] font-semibold leading-none tabular-nums" style={{ color: ink.text }}>{data[today].value}</span>
                  <span className="text-sm" style={{ color: ink.subtle }}>of {drivers.length} drivers can work today</span>
                </div>
                <LabeledBars valueLabel="drivers" mark={today} markLabel="Today" data={data.map((d, i) => ({ ...d, muted: i >= 5 }))} />
                {data[low].value < drivers.length && <p className="m-0 mt-3 text-sm" style={{ color: ink.subtle }}>Fewest on {data[low].title}: <span className="font-medium" style={{ color: ink.text }}>{data[low].value}</span> drivers.</p>}
              </>
            );
          })()}
      </Card>
    ),
  },
  {
    id: "fleet-capacity", title: "Fleet capacity", size: "half", needs: ["vehicles"],
    about: { source: "The vehicles list from Settings > Vehicles.", how: "Seats per vehicle, as route planning reads them: the seat count you set, otherwise the default for the vehicle type (car 4, van 8, bus 30). Added up by vehicle type.", note: "Vehicles using a type default are counted separately below, because the real seat count may differ." },
    description: "Total seats across the fleet, split by vehicle type.",
    render: (ctx) => (
      <Card kicker="Seats across the fleet" title="Fleet capacity" link={{ label: "Open vehicles", onClick: ctx.go("/vehicle") }}>
        {ctx.extras.vehicles === undefined ? <div className="flex justify-center py-10"><Spin size="small" /></div>
          : ctx.extras.vehicles === null ? <Empty>Could not load vehicles.</Empty> : (() => {
            const vehicles = ctx.extras.vehicles;
            if (!vehicles.length) return <Empty>No vehicles yet.</Empty>;
            const byType = new Map<string, { seats: number; count: number }>(); let guessed = 0, total = 0;
            vehicles.forEach((v) => { const s = seatsOf(v); total += s.seats; if (s.fromType) guessed += 1;
              const k = typeName(v.type); const row = byType.get(k) ?? { seats: 0, count: 0 }; row.seats += s.seats; row.count += 1; byType.set(k, row); });
            const sorted = [...byType.entries()].sort((a, b) => b[1].seats - a[1].seats);
            const top = sorted.slice(0, 4), rest = sorted.slice(4);
            const segments = top.map(([k, r], i) => ({ label: `${k} · ${r.count}`, value: r.seats, color: CATEGORY[i] }));
            if (rest.length) segments.push({ label: `Other · ${rest.reduce((s, [, r]) => s + r.count, 0)}`, value: rest.reduce((s, [, r]) => s + r.seats, 0), color: OTHER });
            return (
              <>
                <div className="mb-4 flex items-baseline gap-2">
                  <span className="text-[30px] font-semibold leading-none tabular-nums" style={{ color: ink.text }}>{total.toLocaleString()}</span>
                  <span className="text-sm" style={{ color: ink.subtle }}>seats in {vehicles.length} vehicles · {Math.round(total / vehicles.length)} on average</span>
                </div>
                <Waffle unit="seats" groups={segments.map((g) => ({ label: g.label.split(" · ")[0], value: g.value, color: g.color, note: `${g.label.split(" · ")[1]} vehicles` }))}
                  caption={guessed > 0 ? `${guessed} ${guessed === 1 ? "vehicle has" : "vehicles have"} no seat count, so the type default is used.` : undefined} />
              </>
            );
          })()}
      </Card>
    ),
  },
];
