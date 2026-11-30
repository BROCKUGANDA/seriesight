"use client";
import { useCallback, useMemo, useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useSelfScoutStore } from "@/store/self-scout";
import { championHistory, winRate, championName } from "@/domain/selfscout/analytics";
import { ALL_ROLES, type Role } from "@/domain/types";

const ROLE_LABEL: Record<Role, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MID: "Mid",
  BOT: "Bot",
  SUPPORT: "Support",
};

export function SelfScout() {
  const { roster, addPlayer, removePlayer, objectives, addObjective, toggleObjective, removeObjective } =
    useSelfScoutStore();

  const [playerId, setPlayerId] = useState("");
  const [handle, setHandle] = useState("");
  const [role, setRole] = useState<Role>(ALL_ROLES[0]);
  const [objTitle, setObjTitle] = useState("");
  const [objOwner, setObjOwner] = useState("Coach");
  const [objTarget, setObjTarget] = useState("");

  // Own-team match history (workspace-owned; no third-party redistribution).
  const games = useMemo(
    () => [
      {
        id: "g1",
        date: "2026-10-20",
        picks: [
          { playerId: "p1", championId: "aatrox", role: "TOP" as Role, result: "win" },
          { playerId: "p2", championId: "lee_sin", role: "JUNGLE" as Role, result: "loss" },
        ],
      },
      {
        id: "g2",
        date: "2026-10-22",
        picks: [
          { playerId: "p1", championId: "aatrox", role: "TOP" as Role, result: "loss" },
          { playerId: "p1", championId: "gwen", role: "TOP" as Role, result: "win" },
        ],
      },
    ],
    [],
  );

  const playerHistory = playerId ? championHistory(games, playerId) : [];
  const overall = useMemo(() => winRate(playerHistory), [playerHistory]);

  const addRosterPlayer = useCallback(() => {
    if (!playerId.trim() || !handle.trim()) return;
    addPlayer({ playerId: playerId.trim(), handle: handle.trim(), role });
    setPlayerId(""); setHandle("");
  }, [playerId, handle, role, addPlayer]);

  const addObj = useCallback(() => {
    if (!objTitle.trim()) return;
    addObjective({ title: objTitle.trim(), owner: objOwner, status: "open", target: objTarget.trim() || "—" });
    setObjTitle(""); setObjTarget("");
  }, [objTitle, objOwner, objTarget, addObjective]);

  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Self-Scout</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Own-team intelligence: roster, champion history, coaching objectives. Private to this workspace.
          </p>
        </header>
      </Reveal>

      <Panel className="space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Roster</h2>
        <div className="grid gap-3 md:grid-cols-4">
          <input value={playerId} onChange={(e) => setPlayerId(e.target.value)} placeholder="Player ID" aria-label="Player ID" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="Handle" aria-label="Handle" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Role" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
            {ALL_ROLES.map((r) => <option key={r}>{ROLE_LABEL[r]}</option>)}
          </select>
          <button onClick={addRosterPlayer} className="rounded-md bg-[var(--accent-cyan)] px-4 py-2 text-sm font-medium text-[var(--bg-void)]">Add</button>
        </div>
        {roster.length === 0 ? (
          <EmptyState title="No roster members" message="Add players to build own-team intelligence." />
        ) : (
          <ul className="space-y-2">
            {roster.map((p) => (
              <li key={p.playerId} className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">{p.handle}</p>
                  <p className="text-xs text-[var(--text-tertiary)]">{ROLE_LABEL[p.role]}</p>
                </div>
                <button onClick={() => removePlayer(p.playerId)} className="text-xs text-[var(--accent-coral)]" aria-label={`Remove ${p.handle}`}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Champion History</h2>
        <div className="flex gap-3 mb-3">
          <input value={playerId} onChange={(e) => setPlayerId(e.target.value)} placeholder="Player ID to inspect" aria-label="Player ID to inspect" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        </div>
        {playerId && playerHistory.length === 0 ? (
          <EmptyState title="No champion history" message={`No recorded games for ${playerId}.`} />
        ) : (
          <div className="rounded-md border border-[var(--border-subtle)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[var(--text-tertiary)] border-b border-[var(--border-subtle)]">
                  <th className="text-left px-3 py-2">Champion</th>
                  <th className="text-right px-3 py-2">Games</th>
                  <th className="text-right px-3 py-2">Win rate</th>
                  <th className="text-right px-3 py-2">Last played</th>
                </tr>
              </thead>
              <tbody>
                {playerHistory.map((h) => (
                  <tr key={h.championId} className="border-t border-[var(--border-subtle)]">
                    <td className="px-3 py-2 text-[var(--text-primary)]">{championName(h.championId)}</td>
                    <td className="px-3 py-2 text-right text-[var(--text-primary)]">{h.games}</td>
                    <td className="px-3 py-2 text-right">
                      <span className={`font-mono ${overall >= 0.5 ? "text-[var(--accent-green)]" : "text-[var(--accent-coral)]"}`}>
                        {(overall * 100).toFixed(0)}%
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-[var(--text-tertiary)]">{h.lastPlayed ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel className="space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Improvement Objectives</h2>
        <div className="grid gap-3 md:grid-cols-4">
          <input value={objTitle} onChange={(e) => setObjTitle(e.target.value)} placeholder="Objective title" aria-label="Objective title" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input value={objOwner} onChange={(e) => setObjOwner(e.target.value)} placeholder="Owner" aria-label="Owner" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input value={objTarget} onChange={(e) => setObjTarget(e.target.value)} placeholder="Target / measurement" aria-label="Target" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <button onClick={addObj} className="rounded-md bg-[var(--accent-cyan)] px-4 py-2 text-sm font-medium text-[var(--bg-void)]">Add</button>
        </div>
        {objectives.length === 0 ? (
          <EmptyState title="No objectives yet" message="Create an improvement objective to track coaching progress." />
        ) : (
          <ul className="space-y-2">
            {objectives.map((o) => (
              <li key={o.id} className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] px-3 py-2">
                <div>
                  <p className={`text-sm font-medium ${o.status === "done" ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"}`}>{o.title}</p>
                  <p className="text-xs text-[var(--text-tertiary)]">{o.owner} · {o.target}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => toggleObjective(o.id)} className="text-xs text-[var(--accent-cyan)]">{o.status === "open" ? "Mark done" : "Reopen"}</button>
                  <button onClick={() => removeObjective(o.id)} className="text-xs text-[var(--accent-coral)]" aria-label={`Delete ${o.title}`}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
