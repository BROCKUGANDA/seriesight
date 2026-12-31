"use client";

import Link from "next/link";
import { SeriesightSymbol } from "@/components/brand/logo";

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[var(--bg-void)] px-6 text-center">
      <SeriesightSymbol size={56} />
      <div>
        <p className="tnum text-5xl font-semibold text-[var(--accent-amber)]">Offline</p>
        <p className="mt-2 text-lg text-[var(--text-secondary)]">Seriesight cannot reach the network.</p>
        <p className="mt-1 max-w-md text-sm text-[var(--text-muted)]">
          Reconnect to the internet, then retry. Your active draft board is stored server-side and reloads with its version stamp.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => window.location.reload()} className="rounded-lg border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 px-5 py-2.5 text-sm font-medium text-[var(--accent-cyan)]">Retry connection</button>
        <Link href="/" className="rounded-lg border border-[var(--border-active)] px-5 py-2.5 text-sm font-medium text-[var(--text-secondary)]">Landing page</Link>
      </div>
    </div>
  );
}
