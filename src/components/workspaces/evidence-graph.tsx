"use client";
import { useMemo, useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { createGraph, addNode, addEdge, search, type EvidenceGraph } from "@/domain/evidence/graph";

function buildDemo(): EvidenceGraph {
  const g = createGraph();
  addNode(g, { id: "t1", kind: "team", label: "Team A" });
  addNode(g, { id: "p1", kind: "player", label: "Player X" });
  addNode(g, { id: "c1", kind: "champion", label: "Champion Y" });
  addNode(g, { id: "i1", kind: "insight", label: "Comfort pick tendency" });
  addNode(g, { id: "e1", kind: "evidence", label: "7/10 games" });
  addEdge(g, "t1", "p1", "roster");
  addEdge(g, "p1", "c1", "played");
  addEdge(g, "c1", "i1", "supports");
  addEdge(g, "i1", "e1", "derived-from");
  return g;
}

export function EvidenceGraphView() {
  const graph = useMemo(() => buildDemo(), []);
  const [q, setQ] = useState("");
  const results = q ? search(graph, q) : [...graph.nodes.values()];
  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Evidence Graph</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Team → Player → Champion → Insight → Evidence. Search and inspect provenance.</p>
        </header>
      </Reveal>
      <Panel className="space-y-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search nodes…" className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        {results.length === 0 ? <EmptyState title="No matches" message="Try a different search term." /> : (
          <ul className="space-y-2">
            {results.map((n) => (
              <li key={n.id} className="rounded-md border border-[var(--border-subtle)] px-3 py-2">
                <span className="text-xs uppercase tracking-wide text-[var(--text-tertiary)]">{n.kind}</span>
                <p className="text-sm text-[var(--text-primary)]">{n.label}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
