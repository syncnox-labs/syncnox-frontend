import { LOCATION_ICON_SVG, iconForType } from "@/lib/locationTypes/locationTypeIcons";

/**
 * A small copy of a map marker, for legends and the map's "Show on map" list, so each row shows
 * exactly what it switches on the map (utils/customMapMarker.ts draws the real ones):
 * - stop: the trip pin
 * - depot: the dark square with a house
 * - location: the white square with the type's icon
 */
export default function MapMarkerSwatch({ kind, type, size = 18, muted = false }: { kind: "stop" | "depot" | "location"; type?: string | null; size?: number; muted?: boolean }) {
  const style = { opacity: muted ? 0.45 : 1, flexShrink: 0 } as const;
  if (kind === "stop") {
    return (
      <svg width={size * 0.9} height={size} viewBox="0 0 32 36" style={style} aria-hidden="true">
        <path d="M16 1C9.9 1 5 5.9 5 12c0 7.4 11 23 11 23s11-15.6 11-23C27 5.9 22.1 1 16 1z" fill="#fff" stroke="#0B5D3B" strokeWidth="2.5" />
        <circle cx="16" cy="12" r="4" fill="#0B5D3B" />
      </svg>
    );
  }
  if (kind === "depot") {
    return (
      <svg width={size} height={size} viewBox="0 0 30 30" style={style} aria-hidden="true">
        <rect x="1.5" y="1.5" width="27" height="27" rx="2" fill="#003220" />
        <g transform="translate(7.5,7.5) scale(0.625)" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" />
        </g>
      </svg>
    );
  }
  const glyph = LOCATION_ICON_SVG[iconForType(type ?? "other")].bold;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={style} aria-hidden="true">
      <rect x="1.25" y="1.25" width="21.5" height="21.5" rx="2" fill="#fff" stroke="#12211A" strokeOpacity="0.55" strokeWidth="1.25" />
      <g transform="translate(5,5) scale(0.0546875)" fill="#12211A" dangerouslySetInnerHTML={{ __html: glyph }} />
    </svg>
  );
}
