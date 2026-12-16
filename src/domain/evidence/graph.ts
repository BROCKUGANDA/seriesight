/**
 * Knowledge & Evidence Graph (PRD §11). Connects
 * Team → Player → Champion → Draft → Game → Series → Tournament → Patch → Insight → Evidence.
 * Pure, in-memory, deterministic. Every evidence record retains provenance.
 */
export type NodeKind = "team" | "player" | "champion" | "draft" | "game" | "series" | "tournament" | "patch" | "insight" | "evidence";

export interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  meta?: Record<string, unknown>;
}

export interface GraphEdge {
  from: string;
  to: string;
  relation: string;
}

export interface EvidenceProvenance {
  origin: string;
  sourceId: string;
  dataset: string;
  ingestedAt: string;
  matchContext?: string;
  patch?: string;
  metricDefinition: string;
  sampleCount: number;
  calculationVersion: string;
  limitations?: string;
}

export interface EvidenceGraph {
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
}

export function createGraph(): EvidenceGraph {
  return { nodes: new Map(), edges: [] };
}

export function addNode(g: EvidenceGraph, node: GraphNode): GraphNode {
  g.nodes.set(node.id, node);
  return node;
}

export function addEdge(g: EvidenceGraph, from: string, to: string, relation: string): GraphEdge | null {
  if (!g.nodes.has(from) || !g.nodes.has(to)) return null;
  const edge = { from, to, relation };
  g.edges.push(edge);
  return edge;
}

export function neighbors(g: EvidenceGraph, id: string): GraphNode[] {
  const out: GraphNode[] = [];
  for (const e of g.edges) {
    if (e.from === id) { const n = g.nodes.get(e.to); if (n) out.push(n); }
    if (e.to === id) { const n = g.nodes.get(e.from); if (n) out.push(n); }
  }
  return out;
}

export function searchNodes(nodes: GraphNode[], query: string): GraphNode[] {
  const q = query.toLowerCase();
  return nodes.filter((n) => n.label.toLowerCase().includes(q));
}

export function search(g: EvidenceGraph, query: string): GraphNode[] {
  return searchNodes([...g.nodes.values()], query);
}

/** Build a path of node ids from `from` to `to` via BFS. */
export function shortestPath(g: EvidenceGraph, from: string, to: string): string[] | null {
  if (!g.nodes.has(from) || !g.nodes.has(to)) return null;
  const prev = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === to) break;
    for (const nb of neighbors(g, cur)) {
      if (!prev.has(nb.id)) { prev.set(nb.id, cur); queue.push(nb.id); }
    }
  }
  if (!prev.has(to)) return null;
  const path: string[] = [];
  let cur: string | null = to;
  while (cur) { path.unshift(cur); cur = prev.get(cur) ?? null; }
  return path;
}

export function makeProvenance(p: Omit<EvidenceProvenance, "ingestedAt" | "calculationVersion"> & { calculationVersion?: string }): EvidenceProvenance {
  return { ...p, ingestedAt: new Date().toISOString(), calculationVersion: p.calculationVersion ?? "v1" };
}
