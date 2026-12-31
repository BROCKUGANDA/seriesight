"use client";

import { useMemo, useState } from "react";
import type { Champion, DraftRulesetAction } from "@/domain/types";

const PHASE_OPTIONS: { value: DraftRulesetAction["phase"]; label: string }[] = [
  { value: "BAN_PHASE_1", label: "Ban phase 1" },
  { value: "PICK_PHASE_1", label: "Pick phase 1" },
  { value: "BAN_PHASE_2", label: "Ban phase 2" },
  { value: "PICK_PHASE_2", label: "Pick phase 2" },
];

function normalize(sequence: DraftRulesetAction[]): DraftRulesetAction[] {
  return sequence.map((slot, index) => ({ ...slot, order: index + 1 }));
}

export function DraftSequenceEditor({
  value,
  onChange,
  disabled = false,
}: {
  value: DraftRulesetAction[];
  onChange: (next: DraftRulesetAction[]) => void;
  disabled?: boolean;
}) {
  const update = (index: number, patch: Partial<DraftRulesetAction>) => {
    onChange(normalize(value.map((slot, i) => (i === index ? { ...slot, ...patch } : slot))));
  };

  return (
    <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 p-3" role="group" aria-label="Custom draft sequence">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Custom sequence · {value.length} actions</p>
        <button
          type="button"
          disabled={disabled || value.length >= 40}
          onClick={() => onChange(normalize([...value, { order: value.length + 1, type: "ban", side: "BLUE", phase: "BAN_PHASE_1" }]))}
          className="min-h-[36px] rounded border border-[var(--border-active)] px-3 text-xs text-[var(--text-secondary)] disabled:opacity-40"
        >
          Add action
        </button>
      </div>
      <div className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
        {value.map((slot, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--surface-1)]/70 p-2 text-xs">
            <span className="w-6 font-mono text-[var(--text-muted)]">{index + 1}</span>
            <select
              aria-label={`Action ${index + 1} type`}
              value={slot.type}
              disabled={disabled}
              onChange={(event) => update(index, { type: event.target.value as DraftRulesetAction["type"] })}
              className="min-h-[36px] rounded border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2 text-[var(--text-primary)]"
            >
              <option value="ban">Ban</option>
              <option value="pick">Pick</option>
            </select>
            <select
              aria-label={`Action ${index + 1} side`}
              value={slot.side}
              disabled={disabled}
              onChange={(event) => update(index, { side: event.target.value as DraftRulesetAction["side"] })}
              className="min-h-[36px] rounded border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2 text-[var(--text-primary)]"
            >
              <option value="BLUE">Blue</option>
              <option value="RED">Red</option>
            </select>
            <select
              aria-label={`Action ${index + 1} phase`}
              value={slot.phase}
              disabled={disabled}
              onChange={(event) => update(index, { phase: event.target.value as DraftRulesetAction["phase"] })}
              className="min-h-[36px] rounded border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2 text-[var(--text-primary)]"
            >
              {PHASE_OPTIONS.map((phase) => (
                <option key={phase.value} value={phase.value}>{phase.label}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={disabled || value.length <= 1}
              onClick={() => onChange(normalize(value.filter((_, i) => i !== index)))}
              className="ml-auto min-h-[36px] rounded border border-[var(--border-subtle)] px-2 text-[var(--accent-coral)] disabled:opacity-30"
              aria-label={`Remove action ${index + 1}`}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChampionPoolPicker({
  champions,
  value,
  onChange,
}: {
  champions: Champion[];
  value: string[] | null;
  onChange: (next: string[] | null) => void;
}) {
  const [query, setQuery] = useState("");
  const selected = useMemo(() => new Set(value ?? champions.map((champion) => champion.id)), [value, champions]);
  const visible = champions.filter((champion) => {
    const q = query.trim().toLowerCase();
    return !q || champion.displayName.toLowerCase().includes(q) || champion.id.includes(q);
  });
  const count = value === null ? champions.length : value.length;

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(champions.filter((champion) => next.has(champion.id)).map((champion) => champion.id));
  };

  return (
    <details className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 p-3">
      <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        Champion pool · {count} / {champions.length} available
      </summary>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search champions…"
          aria-label="Search champion pool"
          className="min-h-[36px] flex-1 rounded border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 text-xs text-[var(--text-primary)]"
        />
        <button
          type="button"
          onClick={() => onChange(null)}
          className="min-h-[36px] rounded border border-[var(--border-active)] px-3 text-xs text-[var(--text-secondary)]"
        >
          Use full pool
        </button>
      </div>
      {count < 20 && (
        <p className="mt-2 text-xs text-[var(--accent-amber)]" role="status">
          Select at least 20 champions to start a draft.
        </p>
      )}
      <div className="mt-3 grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
        {visible.map((champion) => (
          <label key={champion.id} className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--surface-1)]/70 px-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={selected.has(champion.id)}
              onChange={() => toggle(champion.id)}
              aria-label={`Include ${champion.displayName} in pool`}
            />
            <span className="truncate">{champion.displayName}</span>
          </label>
        ))}
      </div>
    </details>
  );
}
