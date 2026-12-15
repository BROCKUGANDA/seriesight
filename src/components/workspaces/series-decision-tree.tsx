"use client";
import { useMemo, useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { createTree, branch, removeBranch, compareNodes, type DecisionTree } from "@/domain/simulation/decision-tree";
import { createGameState } from "@/domain/draft/engine";
import { rulesetById } from "@/domain/draft/rulesets";

export function SeriesDecisionTree() {
  const tree = useMemo<DecisionTree>(() => {
    const ruleset = rulesetById("ff-hard-bo5")!;
    const root = createGameState({ ruleset, blueTeamId: "blue", redTeamId: "red", ourSide: "BLUE", priorPicksByTeam: {}, pool: Array.from({ length: 40 }, (_, i) => `c${i}`), gameNumber: 1 });
    return createTree(root);
  }, []);
  const [, force] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const addBranch = () => {
    const parentId = selected ?? tree.rootId;
    const parent = tree.nodes.get(parentId)!;
    const ruleset = rulesetById("ff-hard-bo5")!;
    const childState = createGameState({ ruleset, blueTeamId: "blue", redTeamId: "red", ourSide: "BLUE", priorPicksByTeam: {}, pool: Array.from({ length: 40 }, (_, i) => `c${i}`), gameNumber: parent.gameNumber + 1 });
    branch(tree, parentId, `Game ${parent.gameNumber + 1} alt`, childState, [], []);
    force((n) => n + 1);
  };
  const remove = (id: string) => { removeBranch(tree, id); force((n) => n + 1); };
  const nodes = [...tree.nodes.values()];
  const a = selected ? tree.nodes.get(selected) : undefined;
  const b = nodes.find((n) => n.id !== selected);

  return (
    <div className="space-y-6">
      <Reveal>
        <header className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Series Decision Tree</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">Immutable branching over legal series states. Expand, compare, prune.</p>
          </div>
          <button onClick={addBranch} className="rounded-md bg-[var(--accent-violet)] px-4 py-2 text-sm font-medium text-white">Add branch</button>
        </header>
      </Reveal>
      {nodes.length === 0 ? <EmptyState title="No scenarios" message="Create the root scenario to begin." /> : (
        <div className="grid gap-4 md:grid-cols-2">
          <Panel className="space-y-2">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Scenarios</h2>
            <ul className="space-y-2">
              {nodes.map((n) => (
                <li key={n.id} className={`flex items-center justify-between rounded-md border px-3 py-2 ${selected === n.id ? "border-[var(--accent-cyan)]" : "border-[var(--border-subtle)]"}`}>
                  <button onClick={() => setSelected(n.id)} className="text-left">
                    <p className="text-sm text-[var(--text-primary)]">{n.name}</p>
                    <p className="text-xs text-[var(--text-tertiary)]">Game {n.gameNumber} · {n.parentId ? "branch" : "root"}</p>
                  </button>
                  {n.parentId && <button onClick={() => remove(n.id)} className="text-xs text-[var(--accent-coral)]">Delete</button>}
                </li>
              ))}
            </ul>
          </Panel>
          <Panel className="space-y-2">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Comparison</h2>
            {a && b ? (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[var(--text-tertiary)]"><th className="py-1">Field</th><th>{a.name}</th><th>{b.name}</th></tr></thead>
                <tbody>
                  {compareNodes(a, b).map((r) => (
                    <tr key={r.field} className="border-t border-[var(--border-subtle)]"><td className="py-1 text-[var(--text-secondary)]">{r.field}</td><td>{r.a}</td><td>{r.b}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="text-sm text-[var(--text-muted)]">Select two scenarios to compare.</p>}
          </Panel>
        </div>
      )}
    </div>
  );
}
