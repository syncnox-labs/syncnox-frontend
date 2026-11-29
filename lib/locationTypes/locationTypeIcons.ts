import { LOCATION_ICON_SVG } from "./locationIconData";

export { LOCATION_ICON_GROUPS, LOCATION_ICON_SVG } from "./locationIconData";

/** The six built-in types and the icon each one uses. */
export const DEFAULT_TYPE_ICONS: Record<string, string> = {
  metro_station: "train",
  customer_site: "office",
  end_customer: "person",
  pickup: "meeting",
  warehouse: "warehouse",
  other: "pin",
};

/** Words people use in a type name, and the icon they most likely mean. First match wins, so specific words come first. */
const KEYWORDS: [RegExp, string][] = [
  [/metro|subway|train|rail|station|tram/, "train"],
  [/bus|coach|shuttle stop/, "bus"],
  [/airport|terminal|airline|hangar|aviation/, "airport"],
  [/port|harbou?r|ferry|marina|dock/, "port"],
  [/parking|garage|car ?park/, "parking"],
  [/fuel|gas|petrol/, "fuel"],
  [/charg|ev\b/, "charging"],
  [/hospital|emergency/, "hospital"],
  [/clinic|medical|doctor|health/, "clinic"],
  [/pharma|drug ?store|chemist/, "pharmacy"],
  [/dent/, "dental"],
  [/dialysis|therapy|rehab/, "therapy"],
  [/care home|nursing|senior|elderly|assisted/, "care_home"],
  [/wheelchair|accessib/, "accessible"],
  [/daycare|nursery school|kindergarten|creche/, "daycare"],
  [/school|college|universit|campus|academy/, "school"],
  [/church|mosque|temple|synagogue|worship/, "worship"],
  [/park\b|playground/, "park"],
  [/government|city hall|police|embassy|court/, "government"],
  [/restaurant|kitchen|canteen|cafeteria/, "restaurant"],
  [/cafe|coffee/, "cafe"],
  [/hotel|motel|inn\b|lodg|accommodation/, "hotel"],
  [/venue|event|theat|cinema|concert|hall/, "venue"],
  [/stadium|arena|sport|field/, "sports"],
  [/gym|fitness/, "gym"],
  [/construction|building site|job ?site/, "construction"],
  [/workshop|repair|service cent|mechanic/, "workshop"],
  [/farm|ranch/, "farm"],
  [/recycl|waste|landfill|dump/, "recycling"],
  [/garden|greenhouse|landscap/, "nursery"],
  [/warehouse|storage|distribution|fulfil/, "warehouse"],
  [/factory|plant\b|mill|manufactur|industrial/, "factory"],
  [/supermarket|grocery/, "supermarket"],
  [/shop|store|retail|mall|outlet/, "shop"],
  [/parcel|locker|pickup point|collection point|post/, "parcel"],
  [/bank|atm/, "bank"],
  [/office|headquarter|hq\b|corporate|client|customer site|business/, "office"],
  [/home|house|residen|apartment|condo/, "home"],
  [/customer|patient|passenger|member|person|client/, "person"],
  [/group|team|crew/, "group"],
  [/meet|pick ?up|drop ?off|stop|gate|entrance/, "meeting"],
];

/** Best icon for a type name the system has never seen, e.g. "Dialysis centre" gives "therapy". */
export function guessIcon(name: string): string {
  const text = name.toLowerCase().replace(/_/g, " ");
  return KEYWORDS.find(([re]) => re.test(text))?.[1] ?? "pin";
}

/** The icon to draw for a type: the one saved with it, else the built-in one, else a guess from its name. */
export function iconForType(type?: string | null, label?: string, saved?: string | null): string {
  if (saved && LOCATION_ICON_SVG[saved]) return saved;
  const key = String(type || "").toLowerCase().trim().replace(/\s+/g, "_");
  return DEFAULT_TYPE_ICONS[key] ?? guessIcon(label || key || "");
}
