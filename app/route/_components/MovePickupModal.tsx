"use client";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Modal, Select, Spin, message } from "antd";
import { commitManualRouting, getManualRoutingContext, previewManualRouting, type ManualRoutingContext, type ManualRoutingPreview } from "@/apis/manualRouting.api";
import { useOptimizationStore } from "@/store/optimization.store";
import type { Route } from "@/types/routes.type";
import { formatTime12h } from "@/utils/app.utils";
import { manualRoutingError } from "./manualRouting.utils";

const kind = (value: string) => value === "pick_up" ? "pickup" : value === "drop_off" ? "dropoff" : value;
const label = (stop: any) => `${["pickup", "job"].includes(kind(stop.stop_type)) ? "Pickup" : "Drop-off"} · ${stop.candidate_name || `Job #${stop.job_id}`} (#${stop.job_id})`;
const time = (stop: any) => stop?.arrival_time ? formatTime12h(stop.arrival_time) : "—";

export default function MovePickupModal({ plan, selection, onClose }: {
  plan: Route; selection: { routeIndex: number; jobId: number } | null; onClose: () => void;
}) {
  const [context, setContext] = useState<ManualRoutingContext | null>(null);
  const [target, setTarget] = useState<number>();
  const [preview, setPreview] = useState<ManualRoutingPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestToken, setRequestToken] = useState("");
  useEffect(() => {
    if (!selection) return;
    let active = true;
    setContext(null); setTarget(undefined); setPreview(null); setError(""); setBusy(true);
    getManualRoutingContext(plan.id).then(data => { if (active) setContext(data); })
      .catch(err => { if (active) setError(manualRoutingError(err)); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [plan.id, selection]);
  const stops: any[] = selection ? context?.result?.routes?.[selection.routeIndex]?.stops || [] : [];
  const pickupIndex = stops.findIndex(s => s.job_id === selection?.jobId && ["pickup", "pick_up"].includes(s.stop_type));
  const options = useMemo(() => {
    if (pickupIndex < 0) return [];
    const choices: { value: number; label: string }[] = [];
    for (let i = pickupIndex + 1; i < stops.length; i++) {
      const stop = stops[i];
      if (["depot_start", "depot_end"].includes(stop.stop_type)) break;
      if (stop.job_id === selection?.jobId && ["dropoff", "drop_off"].includes(stop.stop_type)) break;
      if (stop.job_id && ["pickup", "pick_up", "dropoff", "drop_off", "job"].includes(stop.stop_type))
        choices.push({ value: i, label: `${label(stop)} · ${time(stop)}` });
    }
    return choices;
  }, [stops, pickupIndex, selection]);
  const review = async () => {
    if (!selection || !context || target === undefined) return;
    const stop = stops[target];
    setBusy(true); setError("");
    try {
      const checked = await previewManualRouting(plan.id, {
        action: "move_pickup", route_index: selection.routeIndex, job_ids: [], pickup_job_id: selection.jobId,
        after_job_id: stop.job_id, after_stop_type: kind(stop.stop_type) as "pickup" | "dropoff" | "job",
        expected_revision: context.revision,
      });
      setPreview(checked); setRequestToken(crypto.randomUUID());
    } catch (err: any) { setError(manualRoutingError(err)); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!preview) return;
    setBusy(true); setError("");
    try {
      const saved = await commitManualRouting(plan.id, preview.preview_token, requestToken);
      useOptimizationStore.setState(state => state.currentOptimization?.id === plan.id
        ? { currentOptimization: { ...state.currentOptimization, result: saved.result }, error: null } : {});
      message.success("Pickup moved and trip updated."); onClose();
    } catch (err: any) { setError(manualRoutingError(err)); }
    finally { setBusy(false); }
  };
  const candidate: any[] = selection && preview ? preview.result.routes[selection.routeIndex]?.stops || [] : [];
  const originalTimes = new Map(stops.filter(s => s.job_id).map(s => [`${s.job_id}:${kind(s.stop_type)}`, time(s)]));
  return <Modal open={Boolean(selection)} title="Move pickup later" onCancel={busy ? undefined : onClose} width={720}
    footer={<div className="flex justify-end gap-2"><Button onClick={preview ? () => setPreview(null) : onClose} disabled={busy}>{preview ? "Back" : "Cancel"}</Button>
      <Button type="primary" loading={busy} disabled={!preview && (!context || target === undefined)} onClick={preview ? save : review}>{preview ? "Save changes" : "Preview changes"}</Button></div>}>
    {busy && !context ? <Spin /> : <div className="space-y-3">
      {error && <Alert type="error" showIcon title={error} />}
      {!preview ? <>
        <p>Move {pickupIndex >= 0 ? label(stops[pickupIndex]) : `job #${selection?.jobId}`} after another stop on this trip. The other stops keep their order.</p>
        {pickupIndex < 0 && context && <Alert type="warning" title="This pickup is no longer on the selected route. Refresh and select it again." />}
        {pickupIndex >= 0 && !options.length && <Alert type="info" title="There is no later stop before this passenger’s drop-off on this trip." />}
        <Select className="w-full" aria-label="Move pickup after" placeholder="Choose a stop to visit first" value={target} options={options} onChange={setTarget} disabled={busy} />
      </> : <><p>Review the proposed order and times before saving. Other trips keep their stop order and times.</p>
        <div className="max-h-96 overflow-auto"><ol className="pl-5">{candidate.filter(s => s.job_id).map((s, i) => <li key={`${s.job_id}-${s.stop_type}-${i}`} className="py-1">
          {label(s)}: {originalTimes.get(`${s.job_id}:${kind(s.stop_type)}`) || "—"} → <strong>{time(s)}</strong>
        </li>)}</ol></div></>}
    </div>}
  </Modal>;
}
