"use client";
import { useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";

const TYPES = ["Opponent scouting", "Player profile", "Draft preparation", "Series strategy", "Macro analysis", "Self-scout", "Post-match review"];

export function ReportStudio() {
  const [type, setType] = useState(TYPES[0]);
  const [title, setTitle] = useState("");
  const [reports, setReports] = useState<{ id: string; type: string; title: string }[]>([]);

  const create = () => {
    if (!title.trim()) return;
    setReports((prev) => [...prev, { id: `r-${Date.now()}`, type, title: title.trim() }]);
    setTitle("");
  };

  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Report Studio</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Professional coaching reports with evidence attachments and version history.</p>
        </header>
      </Reveal>
      <Panel className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
            {TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Report title" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        </div>
        <button onClick={create} className="rounded-md bg-[var(--accent-green)] px-4 py-2 text-sm font-medium text-[var(--bg-void)]">Create report</button>
        {reports.length === 0 ? (
          <EmptyState title="No reports yet" message="Create a report to begin." />
        ) : (
          <ul className="space-y-2">
            {reports.map((r) => (
              <li key={r.id} className="rounded-md border border-[var(--border-subtle)] px-3 py-2">
                <p className="text-sm font-medium text-[var(--text-primary)]">{r.title}</p>
                <p className="text-xs text-[var(--text-tertiary)]">{r.type} · draft</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
