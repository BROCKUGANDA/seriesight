/**
 * Decorative New Year burst — original Seriesight artwork.
 * Pure SVG/CSS, no logos or third-party marks. Rotation is disabled by the
 * global prefers-reduced-motion rule; the burst remains visible.
 */
export function NewYearBurst({ className = "" }: { className?: string }) {
  const rays = Array.from({ length: 16 }, (_, index) => {
    const angle = (index * 22.5 * Math.PI) / 180;
    const inner = 64;
    const outer = index % 2 === 0 ? 186 : 154;
    return {
      x1: 200 + inner * Math.cos(angle),
      y1: 200 + inner * Math.sin(angle),
      x2: 200 + outer * Math.cos(angle),
      y2: 200 + outer * Math.sin(angle),
      stroke: ["var(--accent-cyan)", "var(--accent-gold)", "var(--accent-magenta)"][index % 3],
    };
  });

  return (
    <div aria-hidden="true" className={`ny-burst pointer-events-none ${className}`}>
      <svg viewBox="0 0 400 400" fill="none" focusable="false" className="h-full w-full">
        {rays.map((ray, index) => (
          <line
            key={index}
            x1={ray.x1}
            y1={ray.y1}
            x2={ray.x2}
            y2={ray.y2}
            stroke={ray.stroke}
            strokeWidth={index % 2 === 0 ? 1.4 : 1}
            strokeLinecap="round"
            opacity="0.45"
          />
        ))}
        <circle cx="200" cy="200" r="150" stroke="var(--accent-cyan)" strokeWidth="1" strokeDasharray="3 9" opacity="0.35" />
        <circle cx="200" cy="200" r="118" stroke="var(--accent-gold)" strokeWidth="1" strokeDasharray="2 12" opacity="0.3" />
        {Array.from({ length: 8 }, (_, index) => {
          const angle = ((index * 45 + 11) * Math.PI) / 180;
          return (
            <circle
              key={`spark-${index}`}
              cx={200 + 168 * Math.cos(angle)}
              cy={200 + 168 * Math.sin(angle)}
              r={index % 2 === 0 ? 2.2 : 1.4}
              fill={index % 2 === 0 ? "var(--accent-gold)" : "var(--accent-cyan)"}
              opacity="0.7"
            />
          );
        })}
      </svg>
    </div>
  );
}
