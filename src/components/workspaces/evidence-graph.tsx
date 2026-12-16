"use client";

/**
 * Evidence Graph view — renders the live workspace graph from
 * /api/evidence/graph (Team → Player → Champion → Series → Game → Insight →
 * Evidence). No synthetic demo nodes.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Panel, EmptyState, ErrorState, SkeletonBlock, EvidenceChip } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { searchNodes, type GraphEdge, type GraphNode } from "@/domain/evidence/graph";
import { useWorkspaceStore } from "@/store/workspace";

interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: { teams: number; players: number; champions: number; games: number; insights: number; evidence: number };
}

interface TeamRow {
  id: string;
  name: string;
  shortName: string;
  isOurTeam: boolean;
}

const KIND_STYLE: Record<string, string> = {
  team: "text-[var(--accent-cyan)] border-[var(--accent-cyan)]/40",
  player: "text-[var(--accent-violet)] border-[var(--accent-violet)]/40",
  champion: "text-[var(--accent-amber)] border-[var(--accent-amber)]/40",
  tournament: "text-[var(--accent-indigo)] border-[var(--accent-indigo)]/40",
  series: "text-[var(--accent-green)] border-[var(--accent-green)]/40",
  game: "text-[var(--text-secondary)] border-[var(--border-subtle)]",
  insight: "text-[var(--accent-violet)] border-[var(--accent-violet)]/40",
  evidence: "text-[var(--accent-cyan)] border-[var(--accent-cyan)]/40",
  patch: "text-[var(--text-muted)] border-[var(--border-subtle)]",
  draft: "text-[var(--text-muted)] border-[var(--border-subtle)]",
};

export function EvidenceGraphView() {
  const selectedOpponent = useWorkspaceStore((s) => s.selectedOpponent);
  const openEvidence = useWorkspaceStore((s) => s.openEvidence);

  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [teamId, setTeamId] = useState(selectedOpponent || "NVX");
  const [payload, setPayload] = useState<GraphPayload | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [query, setQuery] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<TeamRow[]>("/api/teams")
      .then((rows) => {
        setTeams(rows);
        setTeamId((current) =>
          rows.some((team) => team.id === current) ? current : (rows.find((team) => !team.isOurTeam)?.id ?? rows[0]?.id ?? ""),
        );
      })
      .catch(() => setTeams([]));
  }, []);

  const load = useCallback(() => {
    if (!teamId) return;
    setError(null);
    setPayload(null);
    apiFetch<GraphPayload>(`/api/evidence/graph?teamId=${encodeURIComponent(teamId)}`)
      .then((data) => {
        setPayload(data);
        setSelectedNodeId(data.nodes.find((node) => node.kind === "team")?.id ?? data.nodes[0]?.id ?? null);
      })
      .catch((e: ApiClientError) => setError(e));
  }, [teamId]);

  useEffect(() => {
    if (!teamId) return;
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [teamId, load]);

  const filteredNodes = useMemo(() => {
    if (!payload) return [];
    const q = query.trim();
    const matches = q ? searchNodes(payload.nodes, q) : payload.nodes;
    return matches.slice(0, 120);
  }, [payload, query]);

  const selectedNode = payload?.nodes.find((node) => node.id === selectedNodeId) ?? null;
  const selectedEdges = useMemo(() => {
    if (!payload || !selectedNodeId) return [];
    return payload.edges.filter((edge) => edge.from === selectedNodeId || edge.to === selectedNodeId).slice(0, 20);
  }, [payload, selectedNodeId]);

  const nodeLabel = (id: string) => payload?.nodes.find((node) => node.id === id)?.label ?? id;

  if (error) {
    return <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={load} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Reveal>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Evidence Graph</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Team → Player → Champion → Series → Game → Insight → Evidence. Built from the active workspace dataset; search and inspect provenance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="graph-team" className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Team</label>
            <select
              id="graph-team"
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              aria-label="Graph team"
              className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              {teams.map((team) => (
                <option key={team.id} value={team.id}>{team.name}</option>
              ))}
            </select>
          </div>
        </div>
      </Reveal>

      {payload === null ? (
        <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
          <SkeletonBlock className="h-72" />
          <SkeletonBlock className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            {(
              [
                ["Teams", payload.stats.teams],
                ["Players", payload.stats.players],
                ["Champions", payload.stats.champions],
                ["Games", payload.stats.games],
                ["Insights", payload.stats.insights],
                ["Evidence", payload.stats.evidence],
              ] as [string, number][]
            ).map(([label, value]) => (
              <div key={label} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
                <p className="tnum mt-0.5 text-lg font-semibold text-[var(--text-primary)]">{value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <Panel title="Nodes" subtitle={`${filteredNodes.length} shown${query.trim() ? ` matching “${query.trim()}”` : ""}`}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search nodes by label…"
                aria-label="Search graph nodes"
                className="mb-3 min-h-[40px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              {filteredNodes.length === 0 ? (
                <EmptyState title="No matching nodes" message="Try a different search term or switch team." />
              ) : (
                <ul className="flex max-h-[440px] flex-col gap-1.5 overflow-y-auto pr-1">
                  {filteredNodes.map((node) => {
                    const selected = node.id === selectedNodeId;
                    return (
                      <li key={node.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          aria-pressed={selected}
                          className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition-colors ${
                            selected
                              ? "border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10"
                              : "border-[var(--border-subtle)] hover:bg-[var(--surface-2)]/60"
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-[var(--text-primary)]">{node.label}</span>
                            <span className="block font-mono text-[10px] text-[var(--text-muted)]">{node.id}</span>
                          </span>
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${KIND_STYLE[node.kind] ?? "text-[var(--text-secondary)] border-[var(--border-subtle)]"}`}>
                            {node.kind}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {payload.nodes.length > 120 && !query.trim() && (
                <p className="mt-2 text-[10px] text-[var(--text-muted)]">Showing the first 120 nodes — use search to narrow the graph.</p>
              )}
            </Panel>

            <Panel title="Selected node" subtitle="Metadata and relationships">
              {!selectedNode ? (
                <EmptyState title="No node selected" message="Select a node to inspect its metadata and connections." />
              ) : (
                <div className="space-y-3">
                  <div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${KIND_STYLE[selectedNode.kind] ?? "text-[var(--text-secondary)] border-[var(--border-subtle)]"}`}>
                      {selectedNode.kind}
                    </span>
                    <p className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">{selectedNode.label}</p>
                    <p className="font-mono text-[10px] text-[var(--text-muted)]">{selectedNode.id}</p>
                  </div>
                  {selectedNode.kind === "evidence" && (
                    <EvidenceChip evidenceId={selectedNode.id.replace(/^evidence:/, "")} />
                  )}
                  {selectedNode.kind === "insight" && typeof selectedNode.meta?.evidenceId === "string" && (
                    <EvidenceChip evidenceId={selectedNode.meta.evidenceId} />
                  )}
                  {selectedNode.meta && Object.keys(selectedNode.meta).length > 0 && (
                    <dl className="grid gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/40 p-3">
                      {Object.entries(selectedNode.meta).map(([key, value]) => (
                        <div key={key} className="flex items-start justify-between gap-2 text-[11px]">
                          <dt className="text-[var(--text-muted)]">{key}</dt>
                          <dd className="break-all text-right font-mono text-[var(--text-secondary)]">
                            {Array.isArray(value) ? value.join(", ") || "—" : value === null || value === undefined ? "—" : String(value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Relationships ({selectedEdges.length})</p>
                    {selectedEdges.length === 0 ? (
                      <p className="mt-1 text-xs text-[var(--text-muted)]">No recorded edges for this node.</p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {selectedEdges.map((edge, index) => {
                          const outgoing = edge.from === selectedNode.id;
                          const otherId = outgoing ? edge.to : edge.from;
                          return (
                            <li key={`${edge.from}|${edge.to}|${edge.relation}|${index}`} className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px]">
                              <span className="font-mono text-[var(--accent-cyan)]">{outgoing ? "→" : "←"} {edge.relation}</span>
                              <button type="button" onClick={() => setSelectedNodeId(otherId)} className="mt-0.5 block text-left text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                                {nodeLabel(otherId)}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  {selectedNode.kind === "evidence" && (
                    <button
                      type="button"
                      onClick={() => openEvidence(selectedNode.id.replace(/^evidence:/, ""))}
                      className="min-h-[38px] w-full rounded-lg border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan)]/10 px-3 text-[12px] font-semibold text-[var(--accent-cyan)]"
                    >
                      Open in Evidence Ledger
                    </button>
                  )}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
