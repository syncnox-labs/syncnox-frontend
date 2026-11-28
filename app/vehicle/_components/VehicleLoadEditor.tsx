"use client";

import { useState } from "react";
import { InputNumber, Input, Select } from "antd";
import { Plus, X, Users, Package, Gauge } from "lucide-react";
import LocationTypeIcon from "@/components/LocationTypeIcon";
import type { ConstraintType, LoadConstraint, VehicleType } from "@/types/vehicle.type";

/**
 * What a vehicle carries, asked the way dispatchers think about it:
 *  1. Passengers (seats, wheelchair spaces)
 *  2. Goods (weight, volume, pallets, boxes)
 *  3. Daily limits (distance, driving time) and any other limit
 * It reads and writes the same `load_constraints` list the backend stores, and keeps rows it
 * does not recognise, so nothing saved earlier is lost.
 *
 * Honesty rule: route planning today only uses the seat count (see constraint_builder.py,
 * `_parse_seat_capacity_from_load_constraints`). Every other limit is saved but not planned
 * against, and the screen says so next to it.
 */

const C = { ink: "#12211A", text: "#4A5750", muted: "#626E67", line: "#D5DCD8", rule: "#E3E8E5", green: "#0B5D3B", amber: "#7A5200" };

/** Seats planning assumes when none are set (constraint_builder.py `default_caps`). */
export const TYPE_DEFAULT_SEATS: Record<string, number> = { car: 4, van: 8, bus: 30, small_truck: 2, truck: 2, scooter: 1, bike: 1, foot: 1 };
const TYPE_LABEL: Record<string, string> = { car: "car", van: "van", bus: "bus", small_truck: "small truck", truck: "truck", scooter: "scooter", bike: "bike", foot: "walker", mountain_bike: "bike", vehicle: "vehicle" };

const isSeatRow = (c: LoadConstraint) => {
  const t = String(c.constraint_type).toLowerCase(), l = String(c.label ?? "").toLowerCase(), u = String(c.unit ?? "").toLowerCase();
  return ["capacity", "seats", "passengers", "item_count"].includes(t) || /seat|passenger/.test(l) || /seat|passenger/.test(u);
};
const isWheelchairRow = (c: LoadConstraint) => /wheelchair/.test(String(c.label ?? "").toLowerCase());

type GoodsKind = "weight" | "volume" | "pallets" | "quantity";
const GOODS: { kind: GoodsKind; title: string; units: string[]; step: number }[] = [
  { kind: "weight", title: "Weight", units: ["kg", "lb", "t"], step: 50 },
  { kind: "volume", title: "Volume", units: ["m3", "L", "ft3"], step: 1 },
  { kind: "pallets", title: "Pallets", units: ["pallets"], step: 1 },
  { kind: "quantity", title: "Boxes or items", units: ["boxes", "items", "units"], step: 5 },
];
const LIMITS: { kind: "distance" | "duration"; title: string; units: string[]; step: number }[] = [
  { kind: "distance", title: "Distance per day", units: ["km", "mi"], step: 25 },
  { kind: "duration", title: "Driving time per day", units: ["hr", "min"], step: 1 },
];
const unitLabel = (u: string) => (u === "m3" ? "m³" : u === "ft3" ? "ft³" : u === "t" ? "tonnes" : u);

function NotPlanned() {
  return (
    <span className="inline-flex items-center border px-1.5 py-px text-[11px] font-medium" style={{ borderColor: "#E0C48A", background: "#FFF8E8", color: C.amber }}
      title="Saved with the vehicle and shown to dispatchers. Route planning does not check it yet.">
      Not used by planning yet
    </span>
  );
}

