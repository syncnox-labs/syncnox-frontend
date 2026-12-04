"use client";
import { CheckCircle, Circle } from "@phosphor-icons/react/ssr";
import React, { useMemo, useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { Panel, PanelGroup, ImperativePanelHandle } from "react-resizable-panels";
import {
  Typography,
  Button,
  Tooltip,
  Popover,
  Input,
  message,
  Modal,
  Spin,
  Alert,
  Drawer,
  Switch,
  Checkbox,
  Select,
  Dropdown,
  type MenuProps,
} from "antd";
import {
  ArrowLeftOutlined,
  CalendarOutlined,
  TeamOutlined,
  ExportOutlined,
  ShareAltOutlined,
  EditOutlined,
  LoadingOutlined,
  ReloadOutlined,
  MenuOutlined,
  PlusOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";

import GoogleMaps, { MarkerData } from "@/components/GoogleMaps";
import { Route as RouteIcon, FileText, Truck as TruckIcon, CircleX, X, Maximize2, Minimize2, ChevronUp, ChevronDown, ChevronRight, Map as MapIcon, Search, PenTool, Trash2, ArrowRightLeft, Settings, Pencil } from "lucide-react";
import ReoptimizeTripModal from "./ReoptimizeTripModal";
import RemoveBookingModal, { type RemovalLeg } from "./RemoveBookingModal";
import DrawingStatusTip from "@/app/team/_components/DrawingStatusTip";
import MapSearch from "./MapSearch";
import MapComparePanel from "./MapComparePanel";
import { buildMapCompareItems } from "./mapCompare.utils";
import { buildMapSearchIndex } from "./mapSearch.utils";
import { getRouteStopDisplay } from "./stopDisplay.utils";
import TimelineView from "./TimelineView";
import CandidateMessagesModal from "./CandidateMessagesModal";
import { candidateMessagesEnabled } from "@/apis/candidateMessages.api";
import AssignedJobsTable from "./AssignedJobsTable";
import ShareDriversModal, { type ShareDriverOption } from "./ShareDriversModal";
import RouteShareButton from "./RouteShareButton";
import VehicleAssignments from "./VehicleAssignments";
import type { VehicleAssignment } from "./vehicleSchedule.utils";
import OptimizationIssueBanner from "./OptimizationIssueBanner";
import { snapshotMoveStops } from "./tripMove.utils";
import { getDriverShareTarget } from "./routeSharing.utils";
import type { StopMoveSelection } from "@/types/routes.type";
import type { TripMoveSelection } from "./tripMove.utils";
import PendingOptimizationIndicator from "./PendingOptimizationIndicator";
import ManualRoutingDrawer from "./ManualRoutingDrawer";
import { manualRoutingError } from "./manualRouting.utils";
import MovePickupModal from "./MovePickupModal";
import RouteWaitingModal from "./RouteWaitingModal";
import OptimizationProgress from "@/components/OptimizationProgress";
import RouteETAModal, { type ETASelection } from "./RouteETAModal";
import { endpointMergeSelection, type WaitingSelection } from "./routeWaiting.utils";
import AssignJobsModal from "./AssignJobsModal";
import { useManualRoutingStore } from "@/store/manualRouting.store";
import { getAssignedRouteJobs, getUnassignedRouteJobs } from "./assignedRouteJobs.utils";
import { getJobMapLocation, getUnassignedJobMarker, getJobJourneyMapPoint, type JourneyLocationKind } from "./jobMapLocation.utils";
import { getAddedJobIds, getPendingDriverRoutes } from "./jobAddition.utils";
import AddJobsModal from "@/app/plan/AddJobsModal";
import JobForm from "@/components/Jobs/JobForm";
import EditJobTitle from "@/components/Jobs/EditJobTitle";
import SwapDriverDrawer from "./SwapDriverDrawer";
import ChangeVehicleModal from "./ChangeVehicleModal";
import MoveTripModal from "./MoveTripModal";
import SwapVehicleModal from "./SwapVehicleModal";
import { Route } from "@/types/routes.type";
import type { Job } from "@/types/job.type";
import { useJobsStore } from "@/store/jobs.store";
import { useOptimizationStore } from "@/store/optimization.store";
import { useRouteStore } from "@/store/routes.store";
import { useIndexStore } from "@/store/index.store";
import { useTeamStore } from "@/store/team.store";
import { useVehicleStore } from "@/store/vehicle.store";
import { useDepotStore } from "@/store/depots.store";
import { useLocationMappingStore } from "@/store/location-mapping.store";
import { LOCATION_TYPE_OPTIONS } from "@/apis/location-mapping.api";
import MapMarkerSwatch from "@/components/MapMarkerSwatch";
import { LOCATION_TYPE_COLORS, getLocationTypeColor } from "@/utils/customMapMarker";
import RouteInfoWindow from "./RouteInfoWindow";
import { findRoundTripPartner, isRoundTripBooking } from "./tripRemoval.utils";
import RouteExportPreview from "./RouteExportPreview";
import {
  generateRoutePolylines,
  generateMapMarkers,
  getGroupedStopsCount,
  isDriverMatch,
} from "./optimizationView.utils";
import { getRouteColor } from "@/utils/timeline.utils";
import ResizeHandle from "@/components/ResizeHandle";
import Icon from "@ant-design/icons";
import {
  addStopToRoute,
  createJobsInPlan,
  getOptimizationHistory,
  undoOptimizationRevision,
  removeStopFromRoute,
  removeRouteJobs,
  reorderRouteStops,
  swapRouteDriver,
  reverseRoute,
  reOptimizeRoute,
  moveRouteStops,
  transferRouteStops,
  shareOptimizationRoutes,
  getRouteSharingStatus,
  updateCandidatePhoneVisibility,
  type RouteSharingState,
  type ShareRouteResponse,
} from "@/apis/routes.api";

import JobDetailsCard from "./JobDetailsCard";
import { tripLabel } from "./tripLabel.utils";

const { Title, Text } = Typography;

// Ray-casting point-in-polygon test (lat/lng treated as planar; fine at city scale).
const isPointInPolygon = (
  point: google.maps.LatLngLiteral,
  polygon: google.maps.LatLngLiteral[],
): boolean => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng, yi = polygon[i].lat;
    const xj = polygon[j].lng, yj = polygon[j].lat;
    const crosses =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
};

const MAP_OVERLAYS_STORAGE_KEY = "syncnox_map_overlays_visibility";

interface MapOverlaysState {
  stops: boolean;
  depots: boolean;
  additionalLocations: boolean;
  driverWorkingTime: boolean;
  visibleLocationTypes?: string[];
}

const DEFAULT_MAP_OVERLAYS: MapOverlaysState = {
  stops: true,
  depots: false,
  additionalLocations: false,
  driverWorkingTime: true,
  visibleLocationTypes: undefined,
};

const getStoredMapOverlays = (): MapOverlaysState => {
  if (typeof window === "undefined") return DEFAULT_MAP_OVERLAYS;
  try {
    const raw = localStorage.getItem(MAP_OVERLAYS_STORAGE_KEY);
    if (!raw) return DEFAULT_MAP_OVERLAYS;
    const parsed = JSON.parse(raw);
    return {
      stops: typeof parsed?.stops === "boolean" ? parsed.stops : DEFAULT_MAP_OVERLAYS.stops,
      depots: typeof parsed?.depots === "boolean" ? parsed.depots : DEFAULT_MAP_OVERLAYS.depots,
      additionalLocations:
        typeof parsed?.additionalLocations === "boolean"
          ? parsed.additionalLocations
          : DEFAULT_MAP_OVERLAYS.additionalLocations,
      driverWorkingTime:
        typeof parsed?.driverWorkingTime === "boolean"
          ? parsed.driverWorkingTime
          : DEFAULT_MAP_OVERLAYS.driverWorkingTime,
      visibleLocationTypes: Array.isArray(parsed?.visibleLocationTypes)
        ? parsed.visibleLocationTypes
        : undefined,
    };
  } catch {
    return DEFAULT_MAP_OVERLAYS;
  }
};

interface OptimizationViewProps {
  route: Route;
  requestedJobDetailsId?: number | null;
  onRequestedJobDetailsOpened?: () => void;
}

interface UndoOperation {
  id: number;
  label: string;
}

const OptimizationView = ({
  route,
  requestedJobDetailsId,
  onRequestedJobDetailsOpened,
}: OptimizationViewProps) => {
  const router = useRouter();
  const { setCurrentTab } = useIndexStore();
  const {
    updateOptimization,
    clearOptimization,
    fetchOptimization,
    setOptimizationResult,
    isOptimizing,
    error,
    reOptimize,
    waitUntilComplete,
  } = useOptimizationStore();
  const { jobs, fetchJobsByDate, fetchJobsByIds, isLoading: isJobsLoading, error: jobsError } = useJobsStore();
  const { updateRoute } = useRouteStore();
  const { teams, initializeTeams, updateTeamAction } = useTeamStore();
  const { vehicles, initializeVehicles, isLoading: isVehiclesLoading, error: vehiclesError } = useVehicleStore();

  const [minimizedIssue, setMinimizedIssue] = useState<string | null>(null);
  const issueKey = `${route.id}:${error}`;
  const isIssueMinimized = Boolean(error && minimizedIssue === issueKey);
  const [detailView, setDetailView] = useState<"timeline" | "table" | "vehicles">("timeline");
  const [hasOpenedTable, setHasOpenedTable] = useState(false);
  const [hasOpenedVehicles, setHasOpenedVehicles] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [isCompactHeader, setIsCompactHeader] = useState(true);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setIsCompactHeader(entry.contentRect.width < 1200);
    });
    observer.observe(workspace);
    return () => observer.disconnect();
  }, []);

  const planJobIds = useMemo(() => [...new Set([
    ...(route.job_ids || []),
    ...(route.result?.unassigned_jobs || []).map(job => job.job_id),
    ...(route.result?.routes || []).flatMap(trip => (trip.stops || []).map(stop => stop.job_id).filter((id): id is number => typeof id === "number")),
  ])], [route.job_ids, route.result?.routes, route.result?.unassigned_jobs]);

  useEffect(() => {
    if (planJobIds.length > 0) {
      fetchJobsByIds(planJobIds);
    } else if (route.scheduled_date) {
      fetchJobsByDate(route.scheduled_date);
    }
  }, [planJobIds, route.scheduled_date, fetchJobsByIds, fetchJobsByDate]);

  // Ensure team list is loaded for swap driver
  useEffect(() => {
    initializeTeams();
  }, [initializeTeams]);

  // Ensure vehicles are loaded for route vehicle info display
  useEffect(() => {
    initializeVehicles();
  }, [initializeVehicles]);

  const handleDriverWorkingHoursChange = useCallback(
    async (
      teamId: number,
      dayKey: string,
      startTime: string,
      endTime: string,
    ) => {
      const team = teams.find((member) => member.id === teamId);
      if (!team) {
        throw new Error("Driver details are unavailable. Refresh and try again.");
      }

      await updateTeamAction({
        ...team,
        day_schedules: {
          ...(team.day_schedules || {}),
          [dayKey]: {
            enabled: true,
            start_time: startTime,
            end_time: endTime,
          },
        },
      });
    },
    [teams, updateTeamAction],
  );

  const [isEditingName, setIsEditingName] = useState(false);
  const [waitingSelection, setWaitingSelection] = useState<WaitingSelection | null>(null);
  const [etaSelection, setETASelection] = useState<ETASelection | null>(null);
  const [tempRouteName, setTempRouteName] = useState(route.route_name);
  const [isSavingName, setIsSavingName] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [sharingDriverId, setSharingDriverId] = useState<number | null>(null);
  const [messagingEnabled, setMessagingEnabled] = useState(false);
  const [messageSelection, setMessageSelection] = useState<{ planId: number; driverId?: number } | null>(null);
  // Ticked in the share dialog: after the share result, the next step is the WhatsApp confirmations.
  const [whatsAppNext, setWhatsAppNext] = useState(false);
  useEffect(() => {
    let active = true;
    candidateMessagesEnabled().then(value => { if (active) setMessagingEnabled(value); })
      .catch(() => { if (active) setMessagingEnabled(false); });
    return () => { active = false; };
  }, []);
  const [shareResult, setShareResult] = useState<ShareRouteResponse | null>(
    null,
  );
  const [editJobData, setEditJobData] = useState<Job | null>(null);
  const [pendingDeletedJobIds, setPendingDeletedJobIds] = useState<Set<number>>(new Set());
  const [isAddJobOpen, setIsAddJobOpen] = useState(false);
  const [reorderingRouteIndex, setReorderingRouteIndex] = useState<number | null>(null);
  const [removeJobTarget, setRemoveJobTarget] = useState<{
    routeIndex: number;
    jobId: number;
    partnerJobId?: number;
    tripLabel: string;
    driverName: string;
    expectedDriverId?: number;
    expectedLeg?: string;
  } | null>(null);
  // Round-trip removal: only the clicked leg unless the dispatcher picks both (the less destructive choice first).
  const [removeBothLegs, setRemoveBothLegs] = useState(false);
  const [isRemovingJob, setIsRemovingJob] = useState(false);
  const [removeAreaJobIds, setRemoveAreaJobIds] = useState<number[] | null>(null);
  const removalInFlight = useRef(false);

  const applyStagedRemovals = useCallback(async () => {
    if (pendingDeletedJobIds.size) {
      await removeRouteJobs(route.id, [...pendingDeletedJobIds]);
    }
    await fetchOptimization(route.id);
  }, [pendingDeletedJobIds, route.id, route.result?.routes, fetchOptimization]);

  const [undoStep, setUndoStep] = useState<UndoOperation | null>(null);
  const historyRequestRef = useRef(0);
  const undoInProgressRef = useRef(false);
  const [isUndoing, setIsUndoing] = useState(false);

  const refreshUndoHistory = useCallback(async () => {
    const requestNumber = ++historyRequestRef.current;
    try {
      const saved = await getOptimizationHistory(route.id);
      if (requestNumber !== historyRequestRef.current) return;
      const entry = saved.entries.find((item) => item.id === saved.next_undo_revision);
      setUndoStep(saved.next_undo_revision ? {
        id: saved.next_undo_revision,
        label: entry?.operation.replaceAll("_", " ") || "route change",
      } : null);
    } catch {
      if (requestNumber === historyRequestRef.current) setUndoStep(null);
    }
  }, [route.id]);

  useEffect(() => {
    setUndoStep(null);
    return () => { historyRequestRef.current += 1; };
  }, [route.id]);

  useEffect(() => {
    void refreshUndoHistory();
  }, [route.result, route.status, refreshUndoHistory]);

  const handleUndo = useCallback(async () => {
    if (undoInProgressRef.current || !undoStep) return;
    undoInProgressRef.current = true;
    setIsUndoing(true);
    try {
      message.loading({ content: `Undoing: ${undoStep.label}...`, key: "undo", duration: 0 });
      await undoOptimizationRevision(route.id, undoStep.id);
      await fetchOptimization(route.id);
      await fetchJobsByDate(route.scheduled_date);
      message.success({ content: `Undone: ${undoStep.label}`, key: "undo" });
    } catch (err: unknown) {
      const detail = isAxiosError<{ detail?: string }>(err) ? err.response?.data?.detail : undefined;
      message.error({ content: detail || (err instanceof Error ? err.message : "Failed to undo"), key: "undo" });
    } finally {
      await refreshUndoHistory();
      undoInProgressRef.current = false;
      setIsUndoing(false);
    }
  }, [undoStep, route.id, route.scheduled_date, fetchOptimization, fetchJobsByDate, refreshUndoHistory]);

  // Job Details Floating Card state
  const [selectedDrawerJob, setSelectedDrawerJob] = useState<{
    stopData: any;
    job: Job | null;
    driverName?: string;
    leg?: string;
    routeIndex?: number;
    stopIndex?: number;
    isUnassigned?: boolean;
  } | null>(null);
  const [savingPhoneVisibility, setSavingPhoneVisibility] = useState(false);

  const [pickupMove, setPickupMove] = useState<{ routeIndex: number; jobId: number } | null>(null);
  const [selectedMarkerId, setSelectedMarkerId] = useState<
    string | number | null
  >(null);

  // ── Depots & Additional Locations store state & visibility ──
  const { depots, initializeDepots } = useDepotStore();
  const {
    locationMappings,
    locationTypes,
    initializeLocationMappings,
    fetchLocationTypes,
  } = useLocationMappingStore();

  useEffect(() => {
    initializeDepots();
  }, [initializeDepots]);

  useEffect(() => {
    initializeLocationMappings();
    fetchLocationTypes();
  }, [initializeLocationMappings, fetchLocationTypes]);

  // ── Depots, Additional Locations & Stops visibility state (persisted to localStorage) ──
  const [showStops, setShowStops] = useState<boolean>(DEFAULT_MAP_OVERLAYS.stops);
  const [showDepots, setShowDepots] = useState<boolean>(DEFAULT_MAP_OVERLAYS.depots);
  const [showAdditionalLocations, setShowAdditionalLocations] = useState<boolean>(DEFAULT_MAP_OVERLAYS.additionalLocations);
  const [visibleLocationTypes, setVisibleLocationTypes] = useState<string[] | undefined>(undefined);
  const [isAdditionalTypesExpanded, setIsAdditionalTypesExpanded] = useState<boolean>(true);
  const [locationTypeSearch, setLocationTypeSearch] = useState("");
  const [isMapSettingsOpen, setIsMapSettingsOpen] = useState(false);
  const [showDriverWorkingTime, setShowDriverWorkingTime] = useState(DEFAULT_MAP_OVERLAYS.driverWorkingTime);

  useEffect(() => {
    const stored = getStoredMapOverlays();
    setShowStops(stored.stops);
    setShowDepots(stored.depots);
    setShowAdditionalLocations(stored.additionalLocations);
    setVisibleLocationTypes(stored.visibleLocationTypes);
    setShowDriverWorkingTime(stored.driverWorkingTime);
  }, []);

  const handleToggleDriverWorkingTime = useCallback((checked: boolean) => {
    setShowDriverWorkingTime(checked);
    try {
      const current = getStoredMapOverlays();
      localStorage.setItem(
        MAP_OVERLAYS_STORAGE_KEY,
        JSON.stringify({ ...current, driverWorkingTime: checked }),
      );
    } catch {}
  }, []);

  const handleToggleStops = useCallback((checked: boolean) => {
    setShowStops(checked);
    try {
      const current = getStoredMapOverlays();
      localStorage.setItem(
        MAP_OVERLAYS_STORAGE_KEY,
        JSON.stringify({ ...current, stops: checked })
      );
    } catch {}
  }, []);

  const handleToggleDepots = useCallback((checked: boolean) => {
    setShowDepots(checked);
    try {
      const current = getStoredMapOverlays();
      localStorage.setItem(
        MAP_OVERLAYS_STORAGE_KEY,
        JSON.stringify({ ...current, depots: checked })
      );
    } catch {}
  }, []);

  // Distinct location types aggregated from store options + active locations
  const availableLocationTypes = useMemo(() => {
    const typeMap = new Map<
      string,
      { value: string; label: string; count: number; color: string }
    >();

    const baseTypes =
      locationTypes.length > 0 ? locationTypes : LOCATION_TYPE_OPTIONS;
    baseTypes.forEach((t) => {
      const val = t.value.toLowerCase().replace(/\s+/g, "_");
      typeMap.set(val, {
        value: val,
        label:
          t.label ||
          val.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        count: 0,
        color: getLocationTypeColor(val),
      });
    });

    locationMappings.forEach((m) => {
      const raw = (m.type || m.location_type || "metro_station")
        .toLowerCase()
        .replace(/\s+/g, "_");
      if (!typeMap.has(raw)) {
        const matchedOpt = baseTypes.find(
          (opt) => opt.value === raw || opt.label.toLowerCase() === raw
        );
        typeMap.set(raw, {
          value: raw,
          label: matchedOpt
            ? matchedOpt.label
            : raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          count: 0,
          color: getLocationTypeColor(raw),
        });
      }
      const entry = typeMap.get(raw)!;
      entry.count += 1;
    });

    return Array.from(typeMap.values()).sort((a, b) => {
      if (a.value === "metro_station") return -1;
      if (b.value === "metro_station") return 1;
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
  }, [locationTypes, locationMappings]);

  const isTypeVisible = useCallback(
    (typeValue: string) => {
      if (visibleLocationTypes === undefined) return true;
      return visibleLocationTypes.includes(typeValue.toLowerCase());
    },
    [visibleLocationTypes]
  );

  const activeTypesCount = useMemo(() => {
    if (visibleLocationTypes === undefined) return availableLocationTypes.length;
    return availableLocationTypes.filter((t) => visibleLocationTypes.includes(t.value))
      .length;
  }, [availableLocationTypes, visibleLocationTypes]);

  const filteredLocationTypes = useMemo(() => {
    const query = locationTypeSearch.trim().toLowerCase();
    if (!query) return availableLocationTypes;

    return availableLocationTypes.filter((type) => {
      const normalizedValue = type.value.replace(/_/g, " ");
      return (
        type.label.toLowerCase().includes(query) ||
        normalizedValue.includes(query)
      );
    });
  }, [availableLocationTypes, locationTypeSearch]);

  const handleToggleAdditionalLocations = useCallback((checked: boolean) => {
    setShowAdditionalLocations(checked);
    if (checked) {
      setIsAdditionalTypesExpanded(true);
      setVisibleLocationTypes((prev) => {
        if (prev !== undefined && prev.length === 0) {
          const allVals = availableLocationTypes.map((t) => t.value);
          try {
            const current = getStoredMapOverlays();
            localStorage.setItem(
              MAP_OVERLAYS_STORAGE_KEY,
              JSON.stringify({
                ...current,
                additionalLocations: checked,
                visibleLocationTypes: allVals,
              })
            );
          } catch {}
          return allVals;
        }
        try {
          const current = getStoredMapOverlays();
          localStorage.setItem(
            MAP_OVERLAYS_STORAGE_KEY,
            JSON.stringify({ ...current, additionalLocations: checked })
          );
        } catch {}
        return prev;
      });
    } else {
      setLocationTypeSearch("");
      try {
        const current = getStoredMapOverlays();
        localStorage.setItem(
          MAP_OVERLAYS_STORAGE_KEY,
          JSON.stringify({ ...current, additionalLocations: checked })
        );
      } catch {}
    }
  }, [availableLocationTypes]);

  const handleToggleType = useCallback(
    (typeValue: string) => {
      const norm = typeValue.toLowerCase();
      setVisibleLocationTypes((prev) => {
        const currentList =
          prev !== undefined ? prev : availableLocationTypes.map((t) => t.value);
        const nextList = currentList.includes(norm)
          ? currentList.filter((v) => v !== norm)
          : [...currentList, norm];

        try {
          const current = getStoredMapOverlays();
          localStorage.setItem(
            MAP_OVERLAYS_STORAGE_KEY,
            JSON.stringify({ ...current, visibleLocationTypes: nextList })
          );
        } catch {}

        return nextList;
      });

      setShowAdditionalLocations((prevMaster) => {
        if (!prevMaster) {
          try {
            const current = getStoredMapOverlays();
            localStorage.setItem(
              MAP_OVERLAYS_STORAGE_KEY,
              JSON.stringify({ ...current, additionalLocations: true })
            );
          } catch {}
          return true;
        }
        return prevMaster;
      });
    },
    [availableLocationTypes]
  );

  const handleSelectAllTypes = useCallback(() => {
    const allVals = availableLocationTypes.map((t) => t.value);
    setVisibleLocationTypes(allVals);
    setShowAdditionalLocations(true);
    try {
      const current = getStoredMapOverlays();
      localStorage.setItem(
        MAP_OVERLAYS_STORAGE_KEY,
        JSON.stringify({
          ...current,
          additionalLocations: true,
          visibleLocationTypes: allVals,
        })
      );
    } catch {}
  }, [availableLocationTypes]);

  const handleDeselectAllTypes = useCallback(() => {
    setVisibleLocationTypes([]);
    try {
      const current = getStoredMapOverlays();
      localStorage.setItem(
        MAP_OVERLAYS_STORAGE_KEY,
        JSON.stringify({
          ...current,
          visibleLocationTypes: [],
        })
      );
    } catch {}
  }, []);

  // Map panel layout state & imperative refs
  const [mapViewState, setMapViewState] = useState<"normal" | "fullscreen" | "collapsed">("normal");
  // Where the map sits next to the trips. Remembered per browser; falls back to "map above".
  const [panelLayout, setPanelLayout] = useState<"stacked" | "side">(() => {
    try { return typeof window !== "undefined" && window.localStorage.getItem("syncnox.routeLayout") === "side" ? "side" : "stacked"; }
    catch { return "stacked"; }
  });
  const panelLayoutRef = useRef(panelLayout);
  panelLayoutRef.current = panelLayout;
  // Side by side, the trips need the width (time runs left to right), so the map gets the smaller share.
  const splitMap = panelLayout === "side" ? 38 : 60;
  const changePanelLayout = useCallback((next: "stacked" | "side") => {
    try { window.localStorage.setItem("syncnox.routeLayout", next); } catch {}
    setMapViewState("normal");
    setPanelLayout(next);
    setTimeout(() => window.dispatchEvent(new Event("resize")), 150);
  }, []);
  const mapPanelRef = useRef<ImperativePanelHandle>(null);
  const timelinePanelRef = useRef<ImperativePanelHandle>(null);

  const triggerMapResize = useCallback(() => {
    setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
    }, 150);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (mapViewState === "fullscreen") {
      mapPanelRef.current?.resize(splitMap);
      timelinePanelRef.current?.resize(100 - splitMap);
      setMapViewState("normal");
    } else {
      mapPanelRef.current?.resize(100);
      timelinePanelRef.current?.resize(0);
      setMapViewState("fullscreen");
    }
    triggerMapResize();
  }, [mapViewState, triggerMapResize, splitMap]);

  const handleToggleCollapse = useCallback(() => {
    if (mapViewState === "collapsed") {
      mapPanelRef.current?.resize(splitMap);
      timelinePanelRef.current?.resize(100 - splitMap);
      setMapViewState("normal");
    } else {
      mapPanelRef.current?.resize(0);
      timelinePanelRef.current?.resize(100);
      setMapViewState("collapsed");
    }
    triggerMapResize();
  }, [mapViewState, triggerMapResize, splitMap]);

  const revealMapSearch = useCallback(() => {
    if (mapViewState !== "collapsed") return;
    mapPanelRef.current?.resize(splitMap);
    timelinePanelRef.current?.resize(100 - splitMap);
    setMapViewState("normal");
    triggerMapResize();
  }, [mapViewState, triggerMapResize, splitMap]);

  const handlePanelLayout = useCallback((sizes: number[]) => {
    if (!sizes || sizes.length < 2) return;
    const mapSize = sizes[panelLayoutRef.current === "side" ? 1 : 0];
    if (mapSize >= 95) {
      setMapViewState("fullscreen");
    } else if (mapSize <= 5) {
      setMapViewState("collapsed");
    } else {
      setMapViewState("normal");
    }
  }, []);

  const [addStopRouteIndex, setAddStopRouteIndex] = useState<number | null>(
    null,
  );
  const targetRouteIndexRef = useRef<number | null>(null);
  const [changeVehicleRouteIndex, setChangeVehicleRouteIndex] = useState<number | null>(null);
  const [swapVehicleRouteIndex, setSwapVehicleRouteIndex] = useState<number | null>(null);
  const [swapDriverRouteIndex, setSwapDriverRouteIndex] = useState<
    number | null
  >(null);

  // Route focus: with 300+ stops across a dozen drivers the map is unreadable
  // when everything is drawn at full strength. Clicking any stop (or a driver
  // row) isolates that driver's route until focus is cleared.
  const [focusedRouteIndex, setFocusedRouteIndex] = useState<number | null>(
    null,
  );

  // Driver search & exact match state — filters both Timeline and Map routes
  const [driverSearch, setDriverSearch] = useState("");
  const [exactMatch, setExactMatch] = useState(false);

  const allowedRouteIndices = useMemo(() => {
    if (!route.result?.routes) return null;
    if (!driverSearch.trim()) return null;

    const indices = new Set<number>();
    route.result.routes.forEach((routeItem, index) => {
      const driverName = routeItem.team_member_name || "Driver name unavailable";
      if (isDriverMatch(driverName, driverSearch, exactMatch)) {
        indices.add(index);
      }
    });
    return indices;
  }, [route.result?.routes, driverSearch, exactMatch]);

  // Global Candidate & Job Search State — search UI is now inside the map (MapSearch component)

  // Index job details once per route/job update for the in-map search.
  const candidateIndex = useMemo(
    () => buildMapSearchIndex(route.result?.routes || [], jobs),
    [route.result?.routes, jobs],
  );

  const handleSelectCandidate = useCallback((item: (typeof candidateIndex)[0]) => {
    setFocusedRouteIndex(item.routeIndex);
    if (typeof item.stop.latitude === "number" && typeof item.stop.longitude === "number") {
      setCenter({ lat: item.stop.latitude, lng: item.stop.longitude });
    }
    const markerId = item.markerId;
    setSelectedMarkerId(markerId);
    setSelectedDrawerJob({
      stopData: item.stop,
      job: item.job,
      driverName: item.driverName,
      leg: item.leg,
      routeIndex: item.routeIndex,
      // Use the timeline-matching display number for the job details card header
      stopIndex: item.displayStopNumber,
    });
  }, []);

  const clearFocus = useCallback(() => {
    setFocusedRouteIndex(null);
    setSelectedDrawerJob(null);
    setSelectedMarkerId(null);
  }, []);

  // Escape clears focus or exits fullscreen.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (mapViewState === "fullscreen") {
          handleToggleFullscreen();
        } else if (focusedRouteIndex !== null) {
          clearFocus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mapViewState, focusedRouteIndex, clearFocus, handleToggleFullscreen]);

  // Focus indices point into route.result.routes — drop focus if the route set
  // changes underneath us (re-optimize, driver swap, stop add/remove).
  useEffect(() => {
    const routeCount = route.result?.routes?.length ?? 0;
    if (focusedRouteIndex !== null && focusedRouteIndex >= routeCount) {
      clearFocus();
    }
  }, [route.result?.routes, focusedRouteIndex, clearFocus]);

  useEffect(() => {
    setTempRouteName(route.route_name);
  }, [route.route_name]);

  const handleNameClick = () => {
    setIsEditingName(true);
  };

  const handleNameSave = async () => {
    if (tempRouteName.trim() === "" || tempRouteName === route.route_name) {
      setIsEditingName(false);
      setTempRouteName(route.route_name);
      return;
    }

    try {
      setIsSavingName(true);
      const updatedRoute = await updateOptimization(route.id, {
        route_name: tempRouteName,
      });
      updateRoute(updatedRoute);
      useOptimizationStore.setState(state => state.currentOptimization?.id === route.id
        ? { currentOptimization: { ...state.currentOptimization, route_name: updatedRoute.route_name } } : {});
      message.success("Route name updated successfully");
      setIsEditingName(false);
    } catch (error) {
      message.error("Failed to update route name");
      setTempRouteName(route.route_name);
    } finally {
      setIsSavingName(false);
    }
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.currentTarget.blur();
    }
  };

  const [sharingState, setSharingState] = useState<RouteSharingState | null>(null);
  const [checkingShareStatus, setCheckingShareStatus] = useState(true);
  const [shareStatusError, setShareStatusError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setCheckingShareStatus(true);
    setShareStatusError(false);
    getRouteSharingStatus(route.id, controller.signal).then(state => {
      if (!controller.signal.aborted) setSharingState(state);
    }).catch(() => {
      if (!controller.signal.aborted) setShareStatusError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setCheckingShareStatus(false);
    });
    return () => controller.abort();
  }, [route.id, route.result, route.route_name, shareResult?.last_shared_at]);

  const shareInFlight = useRef(false);
  const handleShareToApp = async (driverId?: number, optimizationId = route.id) => {
    if (shareInFlight.current) return;
    shareInFlight.current = true;
    setIsSharing(true);
    setSharingDriverId(driverId ?? null);
    try {
      const result = await shareOptimizationRoutes(optimizationId, driverId);
      if (optimizationId === route.id) {
        setSharingState({ last_shared_at: result.last_shared_at, sharing_status: result.sharing_status });
      }
      setShareResult(result);
    } catch (err: any) {
      const detail =
        (typeof err?.detail === "string" ? err.detail : undefined) ??
        err?.response?.data?.detail ??
        "Failed to share routes. Please try again.";
      message.error(detail);
    } finally {
      shareInFlight.current = false;
      setIsSharing(false);
      setSharingDriverId(null);
    }
  };

  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  // One entry per person with stops on this plan, in plan order.
  const shareDrivers = useMemo<ShareDriverOption[]>(() => {
    const byId = new Map<number, ShareDriverOption>();
    (route.result?.routes ?? []).forEach(trip => {
      const id = trip.team_member_id;
      if (!id || !(trip.stops ?? []).some((stop: any) => stop.job_id != null)) return;
      const entry = byId.get(id) ?? { id, name: trip.team_member_name || `Team member #${id}`, trips: 0, stops: 0, firstStart: null };
      entry.trips += 1;
      entry.stops += getGroupedStopsCount(trip.stops);
      const first = (trip.stops ?? []).find((stop: any) => stop.arrival_time)?.arrival_time ?? null;
      if (first && (!entry.firstStart || first < entry.firstStart)) entry.firstStart = first;
      byId.set(id, entry);
    });
    return [...byId.values()];
  }, [route.result?.routes]);

  /** Everyone → one plan-wide share. A subset → one share per person, results combined. */
  const handleShareSelected = async (driverIds: number[], everyone: boolean) => {
    if (everyone) { setShareDialogOpen(false); await handleShareToApp(); return; }
    if (shareInFlight.current) return;
    shareInFlight.current = true;
    setIsSharing(true);
    const routes = route.result?.routes ?? [];
    let combined: ShareRouteResponse | null = null;
    const failed: ShareRouteResponse["skipped_drivers"] = [];
    try {
      for (const driverId of driverIds) {
        const routeIndex = routes.findIndex(trip => trip.team_member_id === driverId);
        const target = getDriverShareTarget(routes, routeIndex, route.id);
        if (!target) continue;
        setSharingDriverId(driverId);
        try {
          const result = await shareOptimizationRoutes(target.optimizationId, driverId);
          if (target.optimizationId === route.id) {
            setSharingState({ last_shared_at: result.last_shared_at, sharing_status: result.sharing_status });
          }
          combined = combined ? {
            ...result,
            shared_count: combined.shared_count + result.shared_count,
            driver_ids: [...combined.driver_ids, ...result.driver_ids],
            online_drivers: [...combined.online_drivers, ...result.online_drivers],
            skipped_drivers: [...combined.skipped_drivers, ...(result.skipped_drivers ?? [])],
            notifications_pending: combined.notifications_pending || result.notifications_pending,
          } : { ...result, skipped_drivers: [...(result.skipped_drivers ?? [])] };
        } catch (err: any) {
          const name = shareDrivers.find(driver => driver.id === driverId)?.name ?? `Team member #${driverId}`;
          failed.push({ driver_id: driverId, driver_name: name, route_ids: [],
            reason: (typeof err?.detail === "string" ? err.detail : undefined) ?? err?.response?.data?.detail ?? "Sharing failed" });
        }
      }
      if (combined || failed.length) {
        setShareResult({
          ...(combined ?? { last_shared_at: sharingState?.last_shared_at ?? null, sharing_status: sharingState?.sharing_status ?? null,
            shared_count: 0, driver_ids: [], online_drivers: [], skipped_drivers: [] } as unknown as ShareRouteResponse),
          skipped_drivers: [...(combined?.skipped_drivers ?? []), ...failed],
        });
      }
      setShareDialogOpen(false);
    } finally {
      shareInFlight.current = false;
      setIsSharing(false);
      setSharingDriverId(null);
    }
  };

  const handleShareDriver = (routeIndex: number) => {
    const target = getDriverShareTarget(route.result?.routes ?? [], routeIndex, route.id);
    if (target) void handleShareToApp(target.driverId, target.optimizationId);
  };

  // Clear route focus if the focused route gets filtered out by driver search
  useEffect(() => {
    if (
      focusedRouteIndex !== null &&
      allowedRouteIndices !== null &&
      !allowedRouteIndices.has(focusedRouteIndex)
    ) {
      clearFocus();
    }
  }, [focusedRouteIndex, allowedRouteIndices, clearFocus]);

  const routePolylines = useMemo(() => {
    return generateRoutePolylines(route, focusedRouteIndex, allowedRouteIndices);
  }, [route, focusedRouteIndex, allowedRouteIndices]);

  // Registered Depots map markers
  const registeredDepotMarkers = useMemo<MarkerData[]>(() => {
    if (!showDepots) return [];
    return depots
      .filter((d) => {
        const lat = Number(d.location?.lat ?? (d as any).latitude);
        const lng = Number(d.location?.lng ?? (d as any).longitude);
        return !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;
      })
      .map((d) => {
        const lat = Number(d.location?.lat ?? (d as any).latitude);
        const lng = Number(d.location?.lng ?? (d as any).longitude);
        const addr =
          typeof d.address === "string"
            ? d.address
            : d.address?.formatted_address ||
              [d.address?.street, d.address?.city].filter(Boolean).join(", ") ||
              "Operational Base";
        return {
          id: `depot-${d.id}`,
          position: { lat, lng },
          title: `${d.name} (Depot)`,
          description: addr,
          isDepot: true,
          color: "#003220",
          zIndex: 99999,
          jobData: {
            id: d.id,
            name: d.name,
            address: addr,
            is_depot: true,
          },
        };
      });
  }, [depots, showDepots]);

  // Additional Locations map markers (filtered by enabled types)
  const additionalLocationMarkers = useMemo<MarkerData[]>(() => {
    if (!showAdditionalLocations) return [];
    return locationMappings
      .filter((m) => {
        const lat = Number(m.latitude);
        const lng = Number(m.longitude);
        if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) return false;
        const raw = (m.type || m.location_type || "metro_station")
          .toLowerCase()
          .replace(/\s+/g, "_");
        return isTypeVisible(raw);
      })
      .map((m) => {
        const raw = (m.type || m.location_type || "metro_station")
          .toLowerCase()
          .replace(/\s+/g, "_");
        const matchedType = availableLocationTypes.find((t) => t.value === raw);
        const typeLabel = matchedType
          ? matchedType.label
          : raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        const markerColor = getLocationTypeColor(raw);
        const addr =
          m.address ||
          [m.address, m.city].filter(Boolean).join(", ") ||
          "No address set";
        return {
          id: `loc-${m.id}`,
          position: { lat: Number(m.latitude), lng: Number(m.longitude) },
          title: `${m.name} (${typeLabel})`,
          description: addr,
          isAdditionalLocation: true,
          locationType: raw,
          color: markerColor,
          zIndex: 99999,
          jobData: {
            id: m.id,
            name: m.name,
            type: raw,
            location_type: typeLabel,
            address: addr,
            city: m.city,
            aliases: m.aliases,
            is_location_mapping: true,
          },
        };
      });
  }, [
    locationMappings,
    showAdditionalLocations,
    isTypeVisible,
    availableLocationTypes,
  ]);

  // Total non-depot stops count across all routes
  const totalStopsCount = useMemo(() => {
    if (!route?.result?.routes) return 0;
    return route.result.routes.reduce(
      (acc, r) => acc + getGroupedStopsCount(r.stops),
      0
    );
  }, [route]);

  // Route stop markers (accounting for depot & stops visibility)
  const routeMarkers = useMemo<MarkerData[]>(() => {
    const rawMarkers = generateMapMarkers(route, jobs, allowedRouteIndices, pendingDeletedJobIds);
    return rawMarkers.filter((m) => {
      if (m.isDepot) {
        if (!showDepots) return false;
      } else {
        if (!showStops) return false;
      }
      return true;
    });
  }, [route, jobs, allowedRouteIndices, pendingDeletedJobIds, showDepots, showStops]);

  const allMarkers = useMemo<MarkerData[]>(() => {
    return [...routeMarkers, ...registeredDepotMarkers, ...additionalLocationMarkers];
  }, [routeMarkers, registeredDepotMarkers, additionalLocationMarkers]);

  const unassignedJobMarker = useMemo(() =>
    selectedDrawerJob?.isUnassigned ? getUnassignedJobMarker(selectedDrawerJob.job) : null,
  [selectedDrawerJob]);

  const [journeyLocation, setJourneyLocation] = useState<{ stopData: unknown; marker: MarkerData } | null>(null);
  const journeyMarker = selectedDrawerJob && journeyLocation && journeyLocation.stopData === selectedDrawerJob.stopData
    ? journeyLocation.marker : null;

  // The temporary unassigned pin stays visible even while a route is focused.
  const markers = useMemo<MarkerData[]>(() => {
    const visible = focusedRouteIndex === null ? allMarkers : allMarkers.filter((m) => {
      if (m.routeIndex !== undefined) {
        return m.routeIndex === focusedRouteIndex;
      }
      return true;
    });
    const pointer = journeyMarker || unassignedJobMarker;
    return pointer ? [...visible, pointer] : visible;
  }, [allMarkers, focusedRouteIndex, unassignedJobMarker, journeyMarker]);

  // Derived from the full marker set so focusing a route doesn't yank the map
  // to a new default centre.
  const initialCenter = useMemo<google.maps.LatLngLiteral>(() => {
    return allMarkers[0]?.position ?? { lat: 37.7749, lng: -122.4194 };
  }, [allMarkers]);

  const [center, setCenter] =
    useState<google.maps.LatLngLiteral>(initialCenter);

  useEffect(() => {
    setCenter(initialCenter);
  }, [initialCenter]);

  const handleOpenUnassignedJob = useCallback((job: Job) => {
    const location = getJobMapLocation(job);
    if (location) setCenter(location);
    setSelectedMarkerId(null);
    // Match stop selection: enlarge the pin and restart its brief bounce,
    // including when the same unassigned job is clicked again.
    if (location) {
      setTimeout(() => {
        setSelectedMarkerId(`unassigned-job-${job.id}`);
      }, 0);
    }
    setSelectedDrawerJob({
      stopData: {
        ...job, job_id: job.id, stop_type: "unassigned",
        address_formatted: job.pick_up_address || job.worker_shuttle_detail?.pick_up_address
          || job.address_formatted || job.pickup_delivery_detail?.address_formatted,
      },
      job, isUnassigned: true,
    });
  }, []);

  const handleShowJobLocation = (kind: JourneyLocationKind) => {
    if (!selectedDrawerJob) return;
    const stops = selectedDrawerJob.routeIndex === undefined ? []
      : route.result?.routes?.[selectedDrawerJob.routeIndex]?.stops || [];
    const point = getJobJourneyMapPoint(selectedDrawerJob.job, kind, selectedDrawerJob.stopData, stops);
    if (!point) {
      message.info(`No map coordinates are available for this ${kind} location.`);
      return;
    }
    if (mapViewState === "collapsed") handleToggleCollapse();
    const id = `job-location-${selectedDrawerJob.job?.id ?? selectedDrawerJob.stopData?.job_id}-${kind}`;
    setJourneyLocation({ stopData: selectedDrawerJob.stopData, marker: {
      id, position: point.position, title: point.address || `${kind === "pickup" ? "Pickup" : "Dropoff"} location`,
      description: point.address, iconLabel: kind === "pickup" ? "P" : "D",
      stopType: kind, color: kind === "pickup" ? "#047857" : "#2563eb", zIndex: 1000001,
    } });
    setCenter(point.position);
    setSelectedMarkerId(null);
    setTimeout(() => setSelectedMarkerId(id), 0);
  };

  useEffect(() => {
    if (!requestedJobDetailsId) return;
    const job = jobs.find(item => item.id === requestedJobDetailsId);
    if (!job) return;
    handleOpenUnassignedJob(job);
    onRequestedJobDetailsOpened?.();
  }, [jobs, requestedJobDetailsId, onRequestedJobDetailsOpened, handleOpenUnassignedJob]);

  const focusedRoute =
    focusedRouteIndex !== null
      ? route.result?.routes?.[focusedRouteIndex]
      : undefined;

  const assignedTableJobs = useMemo(
    () => getAssignedRouteJobs(route, jobs, focusedRouteIndex, allowedRouteIndices),
    [route, jobs, focusedRouteIndex, allowedRouteIndices],
  );
  const unassignedTableJobs = useMemo(() => getUnassignedRouteJobs(route, jobs), [route, jobs]);
  const [comparingStops, setComparingStops] = useState(false);
  const [comparisonKeys, setComparisonKeys] = useState<string[]>([]);
  const compareButtonRef = useRef<HTMLButtonElement>(null);
  const comparisonItems = useMemo(() => buildMapCompareItems(candidateIndex, unassignedTableJobs), [candidateIndex, unassignedTableJobs]);
  const comparisonItemsByKey = useMemo(() => new Map(comparisonItems.map(item => [item.key, item])), [comparisonItems]);
  const selectedComparisonItems = useMemo(() => comparisonKeys.flatMap(key => {
    const item = comparisonItemsByKey.get(key);
    return item?.marker ? [item] : [];
  }), [comparisonKeys, comparisonItemsByKey]);
  const comparisonMarkers = useMemo<MarkerData[]>(() => selectedComparisonItems.map((item, index) => ({
    ...item.marker!, iconLabel: String(index + 1),
  })), [selectedComparisonItems]);
  const comparisonPoints = useMemo(() => comparisonMarkers.map(marker => marker.position), [comparisonMarkers]);

  useEffect(() => {
    setComparingStops(false);
    setComparisonKeys([]);
  }, [route.id]);

  useEffect(() => {
    if (isJobsLoading) return;
    setComparisonKeys(current => {
      const available = current.filter(key => comparisonItemsByKey.get(key)?.marker);
      return available.length === current.length ? current : available;
    });
  }, [comparisonItemsByKey, isJobsLoading]);

  const toggleComparisonItem = useCallback((key: string) => {
    setComparisonKeys(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key]);
    setSelectedMarkerId(null);
  }, []);
  const tableTeamsMap = useMemo(() => ({
    ...Object.fromEntries(teams.map(team => [team.id, team.name])),
    ...Object.fromEntries((route.result?.routes || []).map(trip => [trip.team_member_id, trip.team_member_name])),
  }), [teams, route.result?.routes]);
  const isWorkerShuttle = route.result?.routes?.some(trip => trip.leg !== undefined)
    || jobs.some(job => job.template_type === "worker_shuttle" || Boolean(job.worker_shuttle_detail));
  const handleOpenTableJob = useCallback((job: Job) => {
    if (unassignedTableJobs.some(item => item.id === job.id)) {
      handleOpenUnassignedJob(job);
      return;
    }
    const match = candidateIndex.find(item => Number(item.jobId) === job.id
      && (focusedRouteIndex === null || item.routeIndex === focusedRouteIndex)
      && (allowedRouteIndices === null || allowedRouteIndices.has(item.routeIndex)));
    if (match) handleSelectCandidate(match);
  }, [candidateIndex, focusedRouteIndex, allowedRouteIndices, handleSelectCandidate, unassignedTableJobs, handleOpenUnassignedJob]);

  // Focusing from the timeline recenters the map on that route, otherwise the
  // dispatcher can end up staring at an empty area with everything else gray.
  const handleFocusRoute = (routeIndex: number) => {
    setFocusedRouteIndex(routeIndex);
    const firstStop = route.result?.routes?.[routeIndex]?.stops?.find(
      (s) => typeof s.latitude === "number" && typeof s.longitude === "number",
    );
    if (firstStop) {
      setCenter({ lat: firstStop.latitude, lng: firstStop.longitude });
    }
  };

  const handleViewVehicleTrip = (assignment: VehicleAssignment) => {
    if (!route.result?.routes?.[assignment.routeIndex]) return;
    setDriverSearch("");
    setSelectedDrawerJob(null);
    setDetailView("timeline");
    handleFocusRoute(assignment.routeIndex);
    if (mapViewState === "fullscreen") handleToggleFullscreen();
    // Reveal the timeline before its existing selected-stop effect measures it.
    setSelectedMarkerId(null);
    requestAnimationFrame(() => setSelectedMarkerId(`${assignment.routeIndex}-${assignment.startStopIndex}`));
  };

  const handleStopClick = (
    stop: any,
    routeIndex: number,
    displayStopNumber: number,
  ) => {
    setFocusedRouteIndex(routeIndex);

    const routeItem = route.result?.routes?.[routeIndex];

    // 1. First search targetMarker by routeIndex and sequenceNumber (displayStopNumber)
    let targetMarker = allMarkers.find(
      (m) =>
        m.routeIndex === routeIndex &&
        m.sequenceNumber === displayStopNumber,
    );

    // 2. If not found by sequenceNumber, search by coordinates & routeIndex
    if (!targetMarker) {
      targetMarker = allMarkers.find((m) => {
        if (m.routeIndex !== routeIndex) return false;
        const latStr = typeof stop.latitude === "number" ? stop.latitude.toFixed(4) : null;
        const lngStr = typeof stop.longitude === "number" ? stop.longitude.toFixed(4) : null;
        const mLatStr = m.position.lat.toFixed(4);
        const mLngStr = m.position.lng.toFixed(4);
        return (
          latStr !== null &&
          lngStr !== null &&
          latStr === mLatStr &&
          lngStr === mLngStr
        );
      });
    }

    const markerId = targetMarker
      ? String(targetMarker.id)
      : `${routeIndex}-0`;

    const lat = targetMarker?.position.lat ?? stop.latitude;
    const lng = targetMarker?.position.lng ?? stop.longitude;

    if (typeof lat === "number" && typeof lng === "number") {
      setCenter({ lat, lng });
    }

    // Reset temporarily then set selectedMarkerId to ensure animation triggers and map highlights the marker
    setSelectedMarkerId(null);
    setTimeout(() => {
      setSelectedMarkerId(markerId);
    }, 0);

    // Find corresponding job object
    const jobId = stop.job_id || stop.id;
    const matchedJob = jobs.find((j) => j.id === jobId) || stop.job || (targetMarker?.jobData as Job) || null;
    const driverName = routeItem?.team_member_name || "Driver name unavailable";

    setSelectedDrawerJob({
      stopData: stop,
      job: matchedJob,
      driverName,
      leg: routeItem?.leg,
      routeIndex,
      stopIndex: displayStopNumber,
    });
  };

  const handleMarkerSelect = (markerId: string | number | null) => {
    setSelectedMarkerId(markerId);
    if (!markerId) {
      setSelectedDrawerJob(null);
      return;
    }

    const markerIdStr = String(markerId);
    if (markerIdStr.startsWith("unassigned-job-") || markerIdStr.startsWith("job-location-")) return;
    if (markerIdStr.startsWith("depot-") || markerIdStr.startsWith("loc-")) {
      setSelectedDrawerJob(null);
      return;
    }

    // Marker ids are `${routeIndex}-${stopIndex}`. Resolving the stop by index
    // (rather than searching by job_id) keeps pickup and drop-off apart for
    // shuttle jobs, which appear twice in the same route.
    const [routeIndexStr, stopIndexStr] = markerIdStr.split("-");
    const routeIndex = Number(routeIndexStr);
    const stopIndex = Number(stopIndexStr);
    const routeItem = route.result?.routes?.[routeIndex];
    const stop = routeItem?.stops?.[stopIndex];
    if (!routeItem || !stop) return;

    setFocusedRouteIndex(routeIndex);

    const foundMarker = allMarkers.find(
      (m) => String(m.id) === String(markerId),
    );
    const matchedJob =
      jobs.find((j) => j.id === stop.job_id) ||
      (foundMarker?.jobData as Job) ||
      null;

    const displayStopNumber =
      getRouteStopDisplay(routeItem).byRawIndex.get(stopIndex)?.displayStopNumber ?? 0;

    setSelectedDrawerJob({
      stopData: stop,
      job: matchedJob,
      driverName: routeItem.team_member_name || "Driver name unavailable",
      leg: routeItem.leg,
      routeIndex,
      stopIndex: displayStopNumber,
    });
  };

  const handleExportRoutes = () => {
    setShowPreview(true);
  };

  const depotRouteIndex = selectedDrawerJob?.routeIndex;
  const selectedDepot = selectedDrawerJob?.stopData;
  const selectedRoute = depotRouteIndex !== undefined ? route.result?.routes?.[depotRouteIndex] : undefined;
  const depotRoute = ["depot", "depot_start", "depot_end"].includes(selectedDepot?.stop_type)
    && selectedRoute?.team_member_name === selectedDrawerJob?.driverName
    && selectedRoute?.stops.some(stop => stop.stop_type === selectedDepot.stop_type
      && stop.arrival_time === selectedDepot.arrival_time)
    ? selectedRoute : undefined;
  const depotJobId = depotRoute?.stops.find(stop => stop.job_id != null)?.job_id;
  const changePhoneVisibility = depotRoute && (depotJobId != null || depotRoute.route_id != null) && depotRouteIndex !== undefined
    ? async (checked: boolean) => {
      const sourcePlanId = depotRoute.source_optimization_id ?? route.id;
      setSavingPhoneVisibility(true);
      try {
        await updateCandidatePhoneVisibility(sourcePlanId, depotRoute.source_route_index ?? depotRouteIndex, checked, {
          driverId: depotRoute.team_member_id,
          jobId: depotJobId,
          routeId: depotRoute.route_id,
          leg: depotRoute.source_optimization_id == null ? depotRoute.leg : depotRoute.source_leg,
        });
        try {
          if (useOptimizationStore.getState().currentOptimization?.id === route.id) await fetchOptimization(route.id);
        } catch {
          message.warning("Setting saved. Refresh the plan to see the updated switch.");
        }
      } catch (error) {
        const detail: unknown = isAxiosError(error) ? error.response?.data?.detail : undefined;
        message.error(typeof detail === "string" ? detail : "Could not save candidate phone visibility.");
      } finally {
        setSavingPhoneVisibility(false);
      }
    } : undefined;

  // ── Route Operations handlers ──

  const createPlanJobs = useCallback(async (
    payload: Record<string, unknown>, token: string, targetIndex?: number,
  ) => {
    const trip = targetIndex !== undefined ? route.result?.routes?.[targetIndex] : undefined;
    if (targetIndex !== undefined && !trip) throw new Error("The selected route is unavailable. Refresh the plan.");
    const response = await createJobsInPlan(route.id, payload, token, trip ? {
      route_index: targetIndex!, expected_driver_id: trip.team_member_id, expected_leg: trip.leg,
    } : undefined);
    if (!response.success) throw new Error(response.message || "Unable to add jobs to this plan.");
    response.jobs.forEach(job => useJobsStore.getState().patchJobLocally(job));
    useOptimizationStore.setState(state => state.currentOptimization?.id === route.id ? {
      currentOptimization: { ...state.currentOptimization, result: response.result, job_ids: response.job_ids },
    } : {});
    if (trip && new Set(response.jobs.map(job => job.route_id)).size > 1) {
      // Show both of this driver's directional trips after adding a round trip.
      setFocusedRouteIndex(null);
      setDriverSearch(trip.team_member_name || "");
      setExactMatch(true);
    }
    void refreshUndoHistory();
    message.success(response.message);
    return response.jobs;
  }, [route.id, route.result?.routes, refreshUndoHistory]);

  const refreshAfterRemoval = useCallback(async (removedIds: number[]) => {
    const results = await Promise.allSettled([
      fetchOptimization(route.id), fetchJobsByIds(route.job_ids || removedIds), refreshUndoHistory(),
    ]);
    if (results.some(result => result.status === "rejected") || useJobsStore.getState().error) {
      message.warning("Removal saved. Refresh the plan to load the latest details.");
    }
  }, [route.id, route.job_ids, fetchOptimization, fetchJobsByIds, refreshUndoHistory]);

  const handleRemoveJob = useCallback(
    (routeIndex: number, jobId: number, _stopType?: string, driverName?: string) => {
      if (removalInFlight.current) return;
      const routeData = route.result?.routes?.[routeIndex];
      if (!routeData?.stops?.some(stop => stop.job_id === jobId)) {
        message.error("This job's route changed. Refresh the plan.");
        return;
      }
      setSelectedDrawerJob(null);
      const dName = driverName || routeData.team_member_name || "Driver";
      const selectedJob = jobs.find(job => job.id === jobId);
      if (!selectedJob) {
        message.error("Job details are still loading. Please retry.");
        return;
      }
      // One dialog for every removal: a round-trip booking offers this leg or both, any other job is a single choice.
      const roundTrip = isRoundTripBooking(selectedJob);
      setRemoveBothLegs(false);
      setRemoveJobTarget({ routeIndex, jobId,
        partnerJobId: roundTrip ? findRoundTripPartner(selectedJob, jobs)?.id : undefined,
        tripLabel: selectedJob?.job_type === "return_only" ? "return" : "outbound",
        driverName: dName, expectedDriverId: routeData.team_member_id, expectedLeg: routeData.leg,
      });
    }, [route.id, route.result?.routes, jobs, refreshAfterRemoval],
  );

  const handleRoundTripRemoval = useCallback(async (removeBothLegs: boolean) => {
    const target = removeJobTarget;
    if (!target || removalInFlight.current) return;
    removalInFlight.current = true;
    setIsRemovingJob(true);
    try {
      const response = await removeStopFromRoute(route.id, target.routeIndex, target.jobId, undefined, {
        removeBothLegs, expectedDriverId: target.expectedDriverId, expectedLeg: target.expectedLeg,
      });
      if (!response.success) throw new Error(response.message || "Removal failed");
      await refreshAfterRemoval(response.removed_job_ids || [target.jobId]);
      setRemoveJobTarget(null);
      message.success(removeBothLegs ? "Both trips moved to Unassigned" : target.partnerJobId ? `The ${target.tripLabel} trip moved to Unassigned` : "Job moved to Unassigned");
    } catch (error: any) {
      message.error(error?.response?.data?.detail || error?.message || "Failed to remove job");
    } finally {
      removalInFlight.current = false;
      setIsRemovingJob(false);
    }
  }, [removeJobTarget, route.id, refreshAfterRemoval]);

  const handleReorderStops = useCallback(
    async (
      routeIndex: number,
      orderedJobIds: number[],
      orderedStopIndices?: number[],
      orderedStops?: any[],
    ) => {

      const originalSnapshot = route;

      // ── Instant Optimistic Update ─────────────────────────────────────────
      // Immediately reflect the new stop sequence so the UI updates with 0 latency!
      if (orderedStopIndices && orderedStopIndices.length > 0 && route.result?.routes) {
        try {
          const targetRoute = route.result.routes[routeIndex];
          if (targetRoute && targetRoute.stops) {
            const reorderedJobStops = orderedStopIndices
              .map((idx) => targetRoute.stops[idx])
              .filter(Boolean);
            let jobCursor = 0;
            const reorderedStops = targetRoute.stops.map((s: any) => {
              const isDepot =
                s.stop_type === "depot" ||
                s.stop_type === "depot_start" ||
                s.stop_type === "depot_end";
              if (!isDepot && s.job_id && jobCursor < reorderedJobStops.length) {
                return reorderedJobStops[jobCursor++];
              }
              return s;
            });

            const updatedRoutes = [...route.result.routes];
            updatedRoutes[routeIndex] = {
              ...targetRoute,
              stops: reorderedStops,
            };

            const updatedResult = {
              ...route.result,
              routes: updatedRoutes,
            };

            useOptimizationStore.setState({
              currentOptimization: {
                ...route,
                result: updatedResult,
              },
            });
          }
        } catch (e) {
          console.warn("Optimistic update error:", e);
        }
      }

      setReorderingRouteIndex(routeIndex);

      try {
        const res = await reorderRouteStops(
          route.id,
          routeIndex,
          orderedJobIds,
          orderedStopIndices,
          orderedStops,
        );
        if (res.success) {
          message.success(res.message || "Stops reordered successfully!");

          await fetchOptimization(route.id);
        }
      } catch (error: any) {
        // Rollback optimistic update on failure
        useOptimizationStore.setState({
          currentOptimization: originalSnapshot,
        });
        message.error(
          error?.response?.data?.detail || "Failed to reorder stops",
        );
      } finally {
        setReorderingRouteIndex(null);
      }
    },
    [route, fetchOptimization],
  );

  const handleSaveAndReOptimize = useCallback(
    async (
      routeIndex: number,
      orderedJobIds: number[],
      orderedStopIndices?: number[],
      orderedStops?: any[],
    ) => {
      const driverName =
        route.result?.routes?.[routeIndex]?.team_member_name || "Driver";

      try {
        // Save the new stop order and recalculate ETAs & polylines
        const res = await reorderRouteStops(
          route.id,
          routeIndex,
          orderedJobIds,
          orderedStopIndices,
          orderedStops,
        );
        if (res.success) {
          // Save removals through route history before reoptimization.
          if (pendingDeletedJobIds.size > 0) {
            await applyStagedRemovals();

          }

          setOptimizationResult("processing");
          const targetSourceOptId =
            route.result?.routes?.[routeIndex]?.source_optimization_id || route.id;
          const reoptRes = await reOptimizeRoute(route.id, routeIndex);
          if (reoptRes.success) {
            setPendingDeletedJobIds(new Set());

            if (!reoptRes.is_async && reoptRes.result && targetSourceOptId === route.id) {
              setOptimizationResult("completed", reoptRes.result);
            } else if (reoptRes.is_async || !reoptRes.result) {
              await waitUntilComplete(targetSourceOptId);
            }
            if (targetSourceOptId !== route.id) {
              await fetchOptimization(route.id);
            }
            message.success({ content: `${driverName}'s route re-optimized successfully!`, key: "save_reopt" });
          } else {
            await fetchOptimization(route.id);
            message.success({ content: "Stop order saved!", key: "save_reopt" });
          }
        }
      } catch (error: any) {
        const errorMessage = manualRoutingError(error);
        message.error({ content: errorMessage, key: "save_reopt" });
        const current = useOptimizationStore.getState().currentOptimization;
        if (current?.id === route.id) {
          setOptimizationResult(current.status === "completed" || error?.response?.status === 409 ? "completed" : "failed", undefined, errorMessage);
        }
      }
    },
    [route.id, route.result, fetchOptimization, setOptimizationResult, pendingDeletedJobIds, applyStagedRemovals, waitUntilComplete],
  );

  const handleReverseRoute = useCallback(
    async (routeIndex: number) => {
      const driverName =
        route.result?.routes?.[routeIndex]?.team_member_name || "Driver";
      Modal.confirm({
        title: "Reverse Route",
        content: `Reverse the stop order for ${driverName}'s route?`,
        okText: "Reverse",
        okButtonProps: { style: { backgroundColor: "#003220" } },
        onOk: async () => {
          try {
            const res = await reverseRoute(route.id, routeIndex);
            if (res.success) {
              message.success(res.message);

              await fetchOptimization(route.id);
            }
          } catch (error: any) {
            message.error(
              error?.response?.data?.detail || "Failed to reverse route",
            );
          }
        },
      });
    },
    [route.id, route.result?.routes, fetchOptimization],
  );

  // Re-optimize one trip: a real dialog with the two choices side by side, instead of a confirm with a hidden checkbox.
  const [reoptimizeTarget, setReoptimizeTarget] = useState<{
    routeIndex: number;
    keepOrder: boolean;
    keepEditedTimes: boolean;
  } | null>(null);
  const [reoptimizeRunning, setReoptimizeRunning] = useState(false);
  // What the progress overlay says while the optimizer works: set by whichever action started it.
  const [progressInfo, setProgressInfo] = useState<{ title: string; context?: string; activities: string[] } | null>(null);
  const planActivities = (routeIndex: number | null, keepOrder: boolean) => {
    const trips = routeIndex === null ? (route.result?.routes ?? []) : [route.result?.routes?.[routeIndex]].filter(Boolean);
    const jobs = new Set(trips.flatMap((trip: any) => (trip.stops ?? []).map((stop: any) => stop.job_id).filter((id: any) => id != null))).size;
    return [
      keepOrder ? `Keeping your stop order for ${jobs} jobs` : `Trying different stop orders for ${jobs} jobs`,
      "Using current travel times between stops",
      "Checking drivers' working hours",
      "Fitting passengers into the seats each vehicle has",
      isWorkerShuttle ? "Checking that everyone arrives before their shift starts" : "Keeping each stop inside its time window",
    ];
  };
  const handleReOptimize = useCallback((routeIndex: number) => {
    const addedJobIds = getAddedJobIds(route.result);
    const hasPendingAddition = route.result?.routes?.[routeIndex]?.stops?.some(stop =>
      stop.job_id != null && addedJobIds.has(stop.job_id)
      && stop.needs_optimization !== false && !pendingDeletedJobIds.has(stop.job_id)
    );
    setReoptimizeTarget({ routeIndex, keepOrder: false, keepEditedTimes: !hasPendingAddition });
  }, [route.result, pendingDeletedJobIds]);
  const runReOptimize = useCallback(
    async (routeIndex: number, preserveOrder: boolean, preserveEditedEtas = true) => {
      const driverName =
        route.result?.routes?.[routeIndex]?.team_member_name || "Driver";
      {
        {
          try {
          // Save removals through route history before reoptimization.
            if (pendingDeletedJobIds.size > 0) {
              await applyStagedRemovals();

            }

            setOptimizationResult("processing");
            const targetSourceOptId =
              route.result?.routes?.[routeIndex]?.source_optimization_id || route.id;
            const res = await reOptimizeRoute(route.id, routeIndex, preserveOrder, preserveEditedEtas);
            if (res.success) {
              if (!res.is_async && res.result) {
                if (targetSourceOptId !== route.id) {
                  await fetchOptimization(route.id);
                } else {
                  setOptimizationResult("completed", res.result);
                }
                setPendingDeletedJobIds(new Set());
                message.success(res.message);
                return;
              }
              setPendingDeletedJobIds(new Set());
              // Wait for the dispatch WebSocket completion event

              await waitUntilComplete(targetSourceOptId);
              if (targetSourceOptId !== route.id) {
                await fetchOptimization(route.id);
              }
              message.success({ content: `${driverName}'s route re-optimized!`, key: "reopt" });
            }
          } catch (error: any) {
            const errorMessage = manualRoutingError(error);
            message.error({ content: errorMessage, key: "reopt" });
            const current = useOptimizationStore.getState().currentOptimization;
            if (current?.id === route.id) {
              setOptimizationResult(current.status === "completed" || error?.response?.status === 409 ? "completed" : "failed", undefined, errorMessage);
            }
          }
        }
      }
    },
    [route.id, route.result?.routes, setOptimizationResult, pendingDeletedJobIds, applyStagedRemovals, waitUntilComplete],
  );

  const handleSwapSuccess = useCallback(() => {
    // The drawer marks processing before enqueueing to avoid a fast-worker race.
    // Wait for the dispatch WebSocket completion event

    waitUntilComplete(route.id)
      .catch(() => {
        // Error already set in store
      });
  }, [waitUntilComplete, route.id]);

  const handleAddUnassignedJob = useCallback(
    async (targetRouteIndex: number, jobId: number) => {
      const target = route.result?.routes?.[targetRouteIndex];
      if (!target) return;
      useManualRoutingStore.getState().open({ planId: route.id, action: "assign", jobIds: [jobId],
        driverId: target.team_member_id, driverName: target.team_member_name, placement: "auto" });
    },
    [route.id, route.result?.routes]
  );

  const tripMoveInProgress = useRef(false);
  const [isMovingTrip, setIsMovingTrip] = useState(false);
  const [tripMoveTarget, setTripMoveTarget] = useState<{ selection: TripMoveSelection; targetIndex: number } | null>(null);
  const handleMoveTrip = useCallback((selection: TripMoveSelection, targetIndex: number) => {
    if (tripMoveInProgress.current) return;
    const source = route.result?.routes[selection.sourceRouteIndex];
    const target = route.result?.routes[targetIndex];
    if (!source || !target || target.team_member_id === selection.sourceDriverId) return;
    tripMoveInProgress.current = true;
    setTripMoveTarget({ selection, targetIndex });
  }, [route.result?.routes]);

  const handleMoveStops = useCallback((selection: StopMoveSelection, targetIndex: number) => {
    if (tripMoveInProgress.current) return;
    const target = route.result?.routes[targetIndex];
    if (!target || target.team_member_id === selection.sourceDriverId) return;
    if (!target.vehicle_id) {
      message.error("The destination driver needs a configured vehicle.");
      return;
    }
    const targetStops = snapshotMoveStops(target);
    const vehicleName = target.vehicle_name || vehicles.find(vehicle => vehicle.id === target.vehicle_id)?.name || "the destination route's vehicle";
    const labels = selection.jobIds.slice(0, 3).map(id => `#${id}`).join(", ");
    tripMoveInProgress.current = true;
    Modal.confirm({
      title: selection.jobIds.length === 1 ? "Move booking" : "Move selected bookings",
      content: `Move Job${selection.jobIds.length === 1 ? "" : "s"} ${labels}${selection.jobIds.length > 3 ? ` and ${selection.jobIds.length - 3} more` : ""} to ${target.team_member_name} using ${vehicleName}? Pickup and drop-off move together at their existing scheduled times. Travel, seat capacity, and availability will be checked without running optimization.`,
      okText: "Move booking",
      okButtonProps: { style: { backgroundColor: "#003220", borderColor: "#003220" } },
      onCancel: () => { tripMoveInProgress.current = false; },
      afterClose: () => { tripMoveInProgress.current = false; },
      onOk: async () => {
        if (useOptimizationStore.getState().currentOptimization?.id !== route.id) {
          message.error("The plan changed. Open it again before moving this booking.");
          return;
        }
        setIsMovingTrip(true);
        message.loading({ content: "Checking travel and moving booking…", key: "move_stops", duration: 0 });
        try {
          const response = await moveRouteStops(route.id, selection.sourceRouteIndex, {
            job_ids: selection.jobIds, target_route_index: targetIndex,
            expected_source_driver_id: selection.sourceDriverId, expected_source_leg: selection.sourceLeg,
            expected_target_driver_id: target.team_member_id, expected_target_leg: target.leg ?? null,
            expected_target_vehicle_id: target.vehicle_id,
            expected_source_stops: selection.sourceStops, expected_target_stops: targetStops,
          });
          if (!response.success) throw new Error(response.message);
          if (useOptimizationStore.getState().currentOptimization?.id === route.id) {
            setOptimizationResult("completed", response.result);
            setFocusedRouteIndex(null);
            setSelectedMarkerId(null);
            const refreshed = await Promise.allSettled([fetchJobsByIds(route.job_ids || []), refreshUndoHistory()]);
            if (refreshed.some(item => item.status === "rejected")) message.warning("Booking moved. Refresh to update job details and undo history.");
          }
          message.success({ content: response.message, key: "move_stops" });
        } catch (error: unknown) {
          const detail = isAxiosError<{ detail?: string }>(error) ? error.response?.data?.detail
            : (error as { detail?: string })?.detail;
          message.destroy("move_stops");
          Modal.error({ title: `Could not move Job${selection.jobIds.length === 1 ? "" : "s"} ${labels}${selection.jobIds.length > 3 ? ` and ${selection.jobIds.length - 3} more` : ""} to ${target.team_member_name}`, width: 640,
            content: <div className="whitespace-pre-line break-words">{typeof detail === "string" ? detail : error instanceof Error ? error.message : "Could not move this booking"}</div>,
            okText: "Got it", okButtonProps: { style: { backgroundColor: "#003220", borderColor: "#003220" } },
          });
        } finally {
          setIsMovingTrip(false);
        }
      },
    });
  }, [route, vehicles, fetchJobsByIds, refreshUndoHistory, setOptimizationResult]);

  const handleTransferStops = useCallback(
    async (
      sourceRouteIndex: number,
      targetRouteIndex: number,
      jobIds: number[],
      targetPosition?: number,
      reoptimize?: boolean,
      selection?: import("./transferStops.utils").TransferSelection,
    ) => {
      if (sourceRouteIndex === targetRouteIndex || jobIds.length === 0) return;

      const sourceRoute = route.result?.routes?.[sourceRouteIndex];
      const targetRoute = route.result?.routes?.[targetRouteIndex];
      const targetDriverName = targetRoute?.team_member_name || "selected driver";

      let transferSaved = false;
      try {
        message.loading({
          content: `Transferring ${jobIds.length} stop(s) to ${targetDriverName}…`,
          key: "transfer_stops",
          duration: 0,
        });

        if (reoptimize) setOptimizationResult("processing");
        const res = await transferRouteStops(
          route.id,
          sourceRouteIndex,
          targetRouteIndex,
          jobIds,
          targetPosition,
          reoptimize,
          { ...selection,
            expected_source_driver_id: sourceRoute?.team_member_id,
            expected_target_driver_id: targetRoute?.team_member_id,
            expected_source_leg: sourceRoute?.leg,
            expected_target_leg: targetRoute?.leg },
        );
        if (!res.success) throw new Error(res.message || "Transfer failed");
        transferSaved = true;

        if (res.success) {
          message.success({
            content: res.message || `Transferred ${jobIds.length} stop(s) to ${targetDriverName}!`,
            key: "transfer_stops",
          });

          if (reoptimize && res.is_async) {
            await waitUntilComplete(route.id);
          }
          const refresh = await Promise.allSettled([
            fetchOptimization(route.id), fetchJobsByIds(route.job_ids || jobIds), refreshUndoHistory(),
          ]);
          if (refresh.some(item => item.status === "rejected") || useJobsStore.getState().error) {
            message.warning("Transfer saved. Refresh the plan to load the latest assignments.");
          }
        }
      } catch (error: any) {
        if (transferSaved) {
          message.warning({ content: "Transfer saved. Re-optimization or refresh failed; refresh the plan before continuing.", key: "transfer_stops" });
          return;
        }
        if (reoptimize) await fetchOptimization(route.id).catch(() => {});
        message.error({
          content: error?.response?.data?.detail || error?.message || "Failed to transfer stops",
          key: "transfer_stops",
        });
        throw error;
      }
    },
    [route, fetchOptimization, fetchJobsByIds, refreshUndoHistory, waitUntilComplete, setOptimizationResult],
  );

  // Map marker removal uses the same validated confirmation as the timeline.
  const handleStageDeleteJob = useCallback((jobId: number) => {
    const index = route.result?.routes?.findIndex(trip => trip.stops?.some(stop => stop.job_id === jobId)) ?? -1;
    if (index >= 0) handleRemoveJob(index, jobId);
    else message.error("This job's route changed. Refresh the plan.");
  }, [route.result?.routes, handleRemoveJob]);

  const handleUndoStageDeleteJob = useCallback((jobId: number) => {
    setPendingDeletedJobIds((prev) => {
      const next = new Set(prev);
      next.delete(jobId);
      return next;
    });
    message.info(`Job #${jobId} deletion undone.`);
  }, []);

  // ── Area selection (draw a polygon → bulk move / delete jobs inside) ──
  const [isDrawingArea, setIsDrawingArea] = useState(false);
  const [selectionArea, setSelectionArea] = useState<google.maps.LatLngLiteral[] | null>(null);
  const [isMoveAreaModalOpen, setIsMoveAreaModalOpen] = useState(false);
  const [moveAreaTargetIndex, setMoveAreaTargetIndex] = useState<number | null>(null);
  const [isMovingAreaJobs, setIsMovingAreaJobs] = useState(false);
  const transferStopsRef = useRef(handleTransferStops);
  transferStopsRef.current = handleTransferStops;

  const areaSelectedJobs = useMemo(() => {
    if (!selectionArea || selectionArea.length < 3) return [];
    const found = new Map<string, { jobId: number; routeIndex: number }>();
    route.result?.routes?.forEach((r: any, routeIndex: number) => {
      if (allowedRouteIndices && !allowedRouteIndices.has(routeIndex)) return;
      if (focusedRouteIndex !== null && focusedRouteIndex !== routeIndex) return;
      (r.stops || []).forEach((stop: any) => {
        if (!stop.job_id || typeof stop.latitude !== "number" || typeof stop.longitude !== "number") return;
        if (["depot", "depot_start", "depot_end", "break"].includes(stop.stop_type)) return;
        if (pendingDeletedJobIds.has(Number(stop.job_id))) return;
        if (!isPointInPolygon({ lat: stop.latitude, lng: stop.longitude }, selectionArea)) return;
        found.set(`${routeIndex}-${stop.job_id}`, { jobId: Number(stop.job_id), routeIndex });
      });
    });
    return Array.from(found.values());
  }, [selectionArea, route.result?.routes, allowedRouteIndices, focusedRouteIndex, pendingDeletedJobIds]);

  const areaSelectedJobCount = useMemo(
    () => new Set(areaSelectedJobs.map((j) => j.jobId)).size,
    [areaSelectedJobs],
  );

  const clearAreaSelection = useCallback(() => {
    setSelectionArea(null);
    setIsDrawingArea(false);
    setIsMoveAreaModalOpen(false);
    setMoveAreaTargetIndex(null);
  }, []);

  const handleAreaDrawn = useCallback((path: google.maps.LatLngLiteral[]) => {
    setIsDrawingArea(false);
    if (path.length < 3) return;
    setSelectionArea(path);
  }, []);

  const handleToggleAreaDrawing = useCallback(() => {
    if (isDrawingArea) {
      setIsDrawingArea(false);
      return;
    }
    setSelectionArea(null);
    setIsDrawingArea(true);
  }, [isDrawingArea]);

  useEffect(() => {
    if (!isDrawingArea && !selectionArea) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isMoveAreaModalOpen) clearAreaSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDrawingArea, selectionArea, isMoveAreaModalOpen, clearAreaSelection]);

  const handleDeleteAreaJobs = useCallback(() => {
    const ids = Array.from(new Set(areaSelectedJobs.map(job => job.jobId)));
    if (ids.some(id => !jobs.some(job => job.id === id))) {
      message.error("Job details are still loading. Please retry.");
      return;
    }
    if (ids.length && !removalInFlight.current) setRemoveAreaJobIds(ids);
  }, [areaSelectedJobs, jobs]);

  const handleRemoveAreaJobs = useCallback(async (includePartners: boolean) => {
    if (!removeAreaJobIds?.length || removalInFlight.current) return;
    removalInFlight.current = true;
    setIsRemovingJob(true);
    try {
      const response = await removeRouteJobs(route.id, removeAreaJobIds, includePartners);
      if (!response.success) throw new Error(response.message || "Removal failed");
      await refreshAfterRemoval(response.removed_job_ids || removeAreaJobIds);
      setRemoveAreaJobIds(null);
      clearAreaSelection();
      message.success("Selected jobs moved to Unassigned");
    } catch (error: any) {
      message.error(error?.response?.data?.detail || error?.message || "Failed to remove jobs");
    } finally {
      removalInFlight.current = false;
      setIsRemovingJob(false);
    }
  }, [removeAreaJobIds, route.id, refreshAfterRemoval, clearAreaSelection]);

  const handleConfirmMoveAreaJobs = useCallback(async () => {
    if (moveAreaTargetIndex === null || isMovingAreaJobs) return;
    const bySource = new Map<number, number[]>();
    areaSelectedJobs.forEach(({ jobId, routeIndex }) => {
      if (routeIndex === moveAreaTargetIndex) return;
      bySource.set(routeIndex, [...(bySource.get(routeIndex) || []), jobId]);
    });
    if (bySource.size === 0) {
      message.info("All selected jobs are already on that route");
      return;
    }
    setIsMovingAreaJobs(true);
    try {
      for (const [sourceIndex, jobIds] of Array.from(bySource.entries())) {
        await transferStopsRef.current(sourceIndex, moveAreaTargetIndex, jobIds);
        // Let the re-rendered handler (fresh route state) land in the ref.
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      clearAreaSelection();
    } finally {
      setIsMovingAreaJobs(false);
    }
  }, [moveAreaTargetIndex, isMovingAreaJobs, areaSelectedJobs, clearAreaSelection]);

  const handleReOptimizeAll = useCallback(async () => {
    Modal.confirm({
      title: "Reoptimize All Routes",
      content:
        (pendingDeletedJobIds.size > 0 ? `${pendingDeletedJobIds.size} job(s) will be removed from routes. ` : "") +
        (isWorkerShuttle
          ? "This will rebuild automatic routes and look for better merges with overlapping unpublished trips from other plans. Merged bookings move into this plan. Manual trips, edited times and dispatched routes are kept. Continue?"
          : "This will re-run the full optimization with updated job and driver data. Old routes will be replaced. Continue?"),
      okText: "Reoptimize All Routes",
      okButtonProps: { style: { backgroundColor: "#003220", borderColor: "#003220" } },
      onOk: async () => {
        try {
          // Save removals through route history before reoptimization.
          if (pendingDeletedJobIds.size > 0) {
            await applyStagedRemovals();

          }

          // Pre-optimization ETA & Driver snapshot for WhatsApp notification foundation
          const preOptimizationEtaMap = new Map<number, { driverName: string; arrivalTime: string }>();
          route.result?.routes?.forEach((r) => {
            const driver = r.team_member_name || "Driver";
            r.stops?.forEach((s: any) => {
              const jId = s.job_id || s.job?.id;
              if (jId && s.arrival_time) {
                preOptimizationEtaMap.set(Number(jId), { driverName: driver, arrivalTime: s.arrival_time });
              }
            });
          });

          setProgressInfo({ title: "Re-optimizing all routes", context: (() => {
            // Count trips the way the header does: a trip with no jobs is not work.
            const working = (route.result?.routes ?? []).filter(r => r.stops?.some(s => s.job_id != null));
            const people = new Set(working.map(r => r.team_member_id).filter(Boolean)).size;
            return `${working.length} ${working.length === 1 ? "trip" : "trips"} · ${people} ${people === 1 ? "person" : "people"}`;
          })(),
            activities: planActivities(null, false) });
          await reOptimize(route.id);
          setPendingDeletedJobIds(new Set());
          // Wait for the dispatch WebSocket completion event

          await waitUntilComplete(route.id);
          // The worker can expand the plan's driver pool as well as its routes.
          await fetchOptimization(route.id);
          message.success({ content: "All routes re-optimized!", key: "reopt_all" });

          console.log(
            "[WhatsApp Notification Service] Staged re-optimization triggered successfully. Tracked pre-opt candidates:",
            preOptimizationEtaMap.size
          );
        } catch (err: any) {
          message.error({ content: err?.message || "Failed to re-optimize. Please try again.", key: "reopt_all" });
        }
      },
    });
  }, [reOptimize, route.id, route.result?.routes, pendingDeletedJobIds, applyStagedRemovals, waitUntilComplete, fetchOptimization, isWorkerShuttle]);

  const getRouteData = (index: number | null) =>
    index !== null ? route.result?.routes?.[index] : null;

  const totalStops =
    route.result?.routes?.reduce((acc, r) => acc + (r.stops?.length || 0), 0) ||
    0;
  const totalVehicles = route.result?.routes?.length || 0;
  // Trips with at least one job; empty trips are not work and are not counted.
  const usedTrips = (route.result?.routes || []).filter(trip => (trip.stops || []).some((stop: any) => stop.job_id != null));
  const usedPeople = new Set(usedTrips.map(trip => trip.team_member_id).filter(Boolean)).size;
  const usedVehicles = new Set(usedTrips.map(trip => trip.vehicle_id).filter(Boolean)).size;
  const [showPlanSummary, setShowPlanSummary] = useState(false);
  useEffect(() => {
    try { setShowPlanSummary(window.localStorage.getItem("syncnox.planSummary") === "open"); } catch {}
  }, []);
  const togglePlanSummary = () => setShowPlanSummary(open => {
    try { window.localStorage.setItem("syncnox.planSummary", open ? "closed" : "open"); } catch {}
    return !open;
  });

  const formattedRouteDate = useMemo(() => {
    if (!route?.scheduled_date) return "";
    const d = dayjs(route.scheduled_date);
    return d.isValid() ? d.format("ddd, MMM D") : route.scheduled_date;
  }, [route?.scheduled_date]);

  const isRouteOptimized =
    route?.status === "completed" ||
    route?.status === "success" ||
    Boolean(route?.result?.routes && route.result.routes.length > 0);

  const pendingDrivers = useMemo(() => getPendingDriverRoutes(
    route.result?.routes, pendingDeletedJobIds,
  ), [route.result?.routes, pendingDeletedJobIds]);
  const pendingRouteIndices = useMemo(() => new Set(pendingDrivers.flatMap(driver => driver.routeIndices)), [pendingDrivers]);
  const hasPendingOptimization = pendingDrivers.length > 0;

  const handleBackToPlanRoutes = () => {
    setCurrentTab("routes");
    router.push("/plan");
  };

  const shareButtonLabel = sharingState?.last_shared_at
    ? sharingState.sharing_status === "shared" ? "Share again" : "Share changes"
    : "Share to drivers";
  const routeMenuItems: MenuProps["items"] = [
    {
      key: "create-route",
      icon: <PlusOutlined />,
      label: "Create route",
      disabled: isOptimizing,
      onClick: () => useManualRoutingStore.getState().open({ planId: route.id, action: "create" }),
    },
    {
      key: "edit-routes",
      icon: <EditOutlined />,
      label: "Edit routes",
      disabled: !route.result?.routes?.length || isOptimizing,
      onClick: () => useManualRoutingStore.getState().open({ planId: route.id, action: "edit", routeIndex: focusedRouteIndex ?? 0 }),
    },
    { type: "divider" },
    { key: "export", icon: <ExportOutlined />, label: "Export", onClick: handleExportRoutes },
  ];
  const compactRouteMenuItems: MenuProps["items"] = [
    ...(undoStep ? [{
      key: "undo",
      icon: <UndoOutlined />,
      label: isUndoing ? "Undoing…" : "Undo",
      disabled: isUndoing || isRemovingJob || (route.status !== "completed" && route.status !== "failed"),
      onClick: handleUndo,
    }] : []),
    ...(route.status === "completed" ? [{
      key: "reoptimize",
      icon: <ReloadOutlined />,
      label: "Reoptimize all routes",
      disabled: isOptimizing,
      onClick: handleReOptimizeAll,
    }] : []),
    {
      key: "share",
      icon: isSharing ? <LoadingOutlined /> : <ShareAltOutlined />,
      label: isSharing ? "Sharing…" : shareButtonLabel,
      disabled: isSharing || isOptimizing || isMovingTrip || route.status === "processing" || route.status === "queued",
      // Same Share dialog as the header button: choose drivers, then the optional WhatsApp step.
      onClick: () => setShareDialogOpen(true),
    },
    { type: "divider" },
    ...routeMenuItems,
  ];


  // Timeline / Jobs / Vehicles switch the lower panel, so the tabs live in that panel.
  const changeDetailView = (value: "timeline" | "table" | "vehicles") => {
    setDetailView(value);
    if (value === "table") setHasOpenedTable(true);
    if (value === "vehicles") {
      setHasOpenedVehicles(true);
      if (mapViewState === "fullscreen") handleToggleFullscreen();
    }
  };
  const viewTabs = (
    <div role="tablist" aria-label="Route view" className="flex items-stretch self-stretch shrink-0 pr-2 mr-1">
      {([["timeline", "Timeline", RouteIcon], ["table", "Jobs", FileText], ["vehicles", "Vehicles", TruckIcon]] as const).map(([value, label, Icon]) => (
        <button key={value} type="button" role="tab" aria-selected={detailView === value} aria-label={label}
          onClick={() => changeDetailView(value)}
          className={`inline-flex items-center gap-1.5 px-2 text-[12px] whitespace-nowrap bg-transparent cursor-pointer border-0 border-b-2 ${detailView === value
            ? "border-[#003220] text-[#12211A] font-medium" : "border-transparent text-[#626E67] hover:text-[#12211A]"}`}>
          <Icon size={16} aria-hidden="true" />
          {/* Every tab keeps its label, so the tabs never move under the pointer when the view changes. */}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );

  // Map and trips panels, rendered in the order the chosen layout needs.
  const mapPanelNode = (
          <Panel id="route-map" order={panelLayout === "side" ? 2 : 1} ref={mapPanelRef} defaultSize={splitMap} minSize={0} collapsible={true}>
            <div
              className={`h-full w-full ${
                mapViewState === "fullscreen"
                  ? "fixed inset-0 z-40 bg-white"
                  : "relative"
              }`}
            >
              <GoogleMaps
                polylines={comparingStops ? [] : routePolylines}
                markers={comparingStops ? comparisonMarkers : markers}
                comparisonPoints={comparingStops ? comparisonPoints : null}
                center={center}
                zoom={12}
                selectedMarkerId={selectedMarkerId}
                onMarkerSelect={comparingStops ? setSelectedMarkerId : handleMarkerSelect}
                onMapClick={comparingStops ? () => setSelectedMarkerId(null) : clearFocus}
                showDirectionArrows={true}
                onToggleFullscreen={handleToggleFullscreen}
                onToggleCollapse={handleToggleCollapse}
                mapViewState={mapViewState}
                InfoWindowModal={RouteInfoWindow}
                isDrawingArea={!comparingStops && isDrawingArea}
                onAreaDrawn={handleAreaDrawn}
                selectionArea={comparingStops ? null : selectionArea}
                showInfoWindow={(m) => comparingStops || Boolean(m.isDepot || m.isAdditionalLocation)}
                layersDropdownExtra={!comparingStops ? (
                  <div className="lang flex w-[min(272px,calc(100vw-64px))] flex-col text-[13px]">
                    <div className="pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#626E67]">Show on map</div>
                    {([
                      { key: "stops", icon: <MapMarkerSwatch kind="stop" muted={!showStops} />, label: "Stops", count: totalStopsCount, checked: showStops, onChange: handleToggleStops },
                      { key: "depots", icon: <MapMarkerSwatch kind="depot" muted={!showDepots} />, label: "Depots", count: depots.length, checked: showDepots, onChange: handleToggleDepots },
                    ] as const).map(row => (
                      <label key={row.key} className="flex h-10 cursor-pointer items-center gap-2.5 sm:h-8">
                        <span aria-hidden="true" className={row.checked ? "text-[#0B5D3B]" : "text-[#9AA59F]"}>{row.icon}</span>
                        <span className={`min-w-0 flex-1 truncate ${row.checked ? "text-[#12211A]" : "text-[#626E67]"}`}>{row.label}</span>
                        {row.count > 0 && <span className="tabular-nums text-[12px] text-[#626E67]">{row.count}</span>}
                        <Switch size="small" checked={row.checked} onChange={row.onChange} aria-label={`Show ${row.label.toLowerCase()}`}
                          className={row.checked ? "!bg-[#0B5D3B]" : ""} />
                      </label>
                    ))}

                    {/* Additional locations: one switch for the layer, then the types it shows */}
                    <div className="flex h-10 items-center gap-2.5 sm:h-8">
                      <span aria-hidden="true" className="inline-flex"><MapMarkerSwatch kind="location" type="other" muted={!showAdditionalLocations} /></span>
                      <button
                        type="button"
                        disabled={!showAdditionalLocations || availableLocationTypes.length === 0}
                        aria-expanded={showAdditionalLocations ? isAdditionalTypesExpanded : false}
                        onClick={() => setIsAdditionalTypesExpanded((prev) => !prev)}
                        className={`flex min-w-0 flex-1 items-center gap-1 border-0 bg-transparent p-0 text-left text-[13px] ${
                          showAdditionalLocations ? "cursor-pointer text-[#12211A] hover:text-[#0B5D3B]" : "cursor-default text-[#626E67]"}`}
                      >
                        <span className="truncate">Additional locations</span>
                        {showAdditionalLocations && availableLocationTypes.length > 0 && (
                          <ChevronDown size={13} aria-hidden="true" className={`shrink-0 text-[#626E67] transition-transform ${isAdditionalTypesExpanded ? "" : "-rotate-90"}`} />
                        )}
                      </button>
                      {locationMappings.length > 0 && (
                        <span className="tabular-nums text-[12px] text-[#626E67]">
                          {showAdditionalLocations && visibleLocationTypes !== undefined && visibleLocationTypes.length < availableLocationTypes.length
                            ? `${additionalLocationMarkers.length} of ${locationMappings.length}` : locationMappings.length}
                        </span>
                      )}
                      <Switch size="small" checked={showAdditionalLocations} onChange={handleToggleAdditionalLocations}
                        aria-label="Show additional locations" className={showAdditionalLocations ? "!bg-[#0B5D3B]" : ""} />
                    </div>

                    {showAdditionalLocations && isAdditionalTypesExpanded && availableLocationTypes.length > 0 && (
                      <div className="mb-1 ml-6 flex flex-col">
                        <div className="flex h-7 items-center justify-between text-[12px] text-[#626E67]">
                          <span className="tabular-nums">{activeTypesCount} of {availableLocationTypes.length} types shown</span>
                          <span className="flex items-center gap-2">
                            <button type="button" onClick={handleSelectAllTypes}
                              disabled={activeTypesCount === availableLocationTypes.length}
                              className="cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-[#0B5D3B] hover:underline disabled:cursor-default disabled:text-[#9AA59F] disabled:no-underline">All</button>
                            <button type="button" onClick={handleDeselectAllTypes}
                              disabled={activeTypesCount === 0}
                              className="cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-[#0B5D3B] hover:underline disabled:cursor-default disabled:text-[#9AA59F] disabled:no-underline">None</button>
                          </span>
                        </div>
                        {availableLocationTypes.length > 8 && (
                          <Input
                            size="small"
                            allowClear
                            value={locationTypeSearch}
                            onChange={(event) => setLocationTypeSearch(event.target.value)}
                            placeholder="Find a type"
                            aria-label="Search additional location types"
                            prefix={<Search size={12} className="text-[#626E67]" />}
                            className="!mb-1 !rounded-none !text-[12px]"
                          />
                        )}
                        <div className="custom-scrollbar flex max-h-[240px] flex-col overflow-y-auto border-l border-[#E3E8E5]">
                          {filteredLocationTypes.map((type) => {
                            const checked = isTypeVisible(type.value);
                            return (
                              <div key={type.value} onClick={() => handleToggleType(type.value)}
                                className="flex h-10 cursor-pointer select-none items-center gap-2 pl-2.5 pr-1 hover:bg-[#F3F6F4] sm:h-7">
                                <Checkbox checked={checked} onClick={(event) => event.stopPropagation()} onChange={() => handleToggleType(type.value)}
                                  aria-label={`Show ${type.label}`} className="!m-0 shrink-0" />
                                <MapMarkerSwatch kind="location" type={type.value} size={16} muted={!checked} />
                                <span className={`min-w-0 flex-1 truncate text-[12px] ${checked ? "text-[#12211A]" : "text-[#626E67]"}`} title={type.label}>{type.label}</span>
                                {type.count > 0 && <span className="tabular-nums text-[12px] text-[#626E67]">{type.count}</span>}
                              </div>
                            );
                          })}
                          {filteredLocationTypes.length === 0 && (
                            <div className="px-2.5 py-2 text-[12px] text-[#626E67]">No type matches</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              />

              <DrawingStatusTip active={isDrawingArea} />
              {selectionArea && !isDrawingArea && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-white border border-gray-200 shadow-md px-3 py-1.5">
                  <span className="text-xs font-semibold text-gray-800">
                    {areaSelectedJobCount} job{areaSelectedJobCount === 1 ? "" : "s"} selected
                  </span>
                  <Button
                    size="small"
                    disabled={areaSelectedJobCount === 0}
                    icon={<ArrowRightLeft size={13} />}
                    onClick={() => setIsMoveAreaModalOpen(true)}
                    style={{ borderRadius: 0 }}
                  >
                    Move
                  </Button>
                  <Button
                    size="small"
                    danger
                    disabled={areaSelectedJobCount === 0}
                    icon={<Trash2 size={13} />}
                    onClick={handleDeleteAreaJobs}
                    style={{ borderRadius: 0 }}
                  >
                    Delete
                  </Button>
                  <Tooltip title="Clear selection (Esc)">
                    <button
                      type="button"
                      onClick={clearAreaSelection}
                      aria-label="Clear area selection"
                      className="flex items-center justify-center w-5 h-5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer border-none outline-none bg-transparent"
                    >
                      <X size={13} />
                    </button>
                  </Tooltip>
                </div>
              )}

              <Modal
                open={isMoveAreaModalOpen}
                title={`Move ${areaSelectedJobCount} job${areaSelectedJobCount === 1 ? "" : "s"} to another route`}
                okText="Move"
                confirmLoading={isMovingAreaJobs}
                okButtonProps={{ disabled: moveAreaTargetIndex === null }}
                onOk={handleConfirmMoveAreaJobs}
                onCancel={() => {
                  if (!isMovingAreaJobs) setIsMoveAreaModalOpen(false);
                }}
                destroyOnHidden
              >
                <Select
                  className="w-full"
                  placeholder="Select target route / driver"
                  value={moveAreaTargetIndex ?? undefined}
                  onChange={(value) => setMoveAreaTargetIndex(value)}
                  options={(route.result?.routes || []).map((r: any, idx: number) => ({
                    value: idx,
                    label: `${tripLabel(r)} (${getGroupedStopsCount(r.stops)} stops)`,
                  }))}
                />
              </Modal>

              {/* Top-left overlay column: focus chip + in-map search stacked */}
              <div className={`${comparingStops ? "map-comparison-overlay bottom-3" : "route-map-overlay"} absolute top-3 left-3 z-40 flex flex-col gap-1.5`} style={{ maxWidth: comparingStops ? "calc(100% - 24px)" : "calc(100% - 120px)" }}>
                {comparingStops ? <MapComparePanel
                  items={comparisonItems}
                  selected={selectedComparisonItems}
                  onToggle={toggleComparisonItem}
                  onClear={() => { setComparisonKeys([]); setSelectedMarkerId(null); }}
                  onClose={() => {
                    setComparingStops(false);
                    setComparisonKeys([]);
                    setSelectedMarkerId(null);
                    requestAnimationFrame(() => compareButtonRef.current?.focus());
                  }}
                  loading={isJobsLoading}
                  error={jobsError}
                /> : <>
                {/* Clear-focus chip */}
                {focusedRouteIndex !== null && (
                  <div className="flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-gray-200 rounded-none shadow-md pl-3 pr-1.5 py-1.5 self-start">
                    <span
                      className="w-2.5 h-2.5 rounded-none shrink-0"
                      style={{
                        backgroundColor: getRouteColor(focusedRouteIndex),
                      }}
                    />
                    <span className="text-xs font-semibold text-gray-800 max-w-[180px] truncate">
                      {focusedRoute?.team_member_name || "Driver name unavailable"}
                    </span>
                    <span className="text-[11px] text-gray-400">
                      {getGroupedStopsCount(focusedRoute?.stops)} stops on this trip
                    </span>
                    <Tooltip title="Clear focus (Esc)">
                      <button
                        type="button"
                        onClick={clearFocus}
                        aria-label="Clear route focus"
                        className="flex items-center justify-center w-5 h-5 rounded-none text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer border-none outline-none"
                      >
                        <X size={13} />
                      </button>
                    </Tooltip>
                  </div>
                )}

                {/* In-map expandable candidate search + Add Candidate button */}
                <MapSearch
                  onReveal={revealMapSearch}
                  candidates={candidateIndex}
                  onSelect={handleSelectCandidate}
                  onOpenAddJob={() => setIsAddJobOpen(true)}
                  extraTools={<>
                    <span aria-hidden="true" className="h-5 w-px bg-gray-200" />
                    <Tooltip title={isDrawingArea ? "Cancel drawing (Esc)" : "Select jobs by drawing an area"}>
                      <button type="button" aria-pressed={isDrawingArea}
                        aria-label={isDrawingArea ? "Cancel drawing" : "Select jobs by drawing an area"}
                        onClick={handleToggleAreaDrawing}
                        className={`flex h-8 w-8 cursor-pointer items-center justify-center border-0 transition-colors ${isDrawingArea
                          ? "bg-[#003220] text-white" : "bg-transparent text-gray-700 hover:bg-emerald-50 hover:text-[#003220]"}`}>
                        <Pencil size={16} />
                      </button>
                    </Tooltip>
                    <span aria-hidden="true" className="h-5 w-px bg-gray-200" />
                    <Tooltip title="Compare stops: pick stops from any team member or unassigned jobs and see them alone on the map">
                      <button ref={compareButtonRef} type="button" aria-label="Compare stops" onClick={() => {
                        clearAreaSelection();
                        setIsMapSettingsOpen(false);
                        setSelectedDrawerJob(null);
                        setSelectedMarkerId(null);
                        setComparingStops(true);
                      }}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center border-0 bg-transparent text-gray-700 transition-colors hover:bg-emerald-50 hover:text-[#003220]">
                        <ArrowRightLeft size={16} />
                      </button>
                    </Tooltip>
                  </>}
                />
                </>}
              </div>
            </div>
          </Panel>
  );
  const timelinePanelNode = (
          <Panel id="route-timeline" order={panelLayout === "side" ? 1 : 2} ref={timelinePanelRef} defaultSize={100 - splitMap} minSize={0} collapsible={true}>
            <div className="flex flex-col h-full bg-gray-50 min-h-0 min-w-0">
              {mapViewState === "collapsed" && (
                <button
                  type="button"
                  onClick={handleToggleCollapse}
                  aria-label="Show map"
                  className="lang group flex h-9 w-full shrink-0 cursor-pointer items-center justify-between gap-3 border-0 border-b border-solid border-[#E3E8E5] bg-white px-3 text-left sm:px-4 hover:bg-[#F8FAF9]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <MapIcon size={14} className="shrink-0 text-[#626E67]" aria-hidden="true" />
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#626E67]">Map</span>
                    <span className="truncate text-[12px] text-[#4A5750]">
                      Hidden{totalStopsCount > 0 ? ` · ${totalStopsCount} stops` : ""}
                    </span>
                  </span>
                  <span className="inline-flex h-7 shrink-0 items-center gap-1.5 border border-solid border-[#C4CCC7] bg-white px-2.5 text-[12px] font-medium text-[#12211A] group-hover:border-[#0B5D3B] group-hover:text-[#0B5D3B]">
                    <ChevronDown size={13} aria-hidden="true" /> Show map
                  </span>
                </button>
              )}
              {detailView !== "timeline" && (
                <div className="lang flex items-center gap-2 px-3 border-b border-[#E3E8E5] bg-white shrink-0" style={{ height: 41 }}>
                  {viewTabs}
                </div>
              )}
              <div className="flex-1 min-h-0 min-w-0">
                <div className="h-full" hidden={detailView !== "timeline"}>
                  <TimelineView
                    routes={route.result?.routes || []}
                    planId={route.id}
                    jobs={jobs}
                    teams={teams}
                    scheduledDate={route.scheduled_date}
                    showDriverWorkingTime={showDriverWorkingTime}
                    onDriverWorkingHoursChange={showDriverWorkingTime ? handleDriverWorkingHoursChange : undefined}
                    templateType={isWorkerShuttle ? "worker_shuttle" : undefined}
                    vehicles={vehicles}
                    selectedMarkerId={selectedMarkerId}
                    onStopClick={handleStopClick}
                    onAddStop={(idx) => {
                      targetRouteIndexRef.current = idx;
                      setAddStopRouteIndex(idx);
                    }}
                    onMoveStops={isWorkerShuttle && !isOptimizing && !isMovingTrip && (route.status === "completed" || route.status === "failed") ? handleMoveStops : undefined}
                    onMoveTrip={!isOptimizing && !isMovingTrip && (route.status === "completed" || route.status === "failed") ? handleMoveTrip : undefined}
                    onAddUnassignedJob={handleAddUnassignedJob}
                    onShareDriver={handleShareDriver}
                    onMessageDriver={isWorkerShuttle && messagingEnabled ? routeIndex => {
                      const target = getDriverShareTarget(route.result?.routes ?? [], routeIndex, route.id);
                      if (target) setMessageSelection({ planId: target.optimizationId, driverId: target.driverId });
                    } : undefined}
                    sharingDisabled={isSharing || isOptimizing || isMovingTrip || route.status === "processing" || route.status === "queued"}
                    sharingDriverId={sharingDriverId}
                    onEditWaiting={!isOptimizing && !isMovingTrip && (route.status === "completed" || route.status === "failed")
                      ? (routeIndex, afterStopIndex) => setWaitingSelection({ routeIndex, afterStopIndex }) : undefined}
                    onMergeRoutes={!isOptimizing && !isMovingTrip && (route.status === "completed" || route.status === "failed")
                      ? (routeIndex, mergeRouteIndex) => setWaitingSelection({ routeIndex, mergeRouteIndex }) : undefined}
                    onSwapDriver={(idx) => setSwapDriverRouteIndex(idx)}
                    onChangeVehicle={route.status === "completed" || route.status === "failed"
                      ? setChangeVehicleRouteIndex : undefined}
                    onSwapVehicles={route.status === "completed" || route.status === "failed"
                      ? setSwapVehicleRouteIndex : undefined}
                    onReverseRoute={handleReverseRoute}
                    onReOptimize={handleReOptimize}
                    pendingRouteIndices={pendingRouteIndices}
                    onMovePickup={(routeIndex, jobId) => setPickupMove({ routeIndex, jobId })}
                    onReorderStops={handleReorderStops}
                    onSaveAndReOptimize={(routeIndex: number, ...rest: any[]) => {
                      setProgressInfo({ title: `Saving the order and re-optimizing ${route.result?.routes?.[routeIndex]?.team_member_name ?? "the trip"}`,
                        context: "your new stop order is saved first", activities: planActivities(routeIndex, false) });
                      return (handleSaveAndReOptimize as any)(routeIndex, ...rest);
                    }}
                    onRemoveStop={(rIdx, jId, stopType) => handleRemoveJob(rIdx, jId, stopType)}
                    focusedRouteIndex={focusedRouteIndex}
                    onFocusRoute={handleFocusRoute}
                    driverSearch={driverSearch}
                    onDriverSearchChange={setDriverSearch}
                    exactMatch={exactMatch}
                    onExactMatchChange={setExactMatch}
                    pendingDeletedJobIds={pendingDeletedJobIds}
                    onDeleteJob={handleStageDeleteJob}
                    onUndoDeleteJob={handleUndoStageDeleteJob}
                    reorderingRouteIndex={reorderingRouteIndex}
                    onTransferStops={handleTransferStops}
                    layout={panelLayout}
                    onLayoutChange={changePanelLayout}
                    leadingControls={viewTabs}
                    onToggleWorkingTime={handleToggleDriverWorkingTime}
                  />
                </div>
                {hasOpenedTable && (
                  <div className="h-full" hidden={detailView !== "table"}>
                    <AssignedJobsTable
                      jobs={assignedTableJobs}
                      unassignedJobs={unassignedTableJobs}
                      loading={isJobsLoading}
                      error={jobsError}
                      templateType={isWorkerShuttle ? "worker_shuttle" : "pickup_delivery_job"}
                      teamsMap={tableTeamsMap}
                      onOpenJob={handleOpenTableJob}
                      driverFilter={driverSearch}
                      onClearDriverFilter={() => setDriverSearch("")}
                      planDate={route.scheduled_date}
                      focusName={focusedRouteIndex !== null ? focusedRoute?.team_member_name || "this driver" : null}
                      onClearFocus={clearFocus}
                    />
                  </div>
                )}
                {hasOpenedVehicles && (
                  <div className="relative h-full min-h-0 overflow-hidden" hidden={detailView !== "vehicles"}>
                    <VehicleAssignments routes={route.result?.routes || []} vehicles={vehicles}
                      loading={isVehiclesLoading} error={vehiclesError} onViewTrip={handleViewVehicleTrip}
                      planDate={route.scheduled_date} />
                  </div>
                )}
              </div>
            </div>
          </Panel>
  );

  const optimizingNow = Boolean(isOptimizing || route.status === "processing" || route.status === "queued");
  const [progressLinger, setProgressLinger] = useState(false);
  const wasOptimizing = useRef(false);
  useEffect(() => {
    if (optimizingNow) { wasOptimizing.current = true; setProgressLinger(false); return; }
    if (!wasOptimizing.current) return;
    wasOptimizing.current = false;
    // Keep the finished steps on screen briefly so each tick is seen, then get out of the way.
    setProgressLinger(true);
    const timer = setTimeout(() => { setProgressLinger(false); setProgressInfo(null); }, 1400);
    return () => clearTimeout(timer);
  }, [optimizingNow]);

  return (
    <div ref={workspaceRef} className="route-workspace flex flex-col h-full min-w-0 absolute inset-0">
      {/* One progress view for any optimization: no toast strip, no second spinner. */}
      {(optimizingNow || progressLinger) && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/60">
          <div className="w-[calc(100%-24px)] max-w-md border border-[#D5DCD8] bg-white px-5 py-4 shadow-[0_8px_24px_rgba(18,33,26,0.12)]">
            <OptimizationProgress
              title={progressInfo?.title ?? "Optimizing the plan"}
              context={progressInfo?.context}
              accepted={route.status === "processing" || route.status === "queued"}
              queued={route.status === "queued"}
              done={!optimizingNow}
              activities={progressInfo?.activities ?? planActivities(null, false)}
              note="You can keep looking at the plan behind this; it updates by itself when the result arrives."
            />
          </div>
        </div>
      )}

      {/* Route header */}
      <nav aria-label="Optimization details" className="route-header bg-white border-b border-gray-200 px-3 shrink-0 min-h-14 py-2">
        <div className="contents">
          {/* Left: Route details */}
          <div className="route-details flex items-center gap-3 min-w-0">
            <Icon
              component={ArrowLeftOutlined}
              style={{ color: "#003220" }}
              onClick={handleBackToPlanRoutes}
              className="cursor-pointer text-base shrink-0 hover:opacity-75 transition-opacity"
            />

            <div className="flex flex-col justify-center min-w-0">
              {isEditingName ? (
                <Input
                  size="small"
                  value={tempRouteName}
                  onChange={(e) => setTempRouteName(e.target.value)}
                  onBlur={handleNameSave}
                  onKeyDown={handleNameKeyDown}
                  autoFocus
                  disabled={isSavingName}
                  maxLength={50}
                  className="w-full max-w-56 text-sm font-semibold rounded-none"
                />
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="flex items-center gap-2 cursor-pointer group min-w-0"
                    onClick={handleNameClick}
                    title="Click to edit route name"
                  >
                    <Title
                      level={5}
                      className="!m-0 group-hover:text-primary transition-colors truncate font-bold text-gray-900 leading-tight"
                      style={{ margin: 0 }}
                    >
                      {route.route_name}
                    </Title>
                    <EditOutlined className="text-gray-400 group-hover:text-primary transition-colors text-xs shrink-0" />
                  </div>
                </div>
              )}

              {/* Stats below Route Name (Sample UI style) */}
              <div className="flex flex-wrap items-center gap-y-1 text-xs text-gray-500 font-normal leading-tight mt-0.5 select-none">
                {formattedRouteDate && <span>{formattedRouteDate}</span>}
                {formattedRouteDate && <span className="mx-1 text-gray-400">·</span>}
                <span title={totalVehicles !== usedTrips.length ? `${totalVehicles - usedTrips.length} empty trips not counted` : undefined}>
                  {usedTrips.length} {usedTrips.length === 1 ? "trip" : "trips"}
                </span>
                {route.result && (
                  <>
                    <span className="mx-1 text-gray-400">·</span>
                    <button type="button" onClick={togglePlanSummary} aria-expanded={showPlanSummary} aria-controls="plan-figures"
                      className="inline-flex items-center gap-0.5 border-0 bg-transparent p-0 text-xs text-[#0B5D3B] hover:underline cursor-pointer">
                      {showPlanSummary ? "Hide summary" : "Summary"}
                      {showPlanSummary ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
                    </button>
                  </>
                )}
                {isIssueMinimized && (
                  <>
                    <span className="mx-1 text-gray-400">·</span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-red-700 font-medium hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-600 cursor-pointer"
                      aria-label="Show optimization issue details"
                      aria-expanded={false}
                      onClick={() => setMinimizedIssue(null)}
                    >
                      <CircleX size={12} aria-hidden="true" />
                      Optimization Issue
                      <ChevronDown size={12} aria-hidden="true" />
                    </button>
                  </>
                )}
                {hasPendingOptimization ? (
                  <>
                    <span className="mx-1 text-gray-400">·</span>
                    <PendingOptimizationIndicator drivers={pendingDrivers}
                      disabled={isOptimizing || route.status === "processing" || route.status === "queued"}
                      onOptimize={handleReOptimize} onOptimizeAll={handleReOptimizeAll} />
                  </>
                ) : isRouteOptimized ? (
                  <>
                    <span className="mx-1 text-gray-400">·</span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#172B4D]">
                      <CheckCircle size={14} weight="fill" color="#1F845A" aria-hidden="true" />
                      Optimized
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* Right: Sharing state and actions */}
          <div className="route-header-controls">
            <div className="route-sharing-state flex flex-col items-end justify-self-end gap-0.5 min-w-0 text-[11px]" aria-live="polite">
              {checkingShareStatus ? (
                <span className="text-slate-500">Checking share status…</span>
              ) : shareStatusError ? (
                <span className="text-slate-500">Share status unavailable</span>
              ) : (
                <span
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#172B4D]"
                >
                  {sharingState?.sharing_status === "shared"
                    ? <CheckCircle size={14} weight="fill" color="#1F845A" aria-hidden="true" />
                    : <Circle size={14} weight="regular" color="#B38600" aria-hidden="true" />}
                  {sharingState?.sharing_status === "shared" ? "Shared"
                    : (sharingState?.last_shared_at || route.last_shared_at) ? "Changes not shared" : "Not shared yet"}
                </span>
              )}
              {(sharingState?.last_shared_at || route.last_shared_at) ? (
                <time
                  className="text-slate-500"
                  dateTime={sharingState?.last_shared_at || route.last_shared_at || undefined}
                  title={dayjs(sharingState?.last_shared_at || route.last_shared_at).format("D MMM YYYY, h:mm:ss A Z")}
                >
                  Last shared {dayjs(sharingState?.last_shared_at || route.last_shared_at).format("D MMM, h:mm A")}
                </time>
              ) : null}
            </div>
            {!isCompactHeader && <div className="route-actions flex flex-wrap items-center justify-end gap-1 min-w-0">
              {/* Undo Button */}
              {undoStep && (
                <Button
                  size="small"
                  onClick={handleUndo}
                  aria-label={`Undo ${undoStep.label}`}
                  title={`Undo`}
                  className="border-slate-300 text-slate-700 bg-white font-semibold flex shrink-0 items-center gap-2"
                  loading={isUndoing}
                  disabled={isUndoing || isRemovingJob || (route.status !== "completed" && route.status !== "failed")}
                  icon={
                    <Icon component={() => (
                      <svg width="1em" height="1em" fill="currentColor" viewBox="0 0 1024 1024">
                        <path d="M793 242H366v-74c0-6.7-7.7-10.4-12.9-6.3l-142 112a8 8 0 0 0 0 12.6l142 112c5.2 4.1 12.9.4 12.9-6.3v-74h415v470H175c-4.4 0-8 3.6-8 8v60c0 4.4 3.6 8 8 8h618c35.3 0 64-28.7 64-64V306c0-35.3-28.7-64-64-64z"/>
                      </svg>
                    )} />
                  }
                >
                  <span className="route-action-label">Undo</span>
                </Button>
              )}

              {/* Reoptimize All Routes button — highlighted when job edits are pending */}
              {route.status === "completed" && (
                <Tooltip title="Reoptimize All Routes">
                  <Button
                    size="small"
                    ghost={true}
                    aria-label="Reoptimize All Routes"
                    icon={<ReloadOutlined />}
                    onClick={handleReOptimizeAll}
                    className={hasPendingOptimization
                      ? "border-amber-400 text-amber-700 bg-amber-50 font-semibold"
                      : ""}
                  />
                </Tooltip>
              )}
              <RouteShareButton showWhatsApp={false} isSharing={isSharing}
                shareDisabled={isOptimizing || isMovingTrip || route.status === "processing" || route.status === "queued"}
                shareLabel={shareButtonLabel} onShare={() => setShareDialogOpen(true)}
                onWhatsApp={() => setMessageSelection({ planId: route.id })} />
            </div>}
            <div className="shrink-0">
              <Dropdown
                trigger={["click"]}
                placement="bottomRight"
                classNames={{ root: "route-actions-menu" }}
                menu={{ items: isCompactHeader ? compactRouteMenuItems : routeMenuItems }}
              >
                <Button size="small" icon={<MenuOutlined />} aria-label="Route actions" aria-haspopup="menu" aria-busy={isSharing} title="Route actions" />
              </Dropdown>
            </div>
          </div>
        </div>

      </nav>

      {/* Plan figures in one line, the way dispatch tools show them: a number, then what it counts.
          Every figure comes from the optimizer's own result; nothing is estimated here. */}
      {route.result && showPlanSummary && (() => {
        const unassigned = route.result.unassigned_jobs?.length || 0;
        const jobs = planJobIds.length;
        const km = Math.round(Number(route.result.total_distance_meters || 0) / 1000);
        const minutes = Math.round(Number(route.result.total_duration_seconds || 0) / 60);
        const h = Math.floor(minutes / 60), m = minutes % 60;
        const figures: { value: string; of?: string; label: string; alert?: boolean }[] = [
          { value: String(usedTrips.length), label: usedTrips.length === 1 ? "Trip" : "Trips" },
          { value: String(usedPeople), label: usedPeople === 1 ? "Driver" : "Drivers" },
          { value: String(usedVehicles), label: usedVehicles === 1 ? "Vehicle" : "Vehicles" },
          ...(jobs > 0 ? [{ value: String(jobs - unassigned), of: String(jobs), label: "Jobs assigned" }] : []),
          ...(km > 0 ? [{ value: String(km), label: "km" }] : []),
          ...(minutes > 0 ? [{ value: h > 0 ? (m > 0 ? `${h} h ${m} min` : `${h} h`) : `${m} min`, label: "Trip time, all trips" }] : []),
          { value: String(unassigned), label: "Unassigned", alert: unassigned > 0 },
        ];
        return (
          <div id="plan-figures" aria-label="Plan figures" className="flex shrink-0 items-center gap-5 overflow-x-auto border-b border-[#DCDFE4] bg-white px-4 py-1.5">
            {figures.map((figure, index) => (
              <div key={figure.label} className={`flex shrink-0 items-baseline gap-1.5 ${index > 0 ? "border-l border-[#EBECF0] pl-5" : ""}`}>
                <span className="text-[15px] font-semibold tabular-nums leading-none" style={{ color: figure.alert ? "#C9372C" : "#172B4D" }}>{figure.value}</span>
                {figure.of && <span className="text-[11px] tabular-nums text-[#626F86]">/ {figure.of}</span>}
                <span className="text-[11px] text-[#626F86]">{figure.label}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Trip merge diagnostics banner disabled for now; keep for future use.
      {isWorkerShuttle && route.result?.consolidation &&
        (route.result.consolidation.status === "timed_out" || !!route.result.consolidation.skipped_candidates?.length) && (
        <details className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
          <summary className="cursor-pointer font-semibold">
            {route.result.consolidation.status === "timed_out"
              ? "Trip merge search reached its time limit"
              : "Some possible trip merges were skipped"}
          </summary>
          {route.result.consolidation.status === "timed_out" &&
            <p className="mt-2">Some trips may not have been checked. Review the routes or reoptimize again.</p>}
          {!!route.result.consolidation.skipped_candidates?.length && (
            <ul className="mt-2 max-h-32 list-disc space-y-1 overflow-y-auto pl-5">
              {route.result.consolidation.skipped_candidates.map((candidate, index) => {
                const reasons: Record<string, string> = {
                  protected_trip: "The trip is protected by a manual, shared or in-progress change.",
                  trip_data_unavailable: "The trip is incomplete, outside the planning period, or its saved data cannot be verified.",
                  break_or_idle: "A recorded break or idle block needs to be preserved.",
                  locked_vehicle: "The later trip has a different locked vehicle.",
                  driver_or_vehicle_unavailable: "The driver or first vehicle is unavailable or incompatible.",
                  capacity_or_booking_constraints: "The first vehicle or booking constraints do not permit this merge.",
                  road_data_unavailable: "Road travel could not be verified.",
                  constraints_or_conflict: "The combined schedule could not be verified.",
                };
                return <li key={`${candidate.driver_id}-${candidate.last_dropoff}-${candidate.next_pickup}-${index}`}>
                  {candidate.driver_name || `Driver #${candidate.driver_id}`}: {dayjs(candidate.last_dropoff).format("D MMM h:mm A")}
                  {" → "}{dayjs(candidate.next_pickup).format("D MMM h:mm A")}. {candidate.detail || reasons[candidate.reason] || "The merge could not be verified."}
                </li>;
              })}
            </ul>
          )}
        </details>
      )}
      */}

      {/* Error Banner */}
      {error && !isIssueMinimized && (
        <OptimizationIssueBanner error={error} onMinimize={() => setMinimizedIssue(issueKey)} />
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 relative">
        <PanelGroup key={panelLayout} direction={panelLayout === "side" ? "horizontal" : "vertical"} onLayout={handlePanelLayout}>
          {panelLayout === "side" ? (
            <>
              {timelinePanelNode}
              <ResizeHandle direction="vertical" />
              {mapPanelNode}
            </>
          ) : (
            <>
              {mapPanelNode}
              <ResizeHandle />
              {timelinePanelNode}
            </>
          )}
        </PanelGroup>

        {/* Upper-styled Floating Job Details Card Overlay (Over Map AND Timeline View!) */}
        {selectedDrawerJob && (
          <JobDetailsCard
            stopData={{ ...selectedDrawerJob.stopData,
              is_new: Boolean(selectedDrawerJob.stopData?.is_new
                || getAddedJobIds(route.result).has(Number(selectedDrawerJob.job?.id))) }}
            job={selectedDrawerJob.job}
            routeStops={selectedDrawerJob.routeIndex !== undefined
              ? route.result?.routes?.[selectedDrawerJob.routeIndex]?.stops || []
              : undefined}
            stopIndex={selectedDrawerJob.stopIndex}
            driverName={selectedDrawerJob.driverName}
            leg={selectedDrawerJob.leg}
            isUnassigned={selectedDrawerJob.isUnassigned}
            isFullscreen={mapViewState === "fullscreen"}
            runDayActionsReady={Boolean(sharingState?.last_shared_at || route.last_shared_at)}
            runDayActionsReason="This plan has not been shared with drivers yet."
            vehicleName={selectedDrawerJob.routeIndex !== undefined ? route.result?.routes?.[selectedDrawerJob.routeIndex]?.vehicle_name : undefined}
            candidatePhoneVisibility={isWorkerShuttle && depotRoute && changePhoneVisibility ? {
              checked: depotRoute.show_candidate_phone === true,
              loading: savingPhoneVisibility,
              disabled: savingPhoneVisibility || isOptimizing || (route.status !== "completed" && route.status !== "failed"),
              onChange: changePhoneVisibility,
            } : undefined}
            onEditVehicle={isWorkerShuttle && (route.status === "completed" || route.status === "failed")
              && selectedDrawerJob.routeIndex !== undefined && !selectedDrawerJob.isUnassigned
              && (() => {
                const stops = route.result?.routes?.[selectedDrawerJob.routeIndex!]?.stops || [];
                const selected = selectedDrawerJob.stopData;
                const index = stops.findIndex(stop => stop === selected || (
                  selected && !selected.job_id && stop.stop_type === selected.stop_type && stop.arrival_time === selected.arrival_time
                ));
                return index >= 0 && (selected.stop_type === "depot_start" || (index === 0 && selected.stop_type !== "depot_end"));
              })() ? () => setChangeVehicleRouteIndex(selectedDrawerJob.routeIndex!) : undefined}
            onMovePickup={!selectedDrawerJob.isUnassigned && selectedDrawerJob.routeIndex !== undefined && selectedDrawerJob.stopData?.job_id && ["pickup", "pick_up"].includes(selectedDrawerJob.stopData?.stop_type) ? () => setPickupMove({ routeIndex: selectedDrawerJob.routeIndex!, jobId: selectedDrawerJob.stopData.job_id }) : undefined}
            onShowLocation={handleShowJobLocation}
            onMergeAdjacentRoute={!isOptimizing && !isMovingTrip && (route.status === "completed" || route.status === "failed")
              && selectedDrawerJob.routeIndex !== undefined && !selectedDrawerJob.isUnassigned
              ? (() => {
                const selection = endpointMergeSelection(route.result?.routes || [], selectedDrawerJob.routeIndex!, selectedDrawerJob.stopData);
                return selection ? () => { setSelectedDrawerJob(null); setSelectedMarkerId(null); setWaitingSelection(selection); } : undefined;
              })() : undefined}
            onEditETA={selectedDrawerJob.routeIndex !== undefined && !selectedDrawerJob.isUnassigned
              && route.status !== "processing" && route.status !== "queued" ? (kind, arrival) => {
                const routeIndex = selectedDrawerJob.routeIndex!;
                const stops = route.result.routes[routeIndex]?.stops || [];
                const index = stops.findIndex(stop => stop.arrival_time === arrival
                  && (kind === "arrival"
                    ? stop.job_id === selectedDrawerJob.stopData?.job_id && stop.stop_type === selectedDrawerJob.stopData?.stop_type
                    : stop.job_id === (selectedDrawerJob.job?.id ?? selectedDrawerJob.stopData?.job_id)
                      && (kind === "pickup" ? ["pickup", "pick_up", "job"].includes(stop.stop_type) : ["dropoff", "drop_off"].includes(stop.stop_type))));
                if (index >= 0) setETASelection({ routeIndex, stopIndex: index });
                else message.info("This stop changed. Select it again before editing its ETA.");
              } : undefined}
            onClose={() => {
              setSelectedDrawerJob(null);
              setSelectedMarkerId(null);
            }}
            onJobSaved={async ({ requiresReOptimization, timeChanged }) => {
              const editedRouteIndex = selectedDrawerJob.routeIndex;
              const editedJobId = selectedDrawerJob.job?.id;
              if (route?.id && editedRouteIndex !== undefined && editedJobId !== undefined) {
                if (timeChanged) {
                  try {

                    await fetchOptimization(route.id);
                    message.success("Stop time updated in route successfully");
                  } catch (err: any) {
                    message.error(err?.message || "Failed to update stop time in route");
                  }
                } else if (requiresReOptimization) {
                  await fetchOptimization(route.id);
                  message.info("Job updated. Route parameters changed, please re-optimize when ready.");
                } else {
                  await fetchOptimization(route.id);
                  message.success("Job updated successfully");
                }
              } else {
                if (route?.id) {
                  await fetchOptimization(route.id);
                }
                message.success("Job updated successfully");
              }
            }}
            onEditJob={(jobToEdit) => setEditJobData(jobToEdit)}
            onRemoveJob={selectedDrawerJob.routeIndex !== undefined && selectedDrawerJob.job?.id
              ? () => handleRemoveJob(selectedDrawerJob.routeIndex!, selectedDrawerJob.job!.id)
              : undefined}

          />
        )}
      </div>

      {/* Route Export Preview Modal */}
      <ManualRoutingDrawer plan={route} />
      <MovePickupModal plan={route} selection={pickupMove} onClose={() => setPickupMove(null)} />
      <RouteWaitingModal plan={route} selection={waitingSelection} onClose={() => setWaitingSelection(null)} />
      <CandidateMessagesModal selection={messageSelection} onClose={() => setMessageSelection(null)} />
      <RouteETAModal plan={route} selection={etaSelection} onClose={() => setETASelection(null)}
        onSaved={updated => setSelectedDrawerJob(previous => {
          if (!previous || !etaSelection) return previous;
          const index = route.result.routes[etaSelection.routeIndex]?.stops.findIndex(stop => stop.job_id === previous.stopData?.job_id
            && stop.stop_type === previous.stopData?.stop_type && stop.arrival_time === previous.stopData?.arrival_time);
          return index !== undefined && index >= 0 && updated.stops[index]
            ? { ...previous, stopData: updated.stops[index] } : previous;
        })} />
      <AssignJobsModal plan={route} />
      <RouteExportPreview
        open={showPreview}
        onClose={() => setShowPreview(false)}
        route={route}
        jobs={jobs}
      />

      {/* Add Stop Modal — reuses the existing AddJobsModal / JobForm */}
      <AddJobsModal
        open={addStopRouteIndex !== null}
        setOpen={(open) => {
          if (!open) {
            setAddStopRouteIndex(null);
            targetRouteIndexRef.current = null;
          }
        }}
        createJobs={(payload, token) => {
          const target = targetRouteIndexRef.current ?? addStopRouteIndex;
          if (target === null) throw new Error("Select a route before adding a job.");
          return createPlanJobs(payload, token, target);
        }}
        defaultTemplate={route.result?.routes?.some(r => (r as any).leg !== undefined) ? "worker_shuttle" : undefined}
        defaultDate={route?.scheduled_date ? String(route.scheduled_date) : undefined}
        defaultJobType={
          addStopRouteIndex !== null && route.result?.routes?.[addStopRouteIndex]
            ? ((route.result.routes[addStopRouteIndex] as any).leg === "RETURN" ? "return_only" : "one_way")
            : undefined
        }
      />

      {/* Add New Candidate / Job Modal (from Map control overlay) */}
      <AddJobsModal
        open={isAddJobOpen}
        setOpen={setIsAddJobOpen}
        onCancel={() => setIsAddJobOpen(false)}
        defaultTemplate={route.result?.routes?.some(r => (r as any).leg !== undefined) ? "worker_shuttle" : undefined}
        defaultDate={route?.scheduled_date ? String(route.scheduled_date) : undefined}
        createJobs={(payload, token) => {
          let target = focusedRouteIndex ?? undefined;
          if (target === undefined && allowedRouteIndices?.size) {
            const indices = [...allowedRouteIndices];
            const drivers = new Set(indices.map(index => route.result.routes[index]?.team_member_id));
            if (drivers.size === 1) target = indices[0];
          }
          return createPlanJobs(payload, token, target);
        }}
      />

      {swapVehicleRouteIndex !== null && (
        <SwapVehicleModal
          optimizationId={route.id}
          routeIndex={swapVehicleRouteIndex}
          routes={route.result?.routes || []}
          onClose={() => setSwapVehicleRouteIndex(null)}
          onSuccess={() => {
            void Promise.allSettled([
              fetchOptimization(route.id),
              fetchJobsByIds(route.job_ids || []),
              refreshUndoHistory(),
            ]);
          }}
        />
      )}

      {tripMoveTarget !== null && (
        <MoveTripModal
          optimizationId={route.id}
          routes={route.result?.routes || []}
          selection={tripMoveTarget.selection}
          targetIndex={tripMoveTarget.targetIndex}
          onBusyChange={setIsMovingTrip}
          onClose={() => { setTripMoveTarget(null); tripMoveInProgress.current = false; }}
          onSuccess={async () => {
            setFocusedRouteIndex(null);
            setSelectedMarkerId(null);
            const refreshed = await Promise.allSettled([
              fetchOptimization(route.id), fetchJobsByIds(route.job_ids || []), refreshUndoHistory(),
            ]);
            if (refreshed.some(item => item.status === "rejected")) {
              message.warning("Trip moved. Refresh to update the plan, job details and undo history.");
            }
          }}
        />
      )}

      {changeVehicleRouteIndex !== null && (
        <ChangeVehicleModal
          optimizationId={route.id}
          routeIndex={changeVehicleRouteIndex}
          routes={route.result?.routes || []}
          onClose={() => setChangeVehicleRouteIndex(null)}
          onSuccess={() => {
            void Promise.allSettled([
              fetchOptimization(route.id),
              fetchJobsByIds(route.job_ids || []),
              refreshUndoHistory(),
            ]);
          }}
        />
      )}

      {/* Swap Driver Modal */}
      {swapDriverRouteIndex !== null && (
        <SwapDriverDrawer
          open={true}
          onClose={() => setSwapDriverRouteIndex(null)}
          optimizationId={route.id}
          routeIndex={swapDriverRouteIndex}
          currentDriverId={
            getRouteData(swapDriverRouteIndex)?.team_member_id ?? 0
          }
          currentDriverName={
            getRouteData(swapDriverRouteIndex)?.team_member_name ||
            "Driver name unavailable"
          }
          allDrivers={teams}
          optimizationDriverIds={route.team_member_ids || []}
          onSuccess={handleSwapSuccess}
        />
      )}

      {/* Edit Job Drawer */}
      <Drawer
        title={<EditJobTitle job={editJobData} />}
        size={720}
        onClose={() => setEditJobData(null)}
        open={Boolean(editJobData)}
        destroyOnHidden
      >
        <JobForm
          initialData={editJobData}
          onSubmit={async (updatedJob) => {
            if (updatedJob && editJobData) {
              const getWsTime = (j: any, key: string) => j?.worker_shuttle_detail?.[key] || j?.[key];
              const getPdTime = (j: any, key: string) => j?.pickup_delivery_detail?.[key] || j?.[key];

              const oldStart = getWsTime(editJobData, "start_hour") || getPdTime(editJobData, "time_window_start");
              const oldEnd = getWsTime(editJobData, "end_hour") || getPdTime(editJobData, "time_window_end");
              const newStart = getWsTime(updatedJob, "start_hour") || getPdTime(updatedJob, "time_window_start");
              const newEnd = getWsTime(updatedJob, "end_hour") || getPdTime(updatedJob, "time_window_end");

              const timeChanged = oldStart !== newStart || oldEnd !== newEnd;
              const editedRouteIndex = selectedDrawerJob?.routeIndex;
              const editedJobId = updatedJob.id;

              if (timeChanged && route?.id && editedRouteIndex !== undefined && selectedDrawerJob?.job?.id === editedJobId) {
                try {

                  await fetchOptimization(route.id);
                  message.success("Stop time updated in route successfully");
                } catch (err: any) {
                  message.error(err?.message || "Failed to update stop time in route");
                }
              } else if (route?.id) {
                await fetchOptimization(route.id);
              }
            }

            setEditJobData(null);
            // The refreshed server stops indicate actual routing changes.
            // Contact-only edits must not prompt a paid reoptimization.
            if (selectedDrawerJob && updatedJob) {
              setSelectedDrawerJob((prev) =>
                prev ? { ...prev, job: updatedJob } : null
              );
            }
          }}
        />
      </Drawer>

      <Modal
        open={removeAreaJobIds !== null}
        title="Remove Selected Jobs from Routes"
        onCancel={() => { if (!isRemovingJob) setRemoveAreaJobIds(null); }}
        maskClosable={!isRemovingJob}
        closable={!isRemovingJob}
        footer={[
          <Button key="cancel" disabled={isRemovingJob} onClick={() => setRemoveAreaJobIds(null)}>Cancel</Button>,
          <Button key="selected" danger disabled={isRemovingJob} onClick={() => handleRemoveAreaJobs(false)}>Remove Selected Legs</Button>,
          ...(removeAreaJobIds?.some(id => isRoundTripBooking(jobs.find(job => job.id === id))) ? [
            <Button key="both" type="primary" danger disabled={isRemovingJob} onClick={() => handleRemoveAreaJobs(true)}>Remove Both Legs</Button>,
          ] : []),
        ]}
      >
        Remove {removeAreaJobIds?.length || 0} selected job(s), including their pickup and drop-off stops.
        For round-trip bookings, choose whether to include the opposite legs. Jobs move to Unassigned and can be restored with Undo.
      </Modal>

      {(() => {
        // Each leg of the booking with its driver and first stop time, read from the plan as it is now.
        const target = removeJobTarget;
        // Jobs that leave the plan with the current choice, so each trip's "stops after" is exact even when
        // both legs sit on the same driver's trip.
        const leaving = new Set<number>(target ? [target.jobId, ...(removeBothLegs && target.partnerJobId ? [target.partnerJobId] : [])] : []);
        const legOf = (jobId: number | undefined, current: boolean): RemovalLeg | null => {
          if (!jobId) return null;
          const job = jobs.find(item => item.id === jobId);
          const trip = (route.result?.routes ?? []).find(item => (item.stops ?? []).some((stop: any) => stop.job_id === jobId));
          const own = (trip?.stops ?? []).filter((stop: any) => stop.job_id === jobId);
          const kind = (stop: any) => String(stop.stop_type || "").toLowerCase();
          const pick = own.find(stop => ["pickup", "pick_up"].includes(kind(stop))) ?? own[0];
          const drop = own.find(stop => ["dropoff", "drop_off"].includes(kind(stop))) ?? own[own.length - 1];
          const stopOf = (stop: any) => stop ? { time: stop.arrival_time ?? null, place: stop.address_formatted ?? null } : undefined;
          return {
            jobId, current,
            direction: !target?.partnerJobId ? null : job?.job_type === "return_only" ? "Return" : "Outbound",
            driverName: trip?.team_member_name || null,
            pickup: stopOf(pick), dropoff: own.length > 1 ? stopOf(drop) : undefined,
            tripStopsBefore: trip ? getGroupedStopsCount(trip.stops) : undefined,
            tripStopsAfter: trip ? getGroupedStopsCount((trip.stops ?? []).filter((stop: any) => !leaving.has(stop.job_id))) : undefined,
            status: job?.status ?? null,
          };
        };
        const legs = target ? [legOf(target.jobId, true), legOf(target.partnerJobId, false)].filter(Boolean) as RemovalLeg[] : [];
        const job: any = target ? jobs.find(item => item.id === target.jobId) : undefined;
        const passenger = job ? (job.worker_shuttle_detail?.candidate_name || job.custom_fields?.candidate_name
          || [job.first_name, job.last_name].filter(Boolean).join(" ") || null) : null;
        return <RemoveBookingModal open={target !== null} passenger={passenger} legs={legs} both={removeBothLegs}
          planShared={Boolean(sharingState?.last_shared_at || route.last_shared_at)}
          removing={isRemovingJob} onBothChange={setRemoveBothLegs}
          onCancel={() => { setRemoveJobTarget(null); setRemoveBothLegs(false); }}
          onConfirm={() => { void handleRoundTripRemoval(removeBothLegs && legs.length > 1); }} />;
      })()}

      {(() => {
        const target = reoptimizeTarget ? route.result?.routes?.[reoptimizeTarget.routeIndex] : undefined;
        const stops = (target?.stops ?? []).filter((stop: any) => stop.job_id != null);
        const jobCount = new Set(stops.map((stop: any) => stop.job_id)).size;
        // Stops already worked on the day (done, in transit, no-show, skipped). Re-optimizing a trip like this
        // can move or re-time them, so the dispatcher is told before, not after.
        const jobStatusById = new Map(jobs.map(job => [String(job.id), String(job.status || "").toLowerCase()]));
        const startedStops = stops.filter((stop: any) => {
          const own = String(stop.status || "").toLowerCase();
          const jobStatus = jobStatusById.get(String(stop.job_id)) ?? "";
          return (own && own !== "pending") || ["in_transit", "in_progress", "completed", "failed", "skipped"].includes(jobStatus);
        }).length;
        const times = (target?.stops ?? []).map((stop: any) => stop.arrival_time).filter(Boolean).sort();
        const first = times[0] ? dayjs(times[0]) : null, last = times.length ? dayjs(times[times.length - 1]) : null;
        const removals = reoptimizeTarget ? pendingDeletedJobIds.size : 0;
        const who = target?.team_member_name || null;
        const hasEditedTimes = target?.stops?.some(stop => stop.manual_eta ?? Boolean(stop.time_edited && !stop.is_edited)) ?? false;
        return <ReoptimizeTripModal open={reoptimizeTarget !== null} who={who} jobCount={jobCount} first={first} last={last}
          vehicleName={target?.vehicle_name} startedStops={startedStops} removals={removals} keep={Boolean(reoptimizeTarget?.keepOrder)}
          hasEditedTimes={hasEditedTimes} keepEditedTimes={reoptimizeTarget?.keepEditedTimes ?? true}
          onKeepEditedTimesChange={keepEditedTimes => setReoptimizeTarget(current => current ? { ...current, keepEditedTimes } : current)}
          running={reoptimizeRunning} onKeepChange={keepOrder => setReoptimizeTarget(current => current ? { ...current, keepOrder } : current)}
          onCancel={() => setReoptimizeTarget(null)}
          onConfirm={async () => {
              if (!reoptimizeTarget) return;
              setReoptimizeRunning(true);
              const { routeIndex, keepOrder, keepEditedTimes } = reoptimizeTarget;
              setProgressInfo({ title: keepOrder ? `Recalculating ${who ?? "the trip"}'s times` : `Re-optimizing ${who ?? "the trip"}'s trip`,
                context: `${jobCount} jobs · ${keepOrder ? "keeping your stop order" : "finding the best order"}`, activities: planActivities(routeIndex, keepOrder) });
              setReoptimizeTarget(null);
              try { await runReOptimize(routeIndex, keepOrder, keepEditedTimes); } finally { setReoptimizeRunning(false); }
            }} />;
      })()}
      <ShareDriversModal open={shareDialogOpen} drivers={shareDrivers} lastSharedAt={sharingState?.last_shared_at ?? route.last_shared_at}
        sharing={isSharing} whatsApp={Boolean(isWorkerShuttle && messagingEnabled)} onCancel={() => setShareDialogOpen(false)}
        onShare={(ids, everyone, thenWhatsApp) => { setWhatsAppNext(thenWhatsApp); void handleShareSelected(ids, everyone); }}
        onWhatsAppOnly={() => { setShareDialogOpen(false); setMessageSelection({ planId: route.id }); }} />
      <Modal
        open={shareResult !== null}
        onCancel={() => { setShareResult(null); setWhatsAppNext(false); }}
        onOk={() => {
          const next = whatsAppNext && (shareResult?.shared_count ?? 0) > 0;
          setShareResult(null); setWhatsAppNext(false);
          if (next) setMessageSelection({ planId: route.id });
        }}
        rootClassName="lang"
        width={480}
        title={shareResult && (() => {
          const skipped = shareResult.skipped_drivers?.length ?? 0;
          const shared = shareResult.shared_count;
          return <span className="flex items-center gap-2">
            {shared > 0 && !skipped
              ? <CheckCircle size={20} weight="fill" color="#1F845A" aria-hidden="true" />
              : <CircleX size={20} color={shared > 0 ? "#B38600" : "#C9372C"} aria-hidden="true" />}
            {shared === 0 ? "Nothing was shared"
              : skipped ? `Shared with ${shared} of ${shared + skipped} ${shared + skipped === 1 ? "person" : "people"}`
              : `Shared with ${shared} ${shared === 1 ? "person" : "people"}`}
          </span>;
        })()}
        okText={whatsAppNext && (shareResult?.shared_count ?? 0) > 0 ? "Next: WhatsApp confirmations" : "Done"}
        cancelButtonProps={{ style: { display: "none" } }}
        centered
      >
        {shareResult && (() => {
          const nameOf = (id: number) => shareDrivers.find(driver => driver.id === id)?.name
            ?? (route.result?.routes ?? []).find(trip => trip.team_member_id === id)?.team_member_name ?? `Team member #${id}`;
          const online = new Set(shareResult.online_drivers);
          const people = [...new Set(shareResult.driver_ids ?? [])];
          const live = people.filter(id => online.has(id)).length;
          return <div className="flex flex-col gap-4 pt-1">
            <p className="m-0 text-[13px] text-[#4A5750]">
              {shareResult.last_shared_at ? `Sent ${dayjs(shareResult.last_shared_at).format("ddd, MMM D [at] h:mm A")}. ` : ""}
              {people.length > 0 && (live === people.length ? "It was sent live to everyone's driver app."
                : live === 0 ? "Each person gets it the next time their driver app opens or reconnects."
                : `Sent live to ${live}; the rest get it when their app opens.`)}
            </p>
            {people.length > 0 && <ul className="m-0 list-none border-t border-[#E3E8E5] p-0" aria-label="People the plan was shared with">
              {people.map(id => {
                const isLive = online.has(id);
                return <li key={id} className="flex items-center justify-between gap-3 border-b border-[#E3E8E5] py-2.5">
                  <span className="min-w-0 truncate text-[13px] text-[#12211A]">{nameOf(id)}</span>
                  <span className={`inline-flex shrink-0 items-center gap-1.5 text-[12px] ${isLive ? "text-[#1F845A]" : "text-[#4A5750]"}`}>
                    {isLive ? <CheckCircle size={14} weight="fill" aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
                    {isLive ? "Sent live to their app" : "Arrives when their app opens"}
                  </span>
                </li>;
              })}
            </ul>}
            {!!shareResult.skipped_drivers?.length && <section aria-label="Not shared" className="flex flex-col gap-2">
              <h3 className="m-0 text-[11px] font-medium uppercase tracking-wide text-[#C9372C]">Not shared</h3>
              <ul className="m-0 list-none border-t border-[#E3E8E5] p-0">
                {shareResult.skipped_drivers.map(driver => <li key={driver.driver_id} className="border-b border-[#E3E8E5] py-2.5">
                  <div className="text-[13px] text-[#12211A]">{driver.driver_name}</div>
                  <div className="mt-0.5 text-[12px] text-[#C9372C]">{driver.reason}</div>
                </li>)}
              </ul>
              <p className="m-0 text-[12px] text-[#626E67]">Their phones keep the version they had before. Fix the reason, then share again.</p>
            </section>}
            {shareResult.notifications_pending && <p className="m-0 border-l-2 border-[#B38600] bg-[#FFF8E6] px-3 py-2 text-[12px] text-[#4A5750]">
              The plan is saved, but some live alerts are delayed. Drivers still get it when their app refreshes; share again to retry the alert.
            </p>}
            {shareResult.shared_count === 0 && !shareResult.skipped_drivers?.length && (
              <p className="m-0 text-[13px] text-[#4A5750]">No trips in this plan have a driver yet. Assign drivers, then share.</p>
            )}
          </div>;
        })()}
      </Modal>
    </div>
  );
};

export default OptimizationView;
