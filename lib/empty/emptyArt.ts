/**
 * Empty-state drawings, in the same line style as the loader: thin gray-green outlines with one
 * brand-green accent and a short dashed "route" line. Plain SVG strings, so they work in React
 * (dangerouslySetInnerHTML) and in AG Grid's HTML overlay alike. 64 x 64, no fills behind shapes.
 */
export type EmptyKind = "jobs" | "routes" | "schedule" | "search" | "team" | "vehicles" | "locations" | "chart" | "generic";

const B = 'stroke="#C3CFC8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"';
const G = 'stroke="#0B5D3B" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="none"';
const D = 'stroke="#8CCB98" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="2.5 3.5" fill="none"';
// A soft ground line under every drawing, so they sit on the page rather than float
const GROUND = `<path d="M10 58h44" ${B} stroke-opacity=".55"/>`;

const ART: Record<EmptyKind, string> = {
  jobs: `<path d="M18 12h28v40H18z" ${B}/><path d="M24 24h16M24 31h16M24 38h10" ${B}/><path d="M26 9h12v6H26z" ${G}/><path d="M24 45h6" ${D}/>`,
  routes: `<path d="M19 46c9 0 7-14 15-16s9-4 11-8" ${D}/><path d="M18 26a6 6 0 0 1 6 6c0 5-6 11-6 11s-6-6-6-11a6 6 0 0 1 6-6z" ${B}/><path d="M18 31.5v.01" ${B}/><path d="M46 12v18M46 12h8v6h-8" ${G}/>`,
  schedule: `<path d="M12 16h40v36H12z" ${B}/><path d="M12 25h40M22 11v8M42 11v8M20 32h6M29 32h6M38 32h6M20 40h6M29 40h6" ${B}/><path d="M38 39h7v7h-7z" ${G}/>`,
  search: `<path d="M28 14a12 12 0 1 1 0 24 12 12 0 0 1 0-24z" ${B}/><path d="M37 35l11 11" ${B}/><path d="M21 22a9 9 0 0 1 7-4" ${G}/><path d="M14 50h18" ${D}/>`,
  team: `<path d="M24 18a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM13 48c0-7 5-12 11-12s11 5 11 12" ${B}/><path d="M42 22a5 5 0 1 1 0 10 5 5 0 0 1 0-10z" ${G}/><path d="M36 48c0-6 3-10 7-11 5 0 8 4 8 11" ${G}/>`,
  vehicles: `<path d="M10 22h28v20H10zM38 28h9l7 7v7H38" ${B}/><path d="M18 46a4 4 0 1 1 0 .01M46 46a4 4 0 1 1 0 .01" ${G}/><path d="M15 29h16" ${D}/>`,
  locations: `<path d="M10 18l14-5 16 5 14-5v34l-14 5-16-5-14 5z" ${B}/><path d="M24 13v34M40 18v34" ${B} stroke-opacity=".6"/><path d="M32 22a6 6 0 0 1 6 6c0 5-6 11-6 11s-6-6-6-11a6 6 0 0 1 6-6z" ${G}/>`,
  chart: `<path d="M12 50V14M12 50h42" ${B}/><path d="M20 42v6M29 34v14M38 38v10" ${B}/><path d="M47 24v24" ${G}/><path d="M18 30l10-8 9 5 12-10" ${D}/>`,
  generic: `<path d="M12 30l8-14h24l8 14v18H12z" ${B}/><path d="M12 30h12l3 5h10l3-5h12" ${G}/>`,
};

export function emptyArt(kind: EmptyKind = "generic", size = 64): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${GROUND}${ART[kind] ?? ART.generic}</svg>`;
}

/** Guess the drawing from a message, so existing callers get a fitting one without changes. */
export function kindFromText(text: string): EmptyKind {
  const t = text.toLowerCase();
  if (/match|search|found|filter/.test(t)) return "search";
  if (/route|trip|plan\b|optimi/.test(t)) return "routes";
  if (/schedule|calendar|shift/.test(t)) return "schedule";
  if (/member|driver|team|people/.test(t)) return "team";
  if (/vehicle|fleet|van|bus/.test(t)) return "vehicles";
  if (/location|depot|address|station|place/.test(t)) return "locations";
  if (/job|stop|passenger|booking/.test(t)) return "jobs";
  if (/data|chart|activity|measured/.test(t)) return "chart";
  return "generic";
}
