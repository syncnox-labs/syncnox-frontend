import { useEffect } from "react";
import { useDriverPresenceStore } from "@/store/driverPresence.store";

export function useDriverPresence(tenantId: string | number | undefined) {
  useEffect(() => {
    const presence = useDriverPresenceStore.getState();
    presence.setTenant(tenantId == null ? null : String(tenantId));
    if (tenantId == null) return;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useDriverPresenceStore.subscribe((state, previous) => {
      if (state.expirations === previous.expirations) return;
      clearTimeout(expiryTimer);
      const nextExpiry = Math.min(...Object.values(state.expirations));
      if (Number.isFinite(nextExpiry)) {
        expiryTimer = setTimeout(() => {
          // A missing renewal can mean the driver's server went away without a disconnect event.
          if (presence.expire()) void presence.refresh();
        }, Math.max(0, nextExpiry - Date.now()));
      }
    });
    void presence.refresh();
    const reconcile = () => { if (document.visibilityState === "visible") void presence.refresh(); };
    document.addEventListener("visibilitychange", reconcile);
    return () => {
      unsubscribe();
      clearTimeout(expiryTimer);
      document.removeEventListener("visibilitychange", reconcile);
      presence.setTenant(null);
    };
  }, [tenantId]);
}
