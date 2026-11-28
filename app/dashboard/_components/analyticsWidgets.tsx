"use client";
import { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { Spin } from "antd";
import { Card, Empty, ink } from "@/components/ui/kit";
import { HeroArea, LabeledBars, MixRing, StackedColumns, Waffle } from "./charts";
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


function DayAtAGlance({ ctx }: { ctx: WidgetContext }) {
  const date = nextWorkDay(ctx);
  const jobs = useDayJobs(date);
  const team = ctx.extras.team, vehicles = ctx.extras.vehicles;
  const shell = (body: React.ReactNode) => (
    <section className="kit-pad dash-hero relative flex min-w-0 flex-col overflow-hidden text-white"
      style={{ background: "radial-gradient(120% 140% at 100% 0%, #17573B 0%, #0E3A27 42%, #0A2A1C 100%)" }}>
      {body}
    </section>
  );
  if (!date) return shell(<p className="m-0 text-sm text-white/80">No upcoming day has jobs yet.</p>);
  if (jobs === undefined || team === undefined || vehicles === undefined) return shell(<div className="flex justify-center py-12"><Spin size="small" /></div>);
  if (!jobs || !team || !vehicles) return shell(<p className="m-0 text-sm text-white/80">Some of this day&apos;s data could not be loaded. Reload the page to try again.</p>);
  const d = dayjs(date);
  const weekday = WEEK[(d.day() + 6) % 7];
  const drivers = team.filter((m) => m.role_type === "driver" && m.status === "active");
  const available = drivers.filter((m) => worksOn(m, weekday).works).length;
  const counts = Array.from({ length: 24 }, () => 0);
  jobs.forEach((j) => { const h = hourOf(j); if (h != null) counts[h] += 1; });
  const timed = counts.reduce((a, b) => a + b, 0);
  const peak = counts.indexOf(Math.max(...counts));
  let rush = 0, rushSum = -1;
  for (let h = 0; h <= 21; h++) { const s = counts[h] + counts[h + 1] + counts[h + 2]; if (s > rushSum) { rushSum = s; rush = h; } }
  const seats = vehicles.reduce((s, v) => s + seatsOf(v).seats, 0);
  const hh = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;
  const perDriver = available ? Math.round((jobs.length / available) * 10) / 10 : null;
  const stats = [
    { k: "Drivers available", v: `${available}`, n: `of ${drivers.length} active` },
    { k: "Jobs per driver", v: perDriver == null ? "–" : `${perDriver}`, n: "if shared evenly" },
    { k: "Busiest hour", v: hh(peak), n: `${counts[peak]} jobs start` },
    { k: "Rush hours", v: `${hh(rush).slice(0, 2)}–${hh(rush + 3).slice(0, 2)}`, n: timed ? `${Math.round((rushSum / timed) * 100)}% of the day` : "" },
    { k: "Fleet", v: `${seats}`, n: `seats in ${vehicles.length} vehicles` },
  ];
  return shell(
    <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FE3B6]">
          <span className="inline-block h-1.5 w-1.5 bg-[#8FE3B6]" aria-hidden="true" />Next day with work · {d.format("dddd, MMM D")}
        </div>
        <div className="mt-3 flex items-baseline gap-3">
          <span className="dash-num text-[56px] font-semibold leading-none">{jobs.length.toLocaleString()}</span>
          <span className="text-lg text-white/75">jobs planned</span>
        </div>
        <p className="m-0 mt-2 max-w-[52ch] text-[14px] leading-relaxed text-white/70">
          {perDriver != null ? <>{available} drivers can work that day, about <span className="font-medium text-white">{perDriver} jobs each</span>. </> : null}
          {rushSum > 0 && timed > 0 && <>The {hh(rush)} to {hh(rush + 3)} window holds <span className="font-medium text-white">{rushSum} jobs, {Math.round((rushSum / timed) * 100)}% of the day</span>.</>}
        </p>
      </div>
      <div className="flex min-w-0 flex-col justify-end">
        <div className="mb-1 flex items-center justify-between text-[12px] text-white/60">
          <span>Jobs starting each hour</span><span className="dash-num">peak {counts[peak]} at {hh(peak)}</span>
        </div>
        <HeroArea values={counts} labels={counts.map((_, h) => (h % 6 === 0 ? String(h).padStart(2, "0") : ""))} height={170} />
      </div>
      <div className="col-span-full grid grid-cols-2 gap-y-5 border-t border-white/12 pt-5 sm:grid-cols-5">
          {stats.map((s, i) => (
            <div key={s.k} className={`min-w-0 pr-4 ${i ? "sm:border-l sm:border-white/12 sm:pl-5" : ""}`}>
              <div className="text-[11px] uppercase tracking-[0.08em] text-white/55">{s.k}</div>
              <div className="dash-num mt-1.5 text-[28px] font-semibold leading-none">{s.v}</div>
              <div className="mt-1.5 text-[12px] text-white/60">{s.n}</div>
            </div>
          ))}
        </div>
    </div>
  );
}

