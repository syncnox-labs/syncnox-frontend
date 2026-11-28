/**
 * The Syncnox loader: a square loop (like a route that returns to the depot) with a green segment
 * travelling around it, and a small stop in the middle that breathes. Square corners, brand green,
 * no box behind it. Sized in `em`, so it follows the font size of wherever it sits; antd's Spin
 * sizes it for small / default / large. With reduced motion the segment stays still.
 */
export function RouteLoader({ className = "", style, label }: { className?: string; style?: React.CSSProperties; label?: string }) {
  return (
    <span className={`snx-loader ${className}`} style={style} role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none">
        <rect x="2" y="2" width="20" height="20" stroke="#DCE3DF" strokeWidth="2.5" />
        <rect className="snx-loader-run" x="2" y="2" width="20" height="20" stroke="#0B5D3B" strokeWidth="2.5" pathLength="100" strokeDasharray="22 78" />
        <rect className="snx-loader-stop" x="9.5" y="9.5" width="5" height="5" fill="#0B5D3B" />
      </svg>
    </span>
  );
}

/** A loader for a whole area: the loop, then one calm line saying what is loading. */
export function AreaLoader({ text = "Loading", size = 32, className = "" }: { text?: string; size?: number; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 ${className}`} role="status" aria-live="polite">
      <RouteLoader style={{ fontSize: size }} />
      <span className="text-[13px] font-medium text-[#4A5750]">{text}<span className="snx-loader-ellipsis" aria-hidden="true" /></span>
    </div>
  );
}
