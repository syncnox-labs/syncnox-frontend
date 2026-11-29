/**
 * The Syncnox loader, drawn as an outline: the logo mark in faint lines, with a dark green
 * stroke and a soft mint tail running around its outer edge, the way Cloudflare traces its cloud.
 * Sized in `em`; the line weight follows the size (see `.snx-loader` in globals.css) so it stays
 * about 1.5 px at every size. With reduced motion the outline simply shows.
 */
const OUTLINE = "M426 0 L1641 0 L1316 630 L1933 630 L2183 1261 L1757 2086 L565 2086 L890 1455 L250 1455 L0 825 Z";
const INNER = "M676 630 L1316 630 M676 630 L426 0 M676 630 L250 1455 M890 1455 L1502 1455 M1502 1455 L1933 630 M1502 1455 L1757 2086";

export function RouteLoader({ className = "", style, label }: { className?: string; style?: React.CSSProperties; label?: string }) {
  return (
    <span className={`snx-loader ${className}`} style={style} role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="-60 -60 2304 2207" width="1.05em" height="1em" fill="none" strokeLinejoin="round" strokeLinecap="round">
        {/* Colours and weights are also set here, so the mark draws even before the stylesheet arrives */}
        <path className="snx-inner" d={INNER} stroke="#E6ECE8" strokeWidth={90} />
        <path className="snx-base" d={OUTLINE} stroke="#D7E2DB" strokeWidth={90} />
        <path className="snx-tail" d={OUTLINE} pathLength={100} stroke="#8CCB98" strokeWidth={90} strokeDasharray="30 70" />
        <path className="snx-trace" d={OUTLINE} pathLength={100} stroke="#0B5D3B" strokeWidth={108} strokeDasharray="16 84" />
      </svg>
    </span>
  );
}

/** A loader for a whole area: the loop, then one calm line saying what is loading. */
export function AreaLoader({ text = "Loading", size = 32, className = "" }: { text?: string; size?: number; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3.5 ${className}`} role="status" aria-live="polite">
      <RouteLoader style={{ fontSize: size, ["--sw" as string]: Math.round(2900 / size) } as React.CSSProperties} />
      <span className="text-[13px] tracking-[0.01em] text-[#4A5750]">{text}</span>
    </div>
  );
}
