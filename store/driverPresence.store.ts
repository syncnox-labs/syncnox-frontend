import { create } from "zustand";
import apiClient from "@/config/apiClient.config";

export type DriverPresenceStatus = "online" | "offline" | "not_setup" | "unknown";
export interface DriverPresence { driver_id: number; status: DriverPresenceStatus; valid_for_ms?: number }

interface DriverPresenceState {
  tenantId: string | null;
  statuses: Record<number, DriverPresenceStatus>;
  versions: Record<number, number>;
  expirations: Record<number, number>;
  setTenant: (tenantId: string | null) => void;
  refresh: (trackLeases?: boolean) => Promise<void>;
  update: (tenantId: string | number, entry: DriverPresence) => void;
  expire: () => boolean;
  markUnavailable: () => void;
}

let requestSequence = 0;
let tenantGeneration = 0;
const validStatuses = new Set(["online", "offline", "not_setup", "unknown"]);

function expiration(entry: DriverPresence, now: number) {
  if (entry.status === "online" && typeof entry.valid_for_ms === "number" && Number.isFinite(entry.valid_for_ms)) {
    return now + Math.max(0, entry.valid_for_ms);
  }
}

export const useDriverPresenceStore = create<DriverPresenceState>((set, get) => ({
  tenantId: null, statuses: {}, versions: {}, expirations: {},
  setTenant: tenantId => {
    if (get().tenantId === tenantId) return;
    tenantGeneration++;
    set({ tenantId, statuses: {}, versions: {}, expirations: {} });
  },
  refresh: async (trackLeases = true) => {
    const { tenantId, versions } = get();
    if (!tenantId) return;
    const generation = tenantGeneration;
    const request = ++requestSequence;
    try {
      const response = await apiClient.get<DriverPresence[]>("/driver/presence");
      if (generation !== tenantGeneration || request !== requestSequence) return;
      set(state => {
        const statuses: DriverPresenceState["statuses"] = {};
        const expirations: DriverPresenceState["expirations"] = {};
        const now = Date.now();
        for (const entry of response.data) {
          if (!validStatuses.has(entry.status)) continue;
          statuses[entry.driver_id] = entry.status;
          const expiresAt = trackLeases ? expiration(entry, now) : undefined;
          if (expiresAt !== undefined) expirations[entry.driver_id] = expiresAt;
        }
        for (const [id, version] of Object.entries(state.versions)) {
          const driverId = Number(id);
          if (version === versions[driverId]) continue;
          statuses[driverId] = state.statuses[driverId];
          if (state.expirations[driverId] !== undefined) expirations[driverId] = state.expirations[driverId];
          else delete expirations[driverId];
        }
        return { statuses, expirations };
      });
    } catch {
      if (generation === tenantGeneration && request === requestSequence) get().markUnavailable();
    }
  },
  update: (tenantId, entry) => {
    if (get().tenantId !== String(tenantId) || !validStatuses.has(entry.status)) return;
    const driverId = entry.driver_id;
    set(state => {
      const expirations = { ...state.expirations };
      const expiresAt = expiration(entry, Date.now());
      if (expiresAt === undefined) delete expirations[driverId];
      else expirations[driverId] = expiresAt;
      return { statuses: { ...state.statuses, [driverId]: entry.status }, expirations,
        versions: { ...state.versions, [driverId]: (state.versions[driverId] || 0) + 1 } };
    });
  },
  expire: () => {
    const { statuses, expirations } = get();
    const now = Date.now();
    const expired = Object.keys(expirations).map(Number).filter(id => expirations[id] <= now);
    if (!expired.length) return false;
    const nextStatuses = { ...statuses };
    const nextExpirations = { ...expirations };
    for (const id of expired) {
      nextStatuses[id] = "unknown";
      delete nextExpirations[id];
    }
    set({ statuses: nextStatuses, expirations: nextExpirations });
    return true;
  },
  markUnavailable: () => {
    requestSequence++;
    set(state => ({ expirations: {}, statuses: Object.fromEntries(Object.entries(state.statuses)
      .map(([id, status]) => [id, status === "not_setup" ? status : "unknown"])) }));
  },
}));
