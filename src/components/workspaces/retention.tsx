"use client";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useRetentionStore } from "@/store/retention";

export function Retention() {
  const { watchlist, addWatch, removeWatch } = useRetentionStore();
  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Watchlists & Retention</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Return to previous opponents and recover preparation context.</p>
        </header>
      </Reveal>
      <Panel className="space-y-4">
        <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); const team = String(fd.get("team") ?? "").trim(); if (team) addWatch(team, team); e.currentTarget.reset(); }} className="flex gap-3">
          <input name="team" placeholder="Team to watch" className="flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" aria-label="Team to watch" />
          <button type="submit" className="rounded-md bg-[var(--accent-cyan)] px-4 py-2 text-sm font-medium text-[var(--bg-void)]">Add</button>
        </form>
        {watchlist.length === 0 ? <EmptyState title="Watchlist empty" message="Add an opponent to track preparation." /> : (
          <ul className="space-y-2">
            {watchlist.map((w) => (
              <li key={w.id} className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] px-3 py-2">
                <span className="text-sm text-[var(--text-primary)]">{w.label}</span>
                <button onClick={() => removeWatch(w.id)} className="text-xs text-[var(--accent-coral)]" aria-label={`Remove ${w.label}`}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
