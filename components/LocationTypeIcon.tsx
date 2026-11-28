import { LOCATION_ICON_SVG, iconForType } from "@/lib/locationTypes/locationTypeIcons";

/**
 * The icon for a location type, in the same shapes the map markers use.
 * Pass `icon` for a specific icon, or `type` (and `label`) to resolve it from the type.
 */
export default function LocationTypeIcon({ icon, type, label, saved, size = 16, weight = "light", className, title }: {
  icon?: string; type?: string | null; label?: string; saved?: string | null;
  size?: number; weight?: "light" | "bold"; className?: string; title?: string;
}) {
  const key = icon && LOCATION_ICON_SVG[icon] ? icon : iconForType(type, label, saved);
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" className={className} role={title ? "img" : undefined}
      aria-label={title} aria-hidden={title ? undefined : true} focusable="false"
      dangerouslySetInnerHTML={{ __html: (title ? `<title>${title.replace(/[<&]/g, "")}</title>` : "") + LOCATION_ICON_SVG[key][weight] }} />
  );
}
