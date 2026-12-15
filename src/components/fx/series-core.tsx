"use client";
/**
 * Series Core — original five-ring aperture identity (PRD §23).
 * Pure SVG/CSS, no 3D dependency; reduced-motion friendly. Progressive
 * enhancement: a future WebGL scene can replace this fallback.
 */
export function SeriesCore({ size = 220 }: { size?: number }) {
  const rings = [0, 1, 2, 3, 4];
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" role="img" aria-label="Seriesight aperture mark" className="motion-safe:animate-[spin_24s_linear_infinite]">
      <defs>
        <linearGradient id="sc-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--accent-cyan)" />
          <stop offset="100%" stopColor="var(--accent-violet)" />
        </linearGradient>
      </defs>
      {rings.map((i) => (
        <ellipse key={i} cx="100" cy="100" rx={70 - i * 10} ry={20 + i * 6} fill="none" stroke="url(#sc-grad)" strokeWidth="1.5" opacity={0.35 + i * 0.12} transform={`rotate(${i * 36} 100 100)`} />
      ))}
      <circle cx="100" cy="100" r="8" fill="var(--accent-cyan)" opacity="0.9" />
    </svg>
  );
}
