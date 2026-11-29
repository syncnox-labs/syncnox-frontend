"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Typography, Button, Spin, message, Flex, DatePicker, Select } from "antd";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import { ScheduleTimeline } from "@/components/Schedule";
import { fetchDriverSchedule } from "@/apis/schedule.api";
import {
  ResourceSchedule,
  SCHEDULE_STATUS_COLORS,
} from "@/types/schedule.type";
import dayjs, { Dayjs } from "dayjs";
import { useRouteStore } from "@/store/routes.store";
import { planActionsClassName, scheduleTitleClassName, scheduleToolbarClassName } from "./planStyles";

const { Title } = Typography;

const INTERVAL_OPTIONS = [
  { value: 5, label: "5 min" },
  { value: 10, label: "10 min" },
  { value: 15, label: "15 min" },
  { value: 20, label: "20 min" },
  { value: 25, label: "25 min" },
  { value: 30, label: "30 min" },
  { value: 60, label: "60 min" },
];

// How many days the timeline shows side by side. Several days run as one clock (00:00 to 23:59, then the next day),
// so overnight routes read as one unbroken bar instead of being cut at midnight.
const SPAN_OPTIONS = [
  { value: 1, label: "1 day" },
  { value: 2, label: "2 days, continuous" },
  { value: 3, label: "3 days, continuous" },
  { value: 7, label: "7 days, continuous" },
];
const SPAN_KEY = "syncnox.schedule.span-days";

/** One driver can come back from several days; keep one row per driver and each block once. */
function mergeDays(days: ResourceSchedule[][]): ResourceSchedule[] {
  const rows = new Map<number, ResourceSchedule>();
  const seen = new Set<string>();
  for (const resources of days) {
    for (const resource of resources) {
      const row = rows.get(resource.resource_id) ?? { ...resource, blocks: [] };
      rows.set(resource.resource_id, row);
      for (const block of resource.blocks ?? []) {
        const key = `${resource.resource_id}|${block.id}|${block.start_time}`;
        if (seen.has(key)) continue;
        seen.add(key);
        row.blocks.push(block);
      }
    }
  }
  return [...rows.values()];
}

