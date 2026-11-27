"use client";

import { Button, Modal } from "antd";
import dayjs from "dayjs";
import { Trash2, ArrowRight, ArrowLeft, RotateCcw, UserRound } from "lucide-react";
import DialogTitle from "@/components/ui/DialogTitle";

export interface RemovalLeg {
  jobId: number;
  /** "Outbound" or "Return". */
  direction: "Outbound" | "Return" | null;
  /** Who drives it now; null when that leg is not on any trip of this plan. */
  driverName: string | null;
  /** First stop time of this leg on its trip. */
  time?: string | null;
  /** The leg the dispatcher clicked. */
  current: boolean;
}

/**
 * Remove a job from the plan. For a round-trip booking the dispatcher chooses this leg only, or both legs.
 * The choices are cards, as in the re-optimize dialog; the button says exactly how many jobs go.
 */
export default function RemoveBookingModal({ open, passenger, legs, both, removing, onBothChange, onCancel, onConfirm }: {
  open: boolean;
  passenger: string | null;
  legs: RemovalLeg[];
  both: boolean;
  removing: boolean;
  onBothChange: (both: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const current = legs.find(leg => leg.current) ?? legs[0];
  const other = legs.find(leg => !leg.current);
  const roundTrip = Boolean(other);
  const count = roundTrip && both ? 2 : 1;
  const legLine = (leg: RemovalLeg) => {
    const Icon = leg.direction === "Return" ? ArrowLeft : leg.direction ? ArrowRight : null;
    const when = leg.time && dayjs(leg.time).isValid() ? dayjs(leg.time).format("ddd h:mm A") : null;
    return <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px] text-[#4A5750] tabular-nums">
      <span className="inline-flex items-center gap-1">{Icon && <Icon size={14} aria-hidden="true" />}{leg.direction ? `${leg.direction} · ` : ""}Job #{leg.jobId}</span>
      <span className="inline-flex items-center gap-1"><UserRound size={14} aria-hidden="true" />{leg.driverName ?? "Not on a trip yet"}</span>
      {when && <span>{when}</span>}
    </span>;
  };

  return <Modal open={open} width={540} centered rootClassName="lang" destroyOnHidden
    maskClosable={!removing} closable={!removing} onCancel={() => { if (!removing) onCancel(); }}
    title={<DialogTitle tone="danger" icon={<Trash2 />}
      title={roundTrip ? "Remove this booking from the plan?" : "Remove this job from the plan?"}
      subtitle={passenger ? <>Passenger <span className="font-medium text-[#12211A]">{passenger}</span>{roundTrip ? " · round trip, 2 jobs" : ""}</> : roundTrip ? "Round trip, 2 jobs" : undefined} />}
    footer={<div className="flex items-center justify-end gap-2">
      <Button onClick={onCancel} disabled={removing}>Cancel</Button>
      <Button type="primary" danger loading={removing} onClick={onConfirm}>{count === 2 ? "Remove both trips" : roundTrip ? `Remove the ${(current.direction ?? "this").toLowerCase()} trip` : "Remove job"}</Button>
    </div>}>
    <div className="flex flex-col gap-3 pt-2">
      {roundTrip ? (
        <div role="radiogroup" aria-label="What to remove" className="flex flex-col gap-2">
          {([
            [false, `Only the ${(current.direction ?? "this").toLowerCase()} trip`, `The ${(other!.direction ?? "other").toLowerCase()} trip stays planned.`, [current]],
            [true, "Both trips", "Outbound and return are both taken off the plan.", legs],
          ] as const).map(([option, title, hint, shown]) => {
            const on = both === option;
            return <button key={String(option)} type="button" role="radio" aria-checked={on} onClick={() => onBothChange(option)}
              className={`flex items-start gap-3 border px-3.5 py-3 text-left cursor-pointer transition-colors ${on ? "border-[#C9372C] bg-[#FDF3F2] shadow-[inset_3px_0_0_#C9372C]" : "border-[#D5DCD8] bg-white hover:border-[#9AA59F]"}`}>
              <span aria-hidden="true" className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? "border-[#C9372C]" : "border-[#9AA59F]"}`}>
                {on && <span className="h-2 w-2 rounded-full bg-[#C9372C]" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[14px] font-medium text-[#12211A]">{title}</span>
                {shown.map(leg => <span key={leg.jobId}>{legLine(leg)}</span>)}
                <span className="text-[12px] text-[#626E67]">{hint}</span>
              </span>
            </button>;
          })}
        </div>
      ) : (
        <div className="border border-[#D5DCD8] px-3.5 py-3">{legLine(current)}</div>
      )}
      <p className="m-0 text-[13px] text-[#4A5750]">
        {count === 2 ? "Both jobs go" : "The job goes"} back to <span className="font-medium text-[#12211A]">Unassigned</span> with {count === 2 ? "their" : "its"} pickup and drop-off, ready to be planned again.
      </p>
      <p className="m-0 flex items-center gap-1.5 text-[12px] text-[#626E67]"><RotateCcw size={14} aria-hidden="true" className="shrink-0" />Changed your mind? Undo at the top of the plan brings it back.</p>
    </div>
  </Modal>;
}
