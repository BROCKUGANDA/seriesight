/**
 * Series Decision Tree (PRD §8.4). Immutable, deterministic branching over
 * legal draft/series states. Branches are never mutated after creation;
 * expansion is bounded to prevent combinatorial explosion.
 */
import type { DraftGameState } from "@/domain/types";

export interface ScenarioNode {
  id: string;
  parentId: string | null;
  name: string;
  gameNumber: number;
  state: DraftGameState;
  restrictions: string[];
  remainingPool: string[];
  createdAt: string;
  children: string[];
}

export interface DecisionTree {
  rootId: string;
  nodes: Map<string, ScenarioNode>;
  maxBranchesPerNode: number;
  maxDepth: number;
}

let counter = 0;
function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

export function createTree(rootState: DraftGameState, opts?: { maxBranchesPerNode?: number; maxDepth?: number }): DecisionTree {
  const root: ScenarioNode = {
    id: newId("root"),
    parentId: null,
    name: "Game 1",
    gameNumber: 1,
    state: rootState,
    restrictions: [],
    remainingPool: [],
    createdAt: new Date().toISOString(),
    children: [],
  };
  const tree: DecisionTree = {
    rootId: root.id,
    nodes: new Map([[root.id, root]]),
    maxBranchesPerNode: opts?.maxBranchesPerNode ?? 4,
    maxDepth: opts?.maxDepth ?? 5,
  };
  return tree;
}

export function branch(
  tree: DecisionTree,
  parentId: string,
  name: string,
  state: DraftGameState,
  restrictions: string[] = [],
  remainingPool: string[] = [],
): ScenarioNode | null {
  const parent = tree.nodes.get(parentId);
  if (!parent) return null;
  if (parent.children.length >= tree.maxBranchesPerNode) return null;
  if (state.gameNumber > tree.maxDepth) return null;
  const node: ScenarioNode = {
    id: newId("branch"),
    parentId,
    name,
    gameNumber: state.gameNumber,
    state,
    restrictions: [...restrictions],
    remainingPool: [...remainingPool],
    createdAt: new Date().toISOString(),
    children: [],
  };
  tree.nodes.set(node.id, node);
  parent.children.push(node.id);
  return node;
}

export function removeBranch(tree: DecisionTree, nodeId: string): boolean {
  const node = tree.nodes.get(nodeId);
  if (!node || node.parentId === null) return false; // cannot remove root
  // remove from parent's children
  const parent = tree.nodes.get(node.parentId);
  if (parent) parent.children = parent.children.filter((c) => c !== nodeId);
  // remove subtree
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop()!;
    const n = tree.nodes.get(id);
    if (!n) continue;
    stack.push(...n.children);
    tree.nodes.delete(id);
  }
  return true;
}

export function getNode(tree: DecisionTree, id: string): ScenarioNode | undefined {
  return tree.nodes.get(id);
}

export function pathToRoot(tree: DecisionTree, id: string): ScenarioNode[] {
  const out: ScenarioNode[] = [];
  let cur: string | null = id;
  while (cur) {
    const n = tree.nodes.get(cur);
    if (!n) break;
    out.unshift(n);
    cur = n.parentId;
  }
  return out;
}

export function compareNodes(a: ScenarioNode, b: ScenarioNode): { field: string; a: string; b: string }[] {
  return [
    { field: "Game", a: String(a.gameNumber), b: String(b.gameNumber) },
    { field: "Restrictions", a: String(a.restrictions.length), b: String(b.restrictions.length) },
    { field: "Remaining pool", a: String(a.remainingPool.length), b: String(b.remainingPool.length) },
    { field: "Scenario", a: a.name, b: b.name },
  ];
}
