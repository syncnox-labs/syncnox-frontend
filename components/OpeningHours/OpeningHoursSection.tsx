"use client";

import { useSyncExternalStore } from "react";
import { Clock } from "lucide-react";
import OpeningHoursEditor from "./OpeningHoursEditor";
import type { OpeningHours } from "./openingHours";

/**
 * Preview only: the backend cannot store opening hours yet (see the backend spec, 28 Nov 2026).
 * Hours live in memory for this browser tab, per depot or location, so the design can be tried
 * without pretending to save. When the API exists, replace this store with the depot / location fields.
 */
const draft = new Map<string, OpeningHours | null>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getDraftHours = (key: string) => draft.get(key) ?? null;
export const setDraftHours = (key: string, value: OpeningHours | null) => { draft.set(key, value); listeners.forEach((fn) => fn()); };
export const useDraftHours = (key: string) => useSyncExternalStore(subscribe, () => getDraftHours(key), () => null);

const noop = () => () => {};
const previewsOn = () => process.env.NEXT_PUBLIC_SHOW_PREVIEWS === "1" || ["localhost", "127.0.0.1"].includes(window.location.hostname);

export default function OpeningHoursSection({ kind, id, name }: { kind: "depot" | "location"; id: string | number; name: string }) {
  const key = `${kind}:${id}`;
  const value = useDraftHours(key);
  // Preview only until the backend stores hours: shown on localhost, or anywhere with NEXT_PUBLIC_SHOW_PREVIEWS=1,
  // so customers never see a section that does not save.
  const enabled = useSyncExternalStore(noop, previewsOn, () => false);
  if (!enabled) return null;
  return (
    <section aria-labelledby={`hours-${key}`} className="mt-6 border-t pt-5" style={{ borderColor: "#D5DCD8" }}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`hours-${key}`} className="m-0 flex items-center gap-2 text-[15px] font-semibold" style={{ color: "#12211A" }}>
            <Clock size={17} aria-hidden="true" />Opening hours
          </h3>
          <p className="m-0 mt-0.5 text-[13px]" style={{ color: "#4A5750" }}>
            Route planning uses these so drivers only arrive when it is open.
          </p>
        </div>
        <span className="border px-2 py-0.5 text-[11px] font-medium" style={{ borderColor: "#E0C48A", background: "#FFF8E8", color: "#7A5200" }}
          title="The backend can't store opening hours yet, so changes here stay in this tab and are not saved.">
          Preview, not saved yet
        </span>
      </div>
      <OpeningHoursEditor kind={kind} name={name} value={value} onChange={(next) => setDraftHours(key, next)} />
    </section>
  );
}
