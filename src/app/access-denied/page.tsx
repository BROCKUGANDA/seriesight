import Link from "next/link";
import { SeriesightSymbol } from "@/components/brand/logo";

export default function AccessDeniedPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[var(--bg-void)] px-6 text-center">
      <SeriesightSymbol size={56} />
      <div>
        <p className="tnum text-5xl font-semibold text-[var(--accent-coral)]">403</p>
        <p className="mt-2 text-lg text-[var(--text-secondary)]">Access denied.</p>
        <p className="mt-1 max-w-md text-sm text-[var(--text-muted)]">
          This area requires an administrator role. Normal user and fixture demo sessions cannot open admin routes or admin APIs.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/dashboard" className="rounded-lg border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 px-5 py-2.5 text-sm font-medium text-[var(--accent-cyan)]">Back to Command Center</Link>
        <Link href="/signin" className="rounded-lg border border-[var(--border-active)] px-5 py-2.5 text-sm font-medium text-[var(--text-secondary)]">Sign in with another account</Link>
      </div>
    </div>
  );
}
