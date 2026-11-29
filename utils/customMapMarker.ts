import { JobStatus } from "@/types/job.type";
import { STATUS_COLORS } from "./jobs.utils";
import { LOCATION_ICON_SVG } from "@/lib/locationTypes/locationIconData";
import { iconForType } from "@/lib/locationTypes/locationTypeIcons";

/**
 * Creates a custom map marker icon as an SVG data URL
 * @param number - The number to display on the marker
 * @param status - The job status for color selection
 * @param isSelected - Whether the marker is selected (for size adjustment)
 * @returns Google Maps Icon configuration
 */
export const LOCATION_TYPE_COLORS: Record<string, string> = {
  metro_station: "#7c3aed",
  customer_site: "#2563eb",
  end_customer: "#0891b2",
  pickup: "#059669",
  warehouse: "#d97706",
  other: "#64748b",
};

const CUSTOM_TYPE_PALETTE = [
  "#ec4899", // pink
  "#8b5cf6", // violet
  "#f97316", // orange
  "#06b6d4", // cyan
  "#10b981", // emerald
  "#6366f1", // indigo
  "#14b8a6", // teal
  "#e11d48", // rose
  "#84cc16", // lime
];

export const getLocationTypeColor = (type?: string): string => {
  if (!type || !type.trim()) return LOCATION_TYPE_COLORS.metro_station;
  const key = type.toLowerCase().replace(/\s+/g, "_");
  if (LOCATION_TYPE_COLORS[key]) {
    return LOCATION_TYPE_COLORS[key];
  }
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = key.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % CUSTOM_TYPE_PALETTE.length;
  return CUSTOM_TYPE_PALETTE[index];
};

/**
 * Map marker icons as SVG data URLs. Three kinds, three shapes, so a glance tells them apart:
 * - Stop: the timeline's own shape in the trip's colour with the stop number: an arrow up for a pickup,
 *   down for a drop-off, both ends for a visit that does both. Other kinds of stop keep a numbered pin.
 * - Depot: a dark square with a house (start) or flag (end), centred on the place.
 * - Additional location: a white square tile with the type's icon in dark ink, centred and drawn under stops.
 *   It is reference, not work, so it is smaller and quieter than a stop.
 * Status: assigned stops are outlined, completed are filled, failed are filled red.
 * An edited stop carries the same dark pencil disc the timeline uses.
 */

const toIcon = (svg: string, width: number, height: number, anchorX: number, anchorY: number): google.maps.Icon => ({
  url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
  scaledSize: new google.maps.Size(width, height),
  anchor: new google.maps.Point(anchorX, anchorY),
});

const SHADOW = `<filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity="0.28"/></filter>`;