export const ANALYTICS_WIDGETS: WidgetDefinition[] = [
  {
    id: "day-at-a-glance", title: "Next day at a glance", size: "full", needs: ["team", "vehicles"],
    about: { source: "The jobs of the next day with work, the team's working hours and the vehicles list.", how: "Jobs is the count for that day. Drivers available counts active drivers whose working hours include that weekday; jobs per driver divides one by the other. Seats follow the same rule as route planning.", note: "Available drivers are those who can work, not those already booked." },
    description: "One dark summary card: tomorrow's jobs, available drivers, jobs per driver, the rush hours and fleet seats, with the day's demand curve.",
    render: (ctx) => <DayAtAGlance ctx={ctx} />,
  },
  {
    id: "demand-by-hour", title: "Demand by hour", size: "full",
    about: { source: "The jobs list for the next day that has work, the same jobs the Jobs tab shows.", how: "Each job is counted in the hour its time window starts, split by job type. The two largest types get their own colour; the rest are grouped as Other.", note: "Jobs without a start time are left out of the chart and counted underneath." },
    description: "Jobs starting each hour on the next day with work, split by job type.",
    render: (ctx) => {
      const date = nextWorkDay(ctx);
      return (
        <Card kicker={date ? dayjs(date).format("dddd, MMM D") : "Next day with jobs"} title="Demand by hour and job type" link={{ label: "Open jobs", onClick: ctx.go("/plan", "jobs") }}>
          <DayBody date={date}>{(jobs) => {
            const types = new Map<string, number>();
            jobs.forEach((j) => types.set(String(j.job_type || "other"), (types.get(String(j.job_type || "other")) || 0) + 1));
            const top = [...types.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
            const keys = [...top, ...(types.size > top.length ? ["__other"] : [])];
            const grid = keys.map(() => Array.from({ length: 24 }, () => 0)); let untimed = 0;
            jobs.forEach((j) => {
              const h = hourOf(j); if (h == null) { untimed += 1; return; }
              const k = top.includes(String(j.job_type || "other")) ? String(j.job_type || "other") : "__other";
              grid[keys.indexOf(k)][h] += 1;
            });
            const hh = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;
            return (
              <>
                <StackedColumns valueLabel="jobs"
                  series={keys.map((k, i) => ({ label: k === "__other" ? "Other" : (JOB_TYPE_LABEL[k] ?? typeName(k)), color: k === "__other" ? OTHER : CATEGORY[i], values: grid[i] }))}
                  labels={Array.from({ length: 24 }, (_, h) => (h % 3 === 0 ? String(h).padStart(2, "0") : ""))}
                  titles={Array.from({ length: 24 }, (_, h) => `${hh(h)} to ${hh(h + 1)}`)} />
                {untimed > 0 && <p className="m-0 mt-2 text-xs" style={{ color: ink.muted }}>{untimed} jobs have no start time and are not in the chart.</p>}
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
