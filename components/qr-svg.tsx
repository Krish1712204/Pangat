import type { QrShape } from "@/lib/qr";

// Always black on white, in light and dark mode, with the white border
// inside the drawing, so a scanner can always read it.
export function QrSvg({ qr, label, className = "" }: { qr: QrShape; label: string; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={`block aspect-square ${className}`}
    >
      <rect width={qr.size} height={qr.size} fill="#ffffff" />
      <path d={qr.path} fill="#000000" />
    </svg>
  );
}
