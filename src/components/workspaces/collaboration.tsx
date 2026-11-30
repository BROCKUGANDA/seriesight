"use client";
import { useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";

type Role = "Owner" | "Head Coach" | "Analyst" | "Viewer";
interface Member { id: string; name: string; role: Role; }

export function Collaboration() {
  const [members, setMembers] = useState<Member[]>([
    { id: "m1", name: "You", role: "Owner" },
  ]);
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("Analyst");

  const invite = () => {
    if (!name.trim()) return;
    setMembers((prev) => [...prev, { id: `m-${Date.now()}`, name: name.trim(), role }]);
    setName("");
  };

  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Team Workspace</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Members, roles and shared preparation. Private data stays workspace-scoped.</p>
        </header>
      </Reveal>
      <Panel className="space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Invite member</h2>
        <div className="flex gap-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name or email" className="flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
            {(["Owner", "Head Coach", "Analyst", "Viewer"] as Role[]).map((r) => <option key={r}>{r}</option>)}
          </select>
          <button onClick={invite} className="rounded-md bg-[var(--accent-indigo)] px-4 py-2 text-sm font-medium text-white">Invite</button>
        </div>
        {members.length === 0 ? (
          <EmptyState title="No members" message="Invite teammates to collaborate." />
        ) : (
          <ul className="space-y-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] px-3 py-2">
                <span className="text-sm text-[var(--text-primary)]">{m.name}</span>
                <span className="text-xs text-[var(--text-tertiary)]">{m.role}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
