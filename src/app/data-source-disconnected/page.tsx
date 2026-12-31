import Link from "next/link";
import { SeriesightSymbol } from "@/components/brand/logo";

export default function DataSourceDisconnectedPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[var(--bg-void)] px-6 text-center">
      <SeriesightSymbol size={56} />
      <div>
        <p className="tnum text-5xl font-semibold text-[var(--accent-coral)]">Data source disconnected</p>
        <p className="mt-2 text-lg text-[var(--text-secondary)]">The selected provider connection is unavailable.</p>
        <p className="mt-1 max-w-lg text-sm text-[var(--text-muted)]">
          Check Data Sources for the connection status, circuit breaker and last import attempt. The labelled fixture workspace remains available and is never silently mixed with provider data.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/data-sources" className="rounded-lg border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 px-5 py-2.5 text-sm font-medium text-[var(--accent-cyan)]">Open Data Sources</Link>
        <Link href="/dashboard" className="rounded-lg border border-[var(--border-active)] px-5 py-2.5 text-sm font-medium text-[var(--text-secondary)]">Use fixture workspace</Link>
      </div>
    </div>
  );
}
