/** Dashboard metric cards (PRD F6). */
export function DashboardCardSkeleton() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="game-card rounded-xl p-3.5">
          <div className="h-2.5 w-24 rounded bg-[var(--surface-3)]" />
          <div className="mt-3 h-8 w-16 rounded bg-[var(--surface-3)]" />
          <div className="mt-2 h-2 w-32 rounded bg-[var(--surface-2)]" />
        </div>
      ))}
    </>
  );
}

/** Champion card tiles. */
export function ChampionGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8" aria-hidden="true">
      {Array.from({ length: 16 }).map((_, i) => (
        <div key={i} className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 px-2 py-2">
          <div className="h-6 w-8 rounded bg-[var(--surface-3)]" />
          <div className="h-2 w-14 rounded bg-[var(--surface-3)]" />
          <div className="h-1.5 w-8 rounded bg-[var(--surface-2)]" />
        </div>
      ))}
    </div>
  );
}

/** Opponent identity + profile summary skeleton. */
export function OpponentProfileSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading opponent profile">
      <div className="flex items-center gap-3">
        <div className="h-11 w-11 rounded-full bg-[var(--surface-3)]" />
        <div className="flex flex-col gap-1.5">
          <div className="h-3 w-36 rounded bg-[var(--surface-3)]" />
          <div className="h-2 w-24 rounded bg-[var(--surface-2)]" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/60 p-3">
            <div className="h-2 w-16 rounded bg-[var(--surface-2)]" />
            <div className="mt-2.5 h-6 w-10 rounded bg-[var(--surface-3)]" />
            <div className="mt-1.5 h-1.5 w-20 rounded bg-[var(--surface-2)]" />
          </div>
        ))}
      </div>
      <ChampionGridSkeleton />
    </div>
  );
}

/** Draft board slots skeleton. */
export function DraftBoardSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2" role="status" aria-label="Loading draft board">
      {Array.from({ length: 2 }).map((_, side) => (
        <div key={side} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/60 p-3.5">
          <div className="mb-3 flex justify-between">
            <div className="h-3 w-20 rounded bg-[var(--surface-3)]" />
            <div className="h-3 w-24 rounded bg-[var(--surface-2)]" />
          </div>
          <div className="mb-2 flex gap-1.5">
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-9 flex-1 rounded bg-[var(--surface-2)]" />)}
          </div>
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="mb-1.5 h-8 rounded bg-[var(--surface-2)]/70" />)}
        </div>
      ))}
    </div>
  );
}

/** Macro timeline game rows. */
export function MacroTimelineSkeleton() {
  return (
    <div className="flex flex-col gap-5" role="status" aria-label="Loading macro timeline">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i}>
          <div className="mb-2 h-3 w-48 rounded bg-[var(--surface-3)]" />
          <div className="relative h-14 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 sm:h-12">
            <div className="absolute inset-x-3 top-1/2 h-px bg-[var(--border-active)]" />
            {Array.from({ length: 7 }).map((_, dot) => (
              <div key={dot} className="absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-[var(--surface-3)]" style={{ left: `${8 + dot * 12}%` }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Evidence ledger rows. */
export function EvidenceRowsSkeleton() {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="Loading evidence records">
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="grid grid-cols-[110px_1fr_90px_90px_70px] items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)]/60 px-3 py-2.5">
          <div className="h-3 w-20 rounded bg-[var(--surface-3)]" />
          <div className="h-3 w-full max-w-[240px] rounded bg-[var(--surface-2)]" />
          <div className="h-3 w-14 rounded bg-[var(--surface-3)]" />
          <div className="h-3 w-14 rounded bg-[var(--surface-2)]" />
          <div className="h-6 w-14 rounded bg-[var(--surface-3)]" />
        </div>
      ))}
    </div>
  );
}