function Row({ title, hint, children, badge, icon }: { title: string; hint?: string; children: React.ReactNode; badge?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b py-2.5 last:border-b-0" style={{ borderColor: C.rule }}>
      <div className="min-w-[180px] flex-1">
        <div className="flex items-center gap-1.5 text-[13px] font-medium" style={{ color: C.ink }}>{icon}{title}{badge}</div>
        {hint && <div className="text-xs" style={{ color: C.muted }}>{hint}</div>}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

type Carries = "people" | "goods" | "both";
const GOODS_TYPES = ["truck", "small_truck"];

export default function VehicleLoadEditor({ value = [], onChange, vehicleType, vehicleName, part = "capacity" }: {
  part?: "capacity" | "limits";
  value?: LoadConstraint[];
  onChange?: (next: LoadConstraint[]) => void;
  vehicleType?: VehicleType | null;
  vehicleName?: string;
}) {
  const rows = value ?? [];
  const set = (next: LoadConstraint[]) => onChange?.(next);
  const replace = (match: (c: LoadConstraint) => boolean, row: LoadConstraint | null) => {
    const i = rows.findIndex(match);
    if (row === null) return set(rows.filter((_, j) => j !== i));
    if (i === -1) return set([...rows, row]);
    set(rows.map((c, j) => (j === i ? row : c)));
  };

  const seats = rows.find(isSeatRow);
  const wheel = rows.find(isWheelchairRow);
  const typeKey = String(vehicleType ?? "").toLowerCase();
  const fallback = TYPE_DEFAULT_SEATS[typeKey] ?? 4;
  // "13_Bus (20)": the number people wrote in the name, to catch a seat count that disagrees with it
  const nameSeats = Number(/\((\d{1,3})\)\s*$/.exec(vehicleName ?? "")?.[1] ?? NaN);
  const seatValue = seats ? Number(seats.max_value) : null;

  const goodsRow = (k: GoodsKind) => rows.find((c) => c.constraint_type === k);
  const limitRow = (k: "distance" | "duration") => rows.find((c) => c.constraint_type === k);
  const known = (c: LoadConstraint) => isSeatRow(c) || isWheelchairRow(c) || ["weight", "volume", "pallets", "quantity", "distance", "duration"].includes(c.constraint_type);
  const others = rows.map((c, i) => ({ c, i })).filter(({ c }) => !known(c));

  // Ask what it carries first, so a bus never shows pallets and a truck never shows seats.
  const hasPeople = Boolean(seats || wheel);
  const hasGoods = GOODS.some((g) => goodsRow(g.kind));
  const inferred: Carries = hasPeople && hasGoods ? "both" : hasGoods ? "goods" : hasPeople ? "people" : GOODS_TYPES.includes(typeKey) ? "goods" : "people";
  const [chosen, setChosen] = useState<Carries | null>(null);
  const carries = chosen ?? inferred;
  const showPeople = carries !== "goods";
  const showGoods = carries !== "people";
  const hidden = (!showPeople && hasPeople) || (!showGoods && hasGoods);

  return (
    <div className="flex flex-col gap-6">
      {part === "capacity" && (
        <div role="radiogroup" aria-label="What this vehicle carries" className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] font-medium" style={{ color: C.ink }}>It carries</span>
          <span className="inline-flex border" style={{ borderColor: C.line }}>
            {([["people", "People"], ["goods", "Goods"], ["both", "Both"]] as [Carries, string][]).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={carries === k} onClick={() => setChosen(k)}
                className="cursor-pointer border-0 px-3 py-1.5 text-[13px] font-medium" style={{ background: carries === k ? C.ink : "#fff", color: carries === k ? "#fff" : C.text }}>{l}</button>
            ))}
          </span>
          {hidden && <span className="text-xs" style={{ color: C.amber }}>Some saved limits are hidden. Choose Both to see them.</span>}
        </div>
      )}

      {part === "capacity" && showPeople && (<>
      {/* 1. Passengers */}
      <section aria-label="Passengers">
        <h4 className="m-0 mb-1 flex items-center gap-2 text-[13px] font-semibold" style={{ color: C.ink }}><Users size={16} aria-hidden="true" />Passengers</h4>
        <div className="border-t" style={{ borderColor: C.rule }}>
          <Row title="Passenger seats" hint={seatValue == null
            ? `Not set, so planning assumes ${fallback} for a ${TYPE_LABEL[typeKey] ?? "vehicle"}.`
            : "Not counting the driver. Route planning never puts more people on board than this."}>
            <InputNumber min={0} max={200} value={seatValue} placeholder={String(fallback)} style={{ width: 110 }} aria-label="Passenger seats"
              onChange={(v) => replace(isSeatRow, v == null || v === 0 ? null : { constraint_type: "capacity", max_value: Number(v), unit: "seats", label: seats?.label ?? null } as LoadConstraint)} />
            <span className="w-[88px] text-[13px]" style={{ color: C.text }}>seats</span>
          </Row>
          {Number.isFinite(nameSeats) && seatValue != null && nameSeats !== seatValue && (
            <p className="m-0 -mt-1 mb-2 text-xs" style={{ color: C.amber }}>
              The name says {nameSeats}, the seats say {seatValue}. If {nameSeats} already leaves out the driver, use {nameSeats}.
            </p>
          )}
          <Row title="Wheelchair spaces" icon={<LocationTypeIcon icon="accessible" size={15} />} hint="Spaces where a passenger stays in their wheelchair." badge={wheel ? <NotPlanned /> : undefined}>
            <InputNumber min={0} max={20} value={wheel ? Number(wheel.max_value) : null} placeholder="0" style={{ width: 110 }} aria-label="Wheelchair spaces"
              onChange={(v) => replace(isWheelchairRow, v == null || v === 0 ? null : { constraint_type: "custom", max_value: Number(v), unit: "spaces", label: "Wheelchair spaces" } as LoadConstraint)} />
            <span className="w-[88px] text-[13px]" style={{ color: C.text }}>spaces</span>
          </Row>
        </div>
      </section>

      </>)}

      {part === "capacity" && showGoods && (<>
      {/* 2. Goods */}
      <section aria-label="Goods">
        <h4 className="m-0 mb-1 flex items-center gap-2 text-[13px] font-semibold" style={{ color: C.ink }}><Package size={16} aria-hidden="true" />Goods <span className="text-xs font-normal" style={{ color: C.muted }}>Leave empty for no limit.</span></h4>
        <div className="border-t" style={{ borderColor: C.rule }}>
          {GOODS.map((g) => {
            const r = goodsRow(g.kind);
            return (
              <Row key={g.kind} title={g.title} badge={r ? <NotPlanned /> : undefined}>
                <InputNumber min={0} step={g.step} value={r ? Number(r.max_value) : null} placeholder="No limit" style={{ width: 110 }} aria-label={`${g.title} limit`}
                  onChange={(v) => replace((c) => c.constraint_type === g.kind, v == null || v === 0 ? null : { constraint_type: g.kind as ConstraintType, max_value: Number(v), unit: r?.unit || g.units[0] })} />
                {g.units.length > 1 ? (
                  <Select size="middle" value={r?.unit || g.units[0]} style={{ width: 88 }} aria-label={`${g.title} unit`} getPopupContainer={() => document.body}
                    options={g.units.map((u) => ({ value: u, label: unitLabel(u) }))}
                    onChange={(u) => r && replace((c) => c.constraint_type === g.kind, { ...r, unit: u })} />
                ) : <span className="w-[88px] text-[13px]" style={{ color: C.text }}>{unitLabel(g.units[0])}</span>}
              </Row>
            );
          })}
        </div>
      </section>

      </>)}

      {part === "limits" && (<>
      {/* 3. Daily limits and anything else */}
      <section aria-label="Daily limits">
        <h4 className="m-0 mb-1 flex items-center gap-2 text-[13px] font-semibold" style={{ color: C.ink }}><Gauge size={16} aria-hidden="true" />Per day <span className="text-xs font-normal" style={{ color: C.muted }}>For leased or electric vehicles with a range.</span></h4>
        <div className="border-t" style={{ borderColor: C.rule }}>
          {LIMITS.map((g) => {
            const r = limitRow(g.kind);
            return (
              <Row key={g.kind} title={g.title} badge={r ? <NotPlanned /> : undefined}>
                <InputNumber min={0} step={g.step} value={r ? Number(r.max_value) : null} placeholder="No limit" style={{ width: 110 }} aria-label={`${g.title}`}
                  onChange={(v) => replace((c) => c.constraint_type === g.kind, v == null || v === 0 ? null : { constraint_type: g.kind, max_value: Number(v), unit: r?.unit || g.units[0] })} />
                <Select value={r?.unit || g.units[0]} style={{ width: 88 }} aria-label={`${g.title} unit`} getPopupContainer={() => document.body}
                  options={g.units.map((u) => ({ value: u, label: u }))}
                  onChange={(u) => r && replace((c) => c.constraint_type === g.kind, { ...r, unit: u })} />
              </Row>
            );
          })}
          {others.map(({ c, i }) => (
            <div key={i} className="flex flex-wrap items-center gap-2 border-b py-2.5 last:border-b-0" style={{ borderColor: C.rule }}>
              <Input value={c.label ?? ""} placeholder="Name, e.g. Child seats" style={{ width: 200 }} aria-label="Limit name"
                onChange={(e) => set(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <InputNumber min={0} value={Number(c.max_value) || null} placeholder="0" style={{ width: 110 }} aria-label="Limit maximum"
                onChange={(v) => set(rows.map((x, j) => (j === i ? { ...x, max_value: Number(v ?? 0) } : x)))} />
              <Input value={c.unit ?? ""} placeholder="unit" style={{ width: 88 }} aria-label="Limit unit"
                onChange={(e) => set(rows.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))} />
              <NotPlanned />
              <button type="button" aria-label="Remove this limit" onClick={() => set(rows.filter((_, j) => j !== i))}
                className="ml-auto inline-flex h-8 w-8 cursor-pointer items-center justify-center border-0 bg-transparent p-0 hover:bg-[#EEF1EF]" style={{ color: C.muted }}>
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => set([...rows, { constraint_type: "custom", max_value: 0, unit: "", label: "" } as LoadConstraint])}
          className="mt-2 inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[13px] font-medium hover:underline" style={{ color: C.green }}>
          <Plus size={14} aria-hidden="true" />Add another limit
        </button>
      </section>
      </>)}
    </div>
  );
}