export const createCustomMarkerIcon = (
  number: string | number,
  status: JobStatus,
  isSelected: boolean = false,
  colorOverride?: string,
  isDepot: boolean = false,
  _depotLabel: string = "Depot",
  depotKind?: string,
  stopType?: string,
  isNew: boolean = false,
  isTimeEdited: boolean = false,
  isAdditionalLocation: boolean = false,
  locationType?: string,
  jobCount: number = 1
): google.maps.Icon => {
  const scale = isSelected ? 1.3 : 1;

  if (isDepot) {
    const size = 30 * scale;
    const glyph = depotKind === "end"
      ? `<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>`
      : `<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>`;
    const svg = `<svg width="${size}" height="${size}" viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg"><defs>${SHADOW}</defs>
      <rect x="2" y="2" width="26" height="26" rx="2" fill="${colorOverride || "#003220"}" stroke="#ffffff" stroke-width="1.5" filter="url(#s)"/>
      <g transform="translate(7.5,7.5) scale(0.625)" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none">${glyph}</g></svg>`;
    return toIcon(svg, size, size, size / 2, size / 2);
  }

  if (isAdditionalLocation) {
    // A white tile with the type's icon in dark ink. No type colours: colour on the map belongs to routes,
    // so the icon alone says what the place is. Selected: dark tile, white icon.
    const glyph = LOCATION_ICON_SVG[iconForType(locationType)].bold;
    const size = 24 * scale;
    const tile = isSelected ? "#12211A" : "#ffffff";
    const ink = isSelected ? "#ffffff" : "#12211A";
    const svg = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><defs>${SHADOW}</defs>
      <rect x="1.75" y="1.75" width="20.5" height="20.5" rx="2" fill="${tile}" stroke="#12211A" stroke-opacity="${isSelected ? 1 : 0.55}" stroke-width="1.25" filter="url(#s)"/>
      <g transform="translate(5,5) scale(0.0546875)" fill="${ink}">${glyph}</g></svg>`;
    return toIcon(svg, size, size, size / 2, size / 2);
  }

  const routeColor = colorOverride || STATUS_COLORS[status] || STATUS_COLORS.draft;
  const failed = status === "failed" || status === "cancelled";
  const skipped = (status as string) === "skipped";
  const partly = (status as string) === "partly_done";
  const filled = failed || skipped || status === "completed";
  const color = failed ? "#C9372C" : skipped ? "#9AA59F" : routeColor;
  // Some passengers done, some still to do: a light fill in the trip colour, the same as the timeline.
  const fill = filled ? color : partly ? `${color}40` : "#ffffff";
  const ink = filled ? "#ffffff" : color;
  const ring = isNew ? "#1F845A" : color;

  // Several jobs at one stop: a seat meter inside the marker (see below), so markers keep their size.
  const many = jobCount > 1;
  // Shuttle stops use the timeline's own shapes, so a stop looks the same on the map and on the timeline:
  // an arrow up for a pickup, down for a drop-off, both ends for a visit that does both. Other stops keep the pin.
  const type = String(stopType || "").toLowerCase();
  const shape = type === "pickup" || type === "pick_up" ? "pickup" : type === "dropoff" || type === "drop_off" ? "dropoff" : type === "pickup_dropoff" ? "mixed" : null;
  const SHAPES = {
    pickup: { d: "M 16 2 L 21 10 L 27 10 L 27 34 L 5 34 L 5 10 L 11 10 Z", mid: 22, tipY: 34 },
    dropoff: { d: "M 6 2 L 27 2 L 27 27 L 21 27 L 16 36 L 11 27 L 5 27 L 5 2 Z", mid: 15, tipY: 36 },
    mixed: { d: "M 16 2 L 21 9 L 27 9 L 27 29 L 21 29 L 16 36 L 11 29 L 5 29 L 5 9 L 11 9 Z", mid: 19, tipY: 36 },
  } as const;

  // The same dark pencil disc the timeline shows on edited stops.
  const edited = isTimeEdited ? `<circle cx="3" cy="3" r="5.5" fill="#12211A" stroke="#ffffff" stroke-width="1.5"/>
      <g transform="translate(-0.4,-0.4) scale(0.28)" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></g>` : "";
  const label = String(number);
  const font = label.length >= 3 ? 9 : label.length === 2 ? 11 : 12;

  if (shape) {
    const { d, mid, tipY } = SHAPES[shape];
    // Several jobs at one stop: the timeline's seat meter, one box per passenger (all filled once the stop is done).
    let meter = "";
    if (many) {
      const n = Math.min(jobCount, 6), w = n <= 4 ? 3.6 : 2.7, gap = 1.2, total = n * w + (n - 1) * gap;
      const done = status === "completed";
      meter = jobCount <= 6
        ? Array.from({ length: n }, (_, k) => `<rect x="${(16 - total / 2 + k * (w + gap)).toFixed(2)}" y="${mid + 4}" width="${w}" height="4" fill="${done ? ink : fill}" stroke="${ink}" stroke-width="0.9"/>`).join("")
        : `<rect x="7" y="${mid + 4}" width="12" height="4" fill="${done ? ink : fill}" stroke="${ink}" stroke-width="0.9"/><text x="23.2" y="${mid + 6.3}" font-family="Inter, Arial, sans-serif" font-size="7.5" font-weight="700" fill="${ink}" text-anchor="middle" dominant-baseline="central">${jobCount > 99 ? "99+" : jobCount}</text>`;
    }
    const width = 34 * scale, height = 42 * scale;
    const svg = `<svg width="${width}" height="${height}" viewBox="-1 -2 34 42" xmlns="http://www.w3.org/2000/svg"><defs>${SHADOW}</defs>
      <path d="${d}" fill="${fill}" stroke="${ring}" stroke-width="${isNew ? 2.75 : 1.75}" stroke-linejoin="miter" filter="url(#s)"/>
      <text x="16" y="${many ? mid - 4 : mid}" font-family="Inter, Arial, sans-serif" font-size="${many ? Math.min(font, 11) : font}" font-weight="600" fill="${ink}" text-anchor="middle" dominant-baseline="central">${label}</text>
      ${meter}${edited}</svg>`;
    // Anchor at the arrow's tip (drop-off, both) or the middle of its base (pickup).
    return toIcon(svg, width, height, width * (17 / 34), height * ((tipY + 2) / 42));
  }

  const pinPath = "M16 1C9.9 1 5 5.9 5 12c0 7.4 11 23 11 23s11-15.6 11-23C27 5.9 22.1 1 16 1z";
  const width = 36 * scale;
  const height = 44 * scale;
  const svg = `<svg width="${width}" height="${height}" viewBox="-2 -2 36 44" xmlns="http://www.w3.org/2000/svg"><defs>${SHADOW}</defs>
    <path d="${pinPath}" fill="${fill}" stroke="${ring}" stroke-width="${isNew ? 3 : 2}" filter="url(#s)"/>
    <text x="16" y="12.5" font-family="Inter, Arial, sans-serif" font-size="11" font-weight="600" fill="${ink}" text-anchor="middle" dominant-baseline="central">${label}</text>
    ${edited}</svg>`;
  // Anchor at the pin's tip.
  return toIcon(svg, width, height, width * (18 / 36), height * (37 / 44));
};
