"use client";
import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  GoogleMap,
  useJsApiLoader,
  Marker,
  InfoWindow,
  Polygon,
  DrawingManager,
} from "@react-google-maps/api";
import { Button, Dropdown, Tooltip } from "antd";
import { Layers, Maximize2, Minimize2, ChevronUp, ChevronDown } from "lucide-react";
import { Job, JobType } from "@/types/job.type";
import { createCustomMarkerIcon } from "@/utils/customMapMarker";

// Declared outside the component to keep the reference stable across renders.
// Including 'drawing' here ensures the DrawingManager in ServiceZoneMap works
// even though both components share the same useJsApiLoader id.
export const GOOGLE_MAPS_LIBRARIES: ("drawing" | "geometry" | "places")[] = [
  "drawing",
  "geometry",
  "places",
];

type MapType = "roadmap" | "satellite" | "hybrid" | "terrain";

const containerStyle = {
  width: "100%",
  height: "100%",
};

const mapTypeStyles: React.CSSProperties = {
  backgroundColor: "white",
  borderRadius: "0px",
  boxShadow: "0 4px 16px rgba(0,0,0,0.15)",
  padding: "8px 0",
  minWidth: "220px",
  maxHeight: "80vh",
  overflowY: "auto",
};

const defaultCenter = {
  lat: 37.7749,
  lng: -122.4194,
};

export interface MarkerData {
  id: string | number;
  iconLabel?: string;
  position: google.maps.LatLngLiteral;
  title?: string;
  description?: string;
  duration?: number;
  timeWindowStart?: string;
  timeWindowEnd?: string;
  jobType?: JobType | string;
  jobData?: Pick<Job, "id" | "address_formatted" | "status" | "location"> | Job | any;
  sequenceNumber?: number;
  color?: string;
  isDepot?: boolean;
  /** "start" | "end" | "depot" — which route endpoint this depot marker is. */
  depotKind?: string;
  /** Route depot markers only: whose trip this is and when it leaves or returns, for the map card. */
  depotInfo?: {
    time?: string;
    driverName?: string | null;
    vehicleName?: string | null;
    tripStart?: string;
    tripEnd?: string;
    jobCount?: number;
  };
  stopType?: string;
  /** The visit's own progress (completed, partly_done, failed, skipped); wins over the job's status. */
  stopStatus?: string;
  /** Jobs handled at this one visit; 2 or more adds the seat meter inside the marker. */
  jobCount?: number;
  draggable?: boolean;
  /** Index of the route this marker belongs to, used for route focus filtering. */
  routeIndex?: number;
  isPendingDelete?: boolean;
  isAdditionalLocation?: boolean;
  locationType?: string;
  zIndex?: number;
  comparison?: {
    jobId: string;
    name?: string;
    driverName?: string;
    stopNumber?: number;
    leg?: string;
    arrivalTime?: string;
    unassigned: boolean;
  };
}

export interface PolylineData {
  id?: string;
  path: google.maps.LatLngLiteral[];
  options?: google.maps.PolylineOptions;
}

export interface GoogleMapsProps {
  center?: google.maps.LatLngLiteral;
  zoom?: number;
  markers?: MarkerData[];
  polylines?: PolylineData[];
  InfoWindowModal?: React.FC<{ marker: MarkerData; onClose?: () => void }>;
  selectedMarkerId?: string | number | null;
  onMarkerSelect?: (markerId: string | number | null) => void;
  /** Fired when the user clicks empty map space (not a marker or polyline). */
  onMapClick?: () => void;
  onMarkerDragEnd?: (
    markerId: string | number,
    newPosition: google.maps.LatLngLiteral,
  ) => void;
  showMapTypeControl?: boolean;
  showZoomControl?: boolean;
  showDirectionArrows?: boolean;
  onToggleFullscreen?: () => void;
  onToggleCollapse?: () => void;
  mapViewState?: "normal" | "fullscreen" | "collapsed";
  mapToolbarExtra?: React.ReactNode;
  layersDropdownExtra?: React.ReactNode;
  showInfoWindow?: (marker: MarkerData) => boolean;
  /** When true, the next map clicks draw a selection polygon. */
  isDrawingArea?: boolean;
  /** Fired when the user closes a polygon while drawing. */
  onAreaDrawn?: (path: google.maps.LatLngLiteral[]) => void;
  /** A finished selection polygon to render on the map. */
  selectionArea?: google.maps.LatLngLiteral[] | null;
  /** When set, frame these comparison points and restore the previous viewport on exit. */
  comparisonPoints?: google.maps.LatLngLiteral[] | null;
}

