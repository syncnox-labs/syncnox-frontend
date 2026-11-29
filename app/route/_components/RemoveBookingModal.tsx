"use client";

import { Button, Modal } from "antd";
import dayjs from "dayjs";
import { Trash2, ArrowRight, ArrowLeft, RotateCcw, UserRound, AlertTriangle, Check, Info } from "lucide-react";
import DialogTitle from "@/components/ui/DialogTitle";

export interface RemovalStop { time?: string | null; place?: string | null }
export interface RemovalLeg {
  jobId: number;
  /** "Outbound" or "Return" for a round-trip booking; null for any other job. */
  direction: "Outbound" | "Return" | null;
  /** Who drives it now; null when that leg is not on any trip of this plan. */
  driverName: string | null;
  pickup?: RemovalStop;
  dropoff?: RemovalStop;
  /** Visits on that driver's trip now, and after this job leaves it. */
  tripStopsBefore?: number;
  tripStopsAfter?: number;
  /** Job status: draft, assigned, in_transit, completed, failed... */
  status?: string | null;
  /** The leg the dispatcher clicked; it is always removed. */
  current: boolean;
}

const STARTED: Record<string, string> = {
  in_transit: "The passenger is already on board.", in_progress: "This trip is under way.",
  completed: "This trip is already done.", failed: "This trip was already recorded as a no-show.",
};

/**
 * Removing a job from a plan, designed around what a dispatcher actually has to decide:
 * 1. What exactly leaves the plan: each trip of the booking as a card (pickup and drop-off, times, driver).
 *    The clicked trip is always removed (the server removes it alone or with its partner); the other trip of a
 *    round-trip booking is an opt-in switch, so the less destructive result is the default.
 * 2. What that does: the driver's trip shrinks (stops before and after), the job waits in Unassigned, drivers who
 *    already have the plan keep seeing it until it is shared again, and a trip already under way is flagged.
 * 3. One red button that names the result, plus the Undo reassurance.
 */
