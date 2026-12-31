import Link from "next/link";
import { SeriesightSymbol } from "@/components/brand/logo";

export default function ServiceUnavailablePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[var(--bg-void)] px-6 text-center">
      <SeriesightSymbol size={56} />
      <div>
        <p className="tnum text-5xl font-semibold text-[var(--accent-amber)]">503</p>
        <p className="mt-2 text-lg text-[var(--text-secondary)]">Seriesight is temporarily unavailable.</p>
        <p className="mt-1 max-w-md text-sm text-[var(--text-muted)]">
          The service could not complete your request. Your session remains valid — retry shortly, or inspect the data source status once the API is reachable.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/dashboard" className="rounded-lg border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 px-5 py-2.5 text-sm font-medium text-[var(--accent-cyan)]">Retry Command Center</Link>
        <Link href="/data-sources" className="rounded-lg border border-[var(--border-active)] px-5 py-2.5 text-sm font-medium text-[var(--text-secondary)]">Data Sources</Link>
      </div>
    </div>
  );
}
