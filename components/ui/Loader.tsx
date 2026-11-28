/**
 * The Syncnox loader: the logo mark builds itself, one facet after another along the S
 * (top, left, centre, right, bottom), holds for a beat, then fades in the same order.
 * Minimal, unmistakably ours. Sized in `em`, so it follows the font size where it sits;
 * antd's Spin sizes it for small / default / large. With reduced motion the full mark simply shows.
 */
export function RouteLoader({ className = "", style, label }: { className?: string; style?: React.CSSProperties; label?: string }) {
  return (
    <span className={`snx-loader ${className}`} style={style} role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 2184 2087" width="1.05em" height="1em" fill="none">
        <path d="M676.901 630.581L426.531 0.0195312L1641.29 0.0195313L1316.74 630.581H676.901Z" fill="#6EB46E" />
        <path d="M426.557 0L0 825.294L250.37 1455.86L676.927 630.562L426.557 0Z" fill="#005F00" />
        <path d="M1933.48 630.554L676.994 630.554L250.438 1455.85H1502.29L1933.48 630.554Z" fill="#002A00" />
        <path d="M1502.19 1455.85L1933.38 630.554L2183.75 1261.12L1757.19 2086.41L1502.19 1455.85Z" fill="#005F00" />
        <path d="M565.629 2086.42L890.183 1455.86H1502.2L1757.21 2086.42H565.629Z" fill="#6EB46E" />
      </svg>
    </span>
  );
}

/** A loader for a whole area: the loop, then one calm line saying what is loading. */
export function AreaLoader({ text = "Loading", size = 32, className = "" }: { text?: string; size?: number; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3.5 ${className}`} role="status" aria-live="polite">
      <RouteLoader style={{ fontSize: size }} />
      <span className="text-[13px] tracking-[0.01em] text-[#4A5750]">{text}</span>
    </div>
  );
}
