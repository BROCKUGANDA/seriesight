"use client";
import { useState } from "react";
import { Panel } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";

interface Branch { id: string; name: string; remaining: number; flexibility: number; }
const seed: Branch[] = [
  { id: "b1", name: "Primary", remaining: 18, flexibility: 0.7 },
  { id: "b2", name: "Alt A", remaining: 12, flexibility: 0.5 },
];

export function Counterfactual() {
  const [branches] = useState(seed);
  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Counterfactual Strategy Lab</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Compare alternative strategic paths. Unvalidated scenarios are never presented as viable.</p>
        </header>
      </Reveal>
      <div className="grid gap-4 md:grid-cols-2">
        {branches.map((b) => (
          <Panel key={b.id} className="space-y-2">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">{b.name}</h2>
            <p className="text-sm text-[var(--text-secondary)]">Remaining pool: {b.remaining}</p>
            <p className="text-sm text-[var(--text-secondary)]">Role flexibility: {(b.flexibility * 100).toFixed(0)}%</p>
          </Panel>
        ))}
      </div>
    </div>
  );
}
