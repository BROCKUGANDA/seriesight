"use client";

/** Global error boundary — last resort when the root layout itself fails. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" className="dark">
      <body style={{ background: "#040812", color: "#F4F8FF", fontFamily: '"JetBrains Mono", ui-monospace, monospace' }}>
        <div style={{ display: "flex", minHeight: "100vh", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 20, padding: 24 }}>
          <svg width="48" height="48" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            {["#45E6FF", "#FFD166", "#F4F8FF", "#2F6BFF", "#A77BFF"].map((color, i) => (
              <rect key={i} x={7 + i * 4.2} y={i === 2 ? 8 : 10 - Math.abs(i - 2) * 1.5} width="2.4" height={i === 2 ? 16 : 12 + Math.abs(i - 2) * 3} rx="1.2" fill={color} opacity="0.85" />
            ))}
            <circle cx="16" cy="16" r="14" stroke="#3E74B8" />
          </svg>
          <p style={{ fontSize: 22, fontWeight: 600 }}>Seriesight hit a critical error</p>
          <p style={{ fontSize: 14, color: "#B6C9E8", maxWidth: 420, textAlign: "center" }}>
            The application could not render. Reload to try again, or return to the landing page if the problem persists.
          </p>
          <div style={{ display: "flex", gap: 12 }}>
            <button onClick={reset} style={{ border: "1px solid #45E6FF", background: "rgba(69,230,255,0.10)", color: "#45E6FF", padding: "10px 20px", borderRadius: 8, cursor: "pointer" }}>
              Reload
            </button>
            <a href="/" style={{ border: "1px solid #3E74B8", color: "#B6C9E8", padding: "10px 20px", borderRadius: 8, textDecoration: "none" }}>
              Landing page
            </a>
          </div>
          {error.digest ? <code style={{ fontSize: 11, color: "#728EB8" }}>trace: {error.digest}</code> : null}
        </div>
      </body>
    </html>
  );
}