export default function RemoveBookingModal({ open, passenger, legs, both, removing, planShared, onBothChange, onCancel, onConfirm }: {
  open: boolean;
  passenger: string | null;
  legs: RemovalLeg[];
  both: boolean;
  removing: boolean;
  /** Drivers already received this plan at least once. */
  planShared: boolean;
  onBothChange: (both: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const current = legs.find(leg => leg.current) ?? legs[0];
  const other = legs.find(leg => !leg.current);
  const removed = [current, ...(other && both ? [other] : [])].filter(Boolean) as RemovalLeg[];
  const n = removed.length;
  const started = removed.filter(leg => leg.status && STARTED[String(leg.status).toLowerCase()]);
  const fmt = (t?: string | null) => (t && dayjs(t).isValid() ? dayjs(t).format("h:mm A") : "—");
  const day = current?.pickup?.time && dayjs(current.pickup.time).isValid() ? dayjs(current.pickup.time).format("ddd, MMM D") : null;
  const word = (leg?: RemovalLeg) => leg?.direction ? leg.direction.toLowerCase() : "this";

  const card = (leg: RemovalLeg, goes: boolean, control: React.ReactNode) => {
    const Dir = leg.direction === "Return" ? ArrowLeft : ArrowRight;
    return <div className={`border transition-colors ${goes ? "border-[#E8B4AF] bg-[#FDF5F4]" : "border-[#D5DCD8] bg-white"}`}>
      <div className="flex items-center gap-2 border-b border-inherit px-3.5 py-2.5" style={{ borderColor: goes ? "#F1D3CF" : "#E3E8E5" }}>
        {leg.direction && <Dir size={16} aria-hidden="true" className="shrink-0 text-[#4A5750]" />}
        <span className="text-[14px] font-medium text-[#12211A]">{leg.direction ? `${leg.direction} trip` : "This job"}</span>
        <span className="text-[12.5px] text-[#626E67] tabular-nums">Job #{leg.jobId}</span>
        <span className="ml-auto">{control}</span>
      </div>
      <div className={`px-3.5 py-2.5 ${goes ? "text-[#7A2E26]" : ""}`}>
        {/* Pickup to drop-off, the way the stop card shows a journey */}
        <ol className="m-0 list-none p-0">
          {([["Pickup", leg.pickup], ["Drop-off", leg.dropoff]] as const).map(([label, stop], i) => (
            <li key={label} className="relative flex items-start gap-3 pb-1.5 last:pb-0">
              <span aria-hidden="true" className={`relative z-10 mt-1.5 h-2 w-2 shrink-0 rounded-full border-[1.5px] border-[#4A5750] ${i === 0 ? "bg-[#4A5750]" : "bg-white"}`} />
              {i === 0 && <span aria-hidden="true" className="absolute left-[3.5px] top-3.5 bottom-0 w-px bg-[#C4CCC7]" />}
              <span className="w-[62px] shrink-0 text-[13px] font-medium text-[#12211A] tabular-nums">{fmt(stop?.time)}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-[#4A5750]" title={stop?.place ?? undefined}>{stop?.place || `${label} place not set`}</span>
            </li>
          ))}
        </ol>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px] text-[#4A5750]">
          <span className="inline-flex items-center gap-1"><UserRound size={14} aria-hidden="true" />{leg.driverName ?? "Not on a trip in this plan"}</span>
          {leg.driverName && leg.tripStopsBefore != null && (goes
            ? <span className="tabular-nums">{leg.tripStopsBefore} stops → {leg.tripStopsAfter} after removal</span>
            : <span className="tabular-nums">{leg.tripStopsBefore} stops, unchanged</span>)}
        </div>
      </div>
    </div>;
  };

  return <Modal open={open} width={560} centered rootClassName="lang" destroyOnHidden
    maskClosable={!removing} closable={!removing} onCancel={() => { if (!removing) onCancel(); }}
    title={<DialogTitle tone="danger" icon={<Trash2 />}
      title={other ? "Remove a trip from this booking" : "Remove this job from the plan"}
      subtitle={[passenger, other ? "Round-trip booking" : null, day].filter(Boolean).join(" · ") || undefined} />}
    footer={<div className="flex items-center justify-end gap-2">
      <Button onClick={onCancel} disabled={removing}>Cancel</Button>
      <Button type="primary" danger loading={removing} onClick={onConfirm}>
        {n === 2 ? "Remove both trips" : other ? `Remove ${word(current)} trip` : "Remove job"}
      </Button>
    </div>}>
    <div className="flex flex-col gap-2.5 pt-2">
      {current && card(current, true,
        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#C9372C]"><Check size={13} aria-hidden="true" />Will be removed</span>)}
      {other && card(other, both,
        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-[#12211A]">
          Remove too
          <button type="button" role="switch" aria-checked={both} aria-label={`Also remove the ${word(other)} trip`} onClick={() => onBothChange(!both)}
            className={`relative h-5 w-9 shrink-0 cursor-pointer border-0 p-0 transition-colors ${both ? "bg-[#C9372C]" : "bg-[#C4CCC7]"}`}>
            <span className={`absolute top-0.5 h-4 w-4 bg-white transition-[left] ${both ? "left-[18px]" : "left-0.5"}`} />
          </button>
        </label>)}

      {/* Consequences, only the ones that apply */}
      <ul className="m-0 mt-1 flex list-none flex-col gap-1.5 p-0 text-[12.5px] text-[#4A5750]">
        {started.map(leg => <li key={leg.jobId} className="flex items-start gap-2 border-l-2 border-[#B38600] bg-[#FFF8E6] px-2.5 py-1.5 text-[#12211A]">
          <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-[#B38600]" />
          <span>{STARTED[String(leg.status).toLowerCase()]} Removing the {word(leg)} trip changes what the driver has already started.</span>
        </li>)}
        <li className="flex items-start gap-2"><Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{n === 2 ? "Both jobs wait" : "The job waits"} in <span className="font-medium text-[#12211A]">Unassigned</span> until you plan {n === 2 ? "them" : "it"} again{other && !both ? `; the ${word(other)} trip stays with ${other.driverName ?? "its driver"}` : ""}.</span></li>
        {planShared && <li className="flex items-start gap-2"><Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Drivers keep seeing {n === 2 ? "these trips" : "this trip"} in their app until you share the plan again.</span></li>}
        <li className="flex items-start gap-2"><RotateCcw size={14} aria-hidden="true" className="mt-0.5 shrink-0" /><span>Undo at the top of the plan brings it back.</span></li>
      </ul>
    </div>
  </Modal>;
}