const GoogleMaps: React.FC<GoogleMapsProps> = ({
  center = defaultCenter,
  zoom = 12,
  markers = [],
  polylines = [],
  InfoWindowModal,
  selectedMarkerId,
  onMarkerSelect,
  onMapClick,
  onMarkerDragEnd,
  showMapTypeControl = true,
  showZoomControl = true,
  showDirectionArrows = false,
  onToggleFullscreen,
  onToggleCollapse,
  mapViewState = "normal",
  mapToolbarExtra,
  layersDropdownExtra,
  showInfoWindow,
  isDrawingArea = false,
  onAreaDrawn,
  selectionArea = null,
  comparisonPoints = null,
}) => {
  const { isLoaded } = useJsApiLoader({
    id: "google-map-script",
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_API_KEY || "",
    version: "3.64",
    libraries: GOOGLE_MAPS_LIBRARIES,
  });
  const [mapTypeId, setMapTypeId] = useState<MapType>("roadmap");
  const [selectedMarker, setSelectedMarker] = useState<MarkerData | null>(null);

  // Hold a state to the google.maps.Map instance so that its initialization triggers useEffect hooks.
  const [map, setMap] = useState<google.maps.Map | null>(null);
  // Hold references to all native google.maps.Polyline instances currently on the map.
  const nativePolylinesRef = useRef<google.maps.Polyline[]>([]);
  const previousViewportRef = useRef<{ center: google.maps.LatLngLiteral; zoom: number } | null>(null);

  const onLoad = useCallback(
    function callback(mapInstance: google.maps.Map) {
      setMap(mapInstance);
      mapInstance.setCenter(center);
      mapInstance.setZoom(zoom);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const onUnmount = useCallback(() => {
    // Clean up all native polylines when the map unmounts.
    nativePolylinesRef.current.forEach((p) => p.setMap(null));
    nativePolylinesRef.current = [];
    setMap(null);
  }, []);

  const handleMapTypeChange = (type: MapType) => {
    setMapTypeId(type);
  };

  // Sync selected marker with external selectedMarkerId prop & trigger 3-jump bounce animation
  const [bouncingMarkerId, setBouncingMarkerId] = useState<string | number | null>(null);

  useEffect(() => {
    if (selectedMarkerId !== undefined && selectedMarkerId !== null) {
      const marker = markers.find((m) => String(m.id) === String(selectedMarkerId));
      setSelectedMarker(marker || null);
      setBouncingMarkerId(null);
      const rAF = requestAnimationFrame(() => {
        setBouncingMarkerId(selectedMarkerId);
      });
      const timer = setTimeout(() => {
        setBouncingMarkerId(null);
      }, 2100); // 3 bounce cycles (~700ms each)
      return () => {
        cancelAnimationFrame(rAF);
        clearTimeout(timer);
      };
    } else {
      setSelectedMarker(null);
      setBouncingMarkerId(null);
    }
  }, [selectedMarkerId, markers]);

  // Imperatively manage native google.maps.Polyline instances.
  // This guarantees old polylines are fully removed from the canvas whenever
  // the polylines prop changes — React declarative <Polyline> components from
  // @react-google-maps/api are not reliable for this because they can leave
  // orphaned native canvas objects behind when the list shrinks or changes.
  useEffect(() => {
    if (!map) return;

    // Destroy every existing native polyline.
    nativePolylinesRef.current.forEach((p) => p.setMap(null));
    nativePolylinesRef.current = [];

    // Create fresh native polylines for the current prop value.
    nativePolylinesRef.current = polylines.map((line) => {
      return new google.maps.Polyline({
        path: line.path,
        map: map,
        ...line.options,
      });
    });

    // Cleanup when effect re-runs or component unmounts.
    return () => {
      nativePolylinesRef.current.forEach((p) => p.setMap(null));
      nativePolylinesRef.current = [];
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polylines, map]);

  useEffect(() => {
    if (!map) return;
    if (comparisonPoints === null) {
      const previous = previousViewportRef.current;
      if (previous) {
        map.setCenter(previous.center);
        map.setZoom(previous.zoom);
        previousViewportRef.current = null;
      }
      return;
    }
    if (!previousViewportRef.current) {
      const currentCenter = map.getCenter();
      const currentZoom = map.getZoom();
      if (currentCenter && currentZoom !== undefined) {
        previousViewportRef.current = { center: currentCenter.toJSON(), zoom: currentZoom };
      }
    }
    if (!comparisonPoints.length) return;
    const bounds = new google.maps.LatLngBounds();
    comparisonPoints.forEach(point => bounds.extend(point));
    const div = map.getDiv();
    if (!div.clientWidth || !div.clientHeight) return;
    const compact = window.matchMedia("(max-width: 639px)").matches;
    const padding = {
      left: compact ? 20 : Math.min(380, Math.floor(div.clientWidth * 0.45)),
      right: Math.min(60, Math.floor(div.clientWidth * 0.1)),
      top: Math.min(60, Math.floor(div.clientHeight * 0.15)),
      bottom: compact ? Math.floor(div.clientHeight * 0.58) : Math.min(60, Math.floor(div.clientHeight * 0.15)),
    };
    map.fitBounds(bounds, padding);
    const listener = google.maps.event.addListenerOnce(map, "idle", () => {
      if ((map.getZoom() ?? 0) > 15) {
        map.setCenter(bounds.getCenter());
        map.setZoom(15);
        map.panBy((padding.right - padding.left) / 2, (padding.bottom - padding.top) / 2);
      }
    });
    return () => google.maps.event.removeListener(listener);
  }, [comparisonPoints, map, mapViewState]);

  if (!isLoaded) {
    return <></>;
  }

  return (
    <GoogleMap
      mapContainerStyle={containerStyle}
      center={center}
      zoom={zoom}
      onLoad={onLoad}
      onUnmount={onUnmount}
      onClick={() => onMapClick?.()}
      options={{
        mapTypeId: mapTypeId,
        disableDefaultUI: true,
        zoomControl: showZoomControl ? true : false,
        styles: [
          {
            featureType: "poi",
            elementType: "labels",
            stylers: [{ visibility: "off" }],
          },
        ],
      }}
    >
      {onAreaDrawn && (
        <DrawingManager
          drawingMode={
            isDrawingArea ? google.maps.drawing.OverlayType.POLYGON : null
          }
          onPolygonComplete={(polygon) => {
            const path = polygon
              .getPath()
              .getArray()
              .map((p) => ({ lat: p.lat(), lng: p.lng() }));
            polygon.setMap(null);
            onAreaDrawn(path);
          }}
          options={{
            drawingControl: false,
            polygonOptions: {
              fillColor: "#E8834B",
              fillOpacity: 0.2,
              strokeColor: "#E8834B",
              strokeWeight: 2,
              clickable: false,
              zIndex: 1,
            },
          }}
        />
      )}
      {selectionArea && selectionArea.length > 2 && (
        <Polygon
          paths={selectionArea}
          options={{
            fillColor: "#E8834B",
            fillOpacity: 0.2,
            strokeColor: "#E8834B",
            strokeWeight: 2.5,
            clickable: false,
            zIndex: 1,
          }}
        />
      )}
      {/* Unified Map Controls Toolbar (Fullscreen, Collapse, Layers) */}
      {(onToggleFullscreen || onToggleCollapse || showMapTypeControl) && (
        <div
          className="map-controls"
          style={{
            position: "absolute",
            top: "10px",
            right: "10px",
            zIndex: 1,
            display: "flex",
            alignItems: "center",
            backgroundColor: "white",
            boxShadow: "none",
            border: "1px solid #C4CCC7",
            borderRadius: "0px",
          }}
        >
          {mapToolbarExtra && (
            <>
              {mapToolbarExtra}
              <div className="w-[1px] h-5 bg-gray-200" />
            </>
          )}

          {onToggleFullscreen && (
            <Tooltip title={mapViewState === "fullscreen" ? "Exit Fullscreen" : "Fullscreen Map"}>
              <Button
                type="text"
                onClick={onToggleFullscreen}
                aria-label="Toggle Fullscreen Map"
                style={{
                  height: "32px",
                  width: "32px",
                  padding: 0,
                  borderRadius: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                className={`transition-colors ${
                  mapViewState === "fullscreen"
                    ? "!bg-[#003220] !text-white hover:!bg-[#002518] hover:!text-white"
                    : "hover:!bg-emerald-50 hover:!text-[#003220] text-gray-700"
                }`}
              >
                {mapViewState === "fullscreen" ? (
                  <Minimize2 size={16} color="#ffffff" />
                ) : (
                  <Maximize2 size={16} />
                )}
              </Button>
            </Tooltip>
          )}

          {onToggleCollapse && (
            <>
              {onToggleFullscreen && <div className="w-[1px] h-5 bg-gray-200" />}
              <Tooltip title={mapViewState === "collapsed" ? "Expand Map View" : "Collapse Map View"}>
                <Button
                  type="text"
                  onClick={onToggleCollapse}
                  aria-label="Toggle Collapse Map"
                  style={{
                    height: "32px",
                    width: "32px",
                    padding: 0,
                    borderRadius: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                  className={`transition-colors ${
                    mapViewState === "collapsed"
                      ? "!bg-[#003220] !text-white hover:!bg-[#002518] hover:!text-white"
                      : "hover:!bg-emerald-50 hover:!text-[#003220] text-gray-700"
                  }`}
                >
                  {mapViewState === "collapsed" ? (
                    <ChevronDown size={16} color="#ffffff" />
                  ) : (
                    <ChevronUp size={16} />
                  )}
                </Button>
              </Tooltip>
            </>
          )}

          {showMapTypeControl && (
            <>
              {(onToggleFullscreen || onToggleCollapse) && <div className="w-[1px] h-5 bg-gray-200" />}
              <Dropdown
                popupRender={() => (
                  <div
                    style={mapTypeStyles}
                    onClick={(e) => e.stopPropagation()}
                    className="custom-scrollbar"
                  >
                    {layersDropdownExtra && (
                      <div className="px-3 pb-2 mb-2 border-b border-[#E3E8E5]">
                        {layersDropdownExtra}
                      </div>
                    )}
                    <div className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#626E67]">
                      Base map
                    </div>
                    <div role="radiogroup" aria-label="Base map" className="mx-3 mb-1 grid grid-cols-4 border border-[#D5DCD8]">
                      {(["roadmap", "satellite", "hybrid", "terrain"] as MapType[]).map((type, index) => {
                        const active = mapTypeId === type;
                        return (
                          <button key={type} type="button" role="radio" aria-checked={active}
                            onClick={() => handleMapTypeChange(type)}
                            className={`h-10 sm:h-7 cursor-pointer border-0 px-1 text-[12px] ${index > 0 ? "border-l border-solid border-[#D5DCD8]" : ""} ${
                              active ? "bg-[#003220] font-medium text-white" : "bg-white text-[#4A5750] hover:bg-[#F3F6F4] hover:text-[#12211A]"}`}>
                            {type === "roadmap" ? "Map" : type.charAt(0).toUpperCase() + type.slice(1)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                trigger={["click"]}
                placement="bottomRight"
              >
                <Button
                  type="text"
                  style={{
                    height: "32px",
                    width: "32px",
                    padding: 0,
                    borderRadius: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#1f2937",
                  }}
                  className="hover:!bg-emerald-50 hover:!text-[#003220] transition-colors"
                >
                  <Layers size={16} />
                </Button>
              </Dropdown>
            </>
          )}
        </div>
      )}

      {/* Child components, such as markers, info windows, etc. */}
      {markers.map((marker) => {
        const markerNumber =
          marker.iconLabel ?? marker.sequenceNumber ?? marker.jobData?.id ?? marker.id;

        const status =
          marker.stopStatus ||
          (marker.jobData && "status" in marker.jobData
            ? marker.jobData.status
            : undefined) || "draft";

        const isSelected =
          selectedMarker?.id === marker.id ||
          (selectedMarkerId !== undefined &&
            selectedMarkerId !== null &&
            String(selectedMarkerId) === String(marker.id));

        const isBouncing =
          bouncingMarkerId !== null &&
          String(bouncingMarkerId) === String(marker.id);

        const depotLabel = marker.isDepot
          ? marker.depotKind === "start"
            ? "Start"
            : marker.depotKind === "end"
              ? "End"
              : "Depot"
          : undefined;

        const icon = createCustomMarkerIcon(
          markerNumber,
          status,
          isSelected,
          marker.color,
          marker.isDepot,
          depotLabel,
          marker.depotKind,
          marker.stopType,
          (marker as any).isNew,
          (marker as any).isTimeEdited,
          marker.isAdditionalLocation,
          marker.locationType,
          marker.jobCount,
        );

        return (
          <Marker
            key={marker.id}
            position={marker.position}
            title={marker.title}
            icon={icon}
            opacity={marker.isPendingDelete ? 0.35 : 1.0}
            draggable={marker.draggable}
            zIndex={
              isSelected
                ? 1000000
                : marker.zIndex !== undefined
                  ? marker.zIndex
                  : marker.isAdditionalLocation
                    ? 0 // reference places sit under the work
                    : marker.isDepot
                      ? 99999
                      : 100 + (marker.sequenceNumber ?? 1)
            }
            animation={
              isBouncing && typeof window !== "undefined" && window.google?.maps?.Animation
                ? window.google.maps.Animation.BOUNCE
                : undefined
            }
            onClick={() => {
              setSelectedMarker(marker);
              setBouncingMarkerId(marker.id);
              setTimeout(() => setBouncingMarkerId(null), 2100);
              onMarkerSelect?.(marker.id);
            }}
            onDragEnd={(e) => {
              if (e.latLng && onMarkerDragEnd) {
                onMarkerDragEnd(marker.id, {
                  lat: e.latLng.lat(),
                  lng: e.latLng.lng(),
                });
              }
            }}
          />
        );
      })}

      {selectedMarker &&
        InfoWindowModal &&
        (!showInfoWindow || showInfoWindow(selectedMarker)) && (
          <InfoWindow
            position={selectedMarker.position}
            onCloseClick={() => {
              setSelectedMarker(null);
              onMarkerSelect?.(null);
            }}
            options={{
              pixelOffset: new window.google.maps.Size(0, -30),
              maxWidth: 280,
            }}
          >
            <InfoWindowModal
              marker={selectedMarker}
              onClose={() => {
                setSelectedMarker(null);
                onMarkerSelect?.(null);
              }}
            />
          </InfoWindow>
        )}
    </GoogleMap>
  );
};

export default React.memo(GoogleMaps);
