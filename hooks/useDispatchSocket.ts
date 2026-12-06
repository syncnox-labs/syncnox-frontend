import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useJobsStore } from "@/store/jobs.store";
import { useRouteStore } from "@/store/routes.store";
import { useOptimizationStore } from "@/store/optimization.store";
import { JobStatus } from "@/types/job.type";
import { useDriverPresenceStore } from "@/store/driverPresence.store";
import { getApiAccessToken } from "@/config/apiClient.config";

// Passenger names, phones and addresses arrive in these events, so their contents are never written to the
// browser console, and the connection notes appear only while developing.
const debugLog = (text: string) => { if (process.env.NODE_ENV === "development") console.debug(text); };

function getWsUrl(tenantId: string | number, token: string): string {
  const rawUrl = process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:8000";
  const wsBase = rawUrl
    .replace(/^https:\/\//, "wss://")
    .replace(/^http:\/\//, "ws://");
  return `${wsBase}/ws/dispatch/${tenantId}?token=${encodeURIComponent(token)}`;
}

export function useDispatchSocket() {
  const { data: session } = useSession();
  const tenantId = session?.user?.tenant_id;
  const token = session?.access_token;
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<NodeJS.Timeout | null>(null);

  const updateJobStatusLocally = useJobsStore((s) => s.updateJobStatusLocally);
  const updateStopStatusLocally = useRouteStore((s) => s.updateStopStatusLocally);
  const fetchRoutes = useRouteStore((s) => s.fetchRoutes);

  useEffect(() => {
    if (!tenantId || !token) return;

    let isMounted = true;
    let delay = 1000;

    function retryConnection() {
      if (!isMounted) return;
      reconnectTimer.current = setTimeout(async () => {
        delay = Math.min(delay * 2, 30000);
        try {
          const currentToken = await getApiAccessToken(true);
          if (!isMounted) return;
          if (currentToken) {
            // Keep dispatch usable if a network allows REST but consistently blocks WebSockets.
            if (delay === 30000 && document.visibilityState === "visible") void useDriverPresenceStore.getState().refresh(false);
            connect(currentToken);
          } else retryConnection();
        } catch {
          retryConnection();
        }
      }, delay);
    }

    function connect(accessToken: string) {
      if (!isMounted) return;
      const url = getWsUrl(tenantId!, accessToken);

      debugLog("[WS Dispatch] Connecting to dispatch channel");

      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;
        let connected = false;

        ws.onopen = () => {
          connected = true;
          debugLog("[WS Dispatch] Connected to dispatch channel");
          delay = 1000;
          void useDriverPresenceStore.getState().refresh();
          // One reconciliation on connection/reconnection covers missed worker events.
          const { currentOptimization, fetchOptimization } = useOptimizationStore.getState();
          if (currentOptimization) void fetchOptimization(currentOptimization.id).catch(() => {});
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.event === "driver_presence") {
              useDriverPresenceStore.getState().update(data.tenant_id, data);
            } else if (data.event === "driver_presence_resync") {
              void useDriverPresenceStore.getState().refresh();
            } else if (data.event === "stop_updated") {
              debugLog("[WS Dispatch] stop_updated received");

              // Batch actions can board/no-show several passengers at once.
              const stops = data.stops?.length ? data.stops : [{ stop_id: data.stop_id,
                job_id: data.job_id, status: data.new_status, job_status: data.job_status }];
              for (const stop of stops) {
                if (stop.job_id && stop.job_status && updateJobStatusLocally) {
                  updateJobStatusLocally(stop.job_id, stop.job_status as JobStatus);
                }
                if (data.route_id && stop.stop_id && stop.status && updateStopStatusLocally) {
                  updateStopStatusLocally(data.route_id, stop.stop_id, stop.status);
                }
              }

              // Load authoritative per-stop timestamps, including skipped partner
              // legs. Open detail cards read this current route after each event.
              const { currentOptimization, fetchOptimization } = useOptimizationStore.getState();
              if (currentOptimization) void fetchOptimization(currentOptimization.id).catch(() => {});

              // 3. Silently refetch routes to sync progress bars and server state
              if (fetchRoutes) {
                const { selectedStatus } = useRouteStore.getState();
                fetchRoutes(selectedStatus === "all" ? undefined : selectedStatus);
              }
            } else if (data.event === "route_started") {
              // Starting a leader's route can automatically board their self-job.
              const { currentOptimization, fetchOptimization } = useOptimizationStore.getState();
              if (currentOptimization) void fetchOptimization(currentOptimization.id).catch(() => {});
            } else if (data.event === "optimization_updated") {
              debugLog("[WS Dispatch] optimization_updated received");
              const { currentOptimization, setOptimizationResult, fetchOptimization } = useOptimizationStore.getState();
              const ownPlan = currentOptimization?.id === data.optimization_request_id;
              const visibleRoutes = currentOptimization?.result?.routes || [];
              const hasNeighbors = visibleRoutes.some(route => route.source_optimization_id != null);
              const neighboringPlan = visibleRoutes.some(route => route.source_optimization_id === data.optimization_request_id);
              if (ownPlan) {
                setOptimizationResult(data.status, data.result, data.error_message);
              }
              // Reconcile only affected combined views, once per terminal
              // event. Never apply another plan's result to the viewed plan.
              if (currentOptimization && ["completed", "success", "failed"].includes(data.status)
                && ((ownPlan && hasNeighbors) || neighboringPlan)) {
                void fetchOptimization(currentOptimization.id).catch(() => {});
              }
            }
          } catch (e) {
            console.error("[WS Dispatch] Error parsing WebSocket message:", e);
          }
        };

        ws.onclose = () => {
          debugLog(`[WS Dispatch] Channel closed. Reconnecting in ${delay}ms`);
          if (!isMounted) return;
          if (connected) useDriverPresenceStore.getState().markUnavailable();
          retryConnection();
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch (e) {
        console.error("[WS Dispatch] Failed to connect WebSocket:", e);
        retryConnection();
      }
    }

    connect(token);

    return () => {
      isMounted = false;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  // Session refreshes create new objects; reconnect only when credentials change.
  }, [tenantId, token, updateJobStatusLocally, updateStopStatusLocally, fetchRoutes]);
}