export default function ScheduleView() {
  const [selectedDate, setSelectedDate] = useState<Dayjs>(dayjs());
  const [resources, setResources] = useState<ResourceSchedule[]>([]);
  const [loading, setLoading] = useState(false);
  const [intervalMinutes, setIntervalMinutes] = useState(30);
  const [spanDays, setSpanDays] = useState(1);
  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(SPAN_KEY));
      if (SPAN_OPTIONS.some((option) => option.value === stored)) setSpanDays(stored);
    } catch { /* storage unavailable: keep one day */ }
  }, []);
  const changeSpan = (value: number) => {
    setSpanDays(value);
    try { localStorage.setItem(SPAN_KEY, String(value)); } catch { /* not remembered, still works */ }
  };

  // Only the latest request may fill the screen, so a slow answer for an earlier date never overwrites a newer one.
  const latest = useRef(0);
  const loadSchedule = useCallback(async (date: Dayjs, days: number) => {
    const ticket = ++latest.current;
    setLoading(true);
    try {
      const dates = Array.from({ length: days }, (_, offset) => date.add(offset, "day").format("YYYY-MM-DD"));
      // The API returns trips by plan date. Yesterday's overnight trips still run after midnight, so fetch
      // the day before too and keep only what is still going when the chosen day starts.
      const dayStart = date.startOf("day");
      const [before, ...responses] = await Promise.all([
        // The extra day is a bonus: if it fails, the chosen days still show.
        fetchDriverSchedule(date.subtract(1, "day").format("YYYY-MM-DD")).catch(() => ({ resources: [] as ResourceSchedule[] })),
        ...dates.map((day) => fetchDriverSchedule(day)),
      ]);
      if (ticket !== latest.current) return;
      const spill = (before.resources ?? []).map((resource) => ({
        ...resource,
        blocks: (resource.blocks ?? []).filter((block) => dayjs(block.end_time).isAfter(dayStart)),
      }));
      setResources(mergeDays([...responses.map((response) => response.resources ?? []), spill]));
    } catch (error) {
      if (ticket !== latest.current) return;
      console.error("Failed to fetch schedule:", error);
      message.error("Failed to load schedule data");
      setResources([]);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSchedule(selectedDate, spanDays);
  }, [selectedDate, spanDays, loadSchedule]);

  // When the chosen day has no trips, point to the nearest day that has a plan.
  const { routes: plans, initializeRoutes } = useRouteStore();
  useEffect(() => { void initializeRoutes(); }, [initializeRoutes]);
  const dayKey = selectedDate.format("YYYY-MM-DD");
  const emptyDay = !loading && !resources.some((resource) => (resource.blocks ?? []).length > 0);
  const planDays = [...new Set(plans.map((plan) => String(plan.scheduled_date ?? "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d !== dayKey))].sort();
  const nearestPlanDay = planDays.find((d) => d > dayKey) ?? planDays.at(-1);

  // Trips that run past midnight stay on this day's plan, so the axis grows past 24:00 instead of cutting them off.
  const dayEndHour = Math.min(spanDays * 24 + 24, Math.max(spanDays * 24, ...resources.flatMap((resource) => (resource.blocks ?? []).map((block) => {
    const end = dayjs(block.end_time);
    return end.isValid() ? Math.ceil(end.diff(selectedDate.startOf("day"), "minute") / 60) : spanDays * 24;
  }))));

  const goToPreviousDay = () => {
    setSelectedDate((prev) => prev.subtract(1, "day"));
  };

  const goToNextDay = () => {
    setSelectedDate((prev) => prev.add(1, "day"));
  };

  return (
    <div className="flex flex-col h-full min-h-[360px] min-w-0">
      <Flex justify="space-between" align="center" wrap className={scheduleToolbarClassName}>
        <Flex wrap gap={12} align="center">
          <Title level={4} className={scheduleTitleClassName}>
            Driver Schedule
          </Title>
          <Flex wrap gap={8} align="center">
            {Object.entries(SCHEDULE_STATUS_COLORS).map(([status, color]) => (
              <Flex key={status} align="center" gap={4}>
                <div
                  style={{
                    width: "10px",
                    height: "10px",
                    backgroundColor: color,
                    borderRadius: "2px",
                  }}
                />
                <span
                  style={{
                    fontSize: "12px",
                    color: "#666",
                    textTransform: "capitalize",
                  }}
                >
                  {status.replace("_", " ")}
                </span>
              </Flex>
            ))}
          </Flex>
        </Flex>

        <Flex wrap gap={8} align="center" className={planActionsClassName}>
          <Select
            value={spanDays}
            onChange={changeSpan}
            options={SPAN_OPTIONS}
            aria-label="Days shown"
            title="Show several days as one continuous clock, for overnight routes"
            style={{ width: 170 }}
          />
          <Select
            value={intervalMinutes}
            onChange={setIntervalMinutes}
            options={INTERVAL_OPTIONS}
            style={{ width: 100 }}
          />
          <Button icon={<LeftOutlined />} onClick={goToPreviousDay} aria-label="Previous day" title="Previous day" />
          <DatePicker
            value={selectedDate}
            onChange={(date) => date && setSelectedDate(date)}
            format="ddd, MMM D"
            allowClear={false}
            style={{ width: "150px" }}
          />
          <Button icon={<RightOutlined />} onClick={goToNextDay} aria-label="Next day" title="Next day" />
        </Flex>
      </Flex>

      {emptyDay && (
        <div role="status" className="lang mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border border-[#E3E8E5] bg-[#F8FAF9] px-3 py-2 text-[13px] text-[#4A5750]">
          <span>No trips on {selectedDate.format("ddd, MMM D")}{spanDays > 1 && ` to ${selectedDate.add(spanDays - 1, "day").format("ddd, MMM D")}`}.</span>
          {nearestPlanDay && <>
            <span>Next day with a plan:</span>
            <button type="button" onClick={() => setSelectedDate(dayjs(nearestPlanDay))}
              className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-medium text-[#0B5D3B] underline underline-offset-2 hover:text-[#003220]">
              {dayjs(nearestPlanDay).format("ddd, MMM D")}
            </button>
          </>}
        </div>
      )}
      <div className="flex-1 min-h-0 mt-2 relative">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/50 z-10">
            <Spin />
          </div>
        )}
        <ScheduleTimeline
          resources={resources}
          dayStartHour={0}
          dayEndHour={dayEndHour}
          day={dayKey}
          loading={loading}
          intervalMinutes={intervalMinutes}
        />
      </div>
    </div>
  );
}
