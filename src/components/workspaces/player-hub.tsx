"use client";

/**
 * Player Hub — workspace roster development: rolling form, confidence,
 * availability protocol, development objectives and coaching notes persisted
 * through /api/players and /api/objectives.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { Panel, FixtureBadge, EmptyState, ErrorState, SkeletonBlock } from "@/components/common/primitives";
import { useWorkspaceStore, haptic } from "@/store/workspace";
import { useNotificationStore } from "@/store/notifications";
import { ROLE_GLYPHS } from "@/components/icons/seriesight-icons";
import { StaggerContainer, RevealItem, Reveal } from "@/components/fx/motion";

type Role = "TOP" | "JUNGLE" | "MID" | "BOT" | "SUPPORT";
type Availability = "available" | "questionable" | "unavailable";

interface Objective {
  id: string;
  title: string;
  owner: string;
  status: "open" | "done";
  target: string;
  dueDate: string | null;
}

interface Player {
  id: string;
  playerKey: string;
  handle: string;
  role: Role;
  form: number | null;
  confidence: number | null;
  availability: Availability;
  champions: string[];
  notes: string | null;
  objectives: Objective[];
}

const AVAILABILITY_STYLE: Record<Availability, { label: string; cls: string }> = {
  available: { label: "Available", cls: "text-[var(--accent-green)] border-[var(--accent-green)]/40 bg-[var(--accent-green)]/10" },
  questionable: { label: "Questionable", cls: "text-[var(--accent-amber)] border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10" },
  unavailable: { label: "Unavailable", cls: "text-[var(--accent-coral)] border-[var(--accent-coral)]/40 bg-[var(--accent-coral)]/10" },
};

const ROLE_LABEL: Record<Role, string> = {
  TOP: "Top lane",
  JUNGLE: "Jungle",
  MID: "Mid lane",
  BOT: "Bot lane",
  SUPPORT: "Support",
};

const ROLES: Role[] = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

function FormBar({ value, label }: { value: number; label: string }) {
  const tone = value >= 80 ? "var(--accent-green)" : value >= 60 ? "var(--accent-cyan)" : "var(--accent-amber)";
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[var(--text-muted)]">{label}</span>
        <span className="tnum font-semibold text-[var(--text-secondary)]">{value}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface-3)]" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={`${label}: ${value} out of 100`}>
        <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${value}%`, background: `linear-gradient(90deg, ${tone}66, ${tone})` }} />
      </div>
    </div>
  );
}

export function PlayerHub() {
  const pushNotification = useNotificationStore((s) => s.pushNotification);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const hapticsEnabled = useWorkspaceStore((s) => s.hapticsEnabled);

  const [players, setPlayers] = useState<Player[] | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [busy, setBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newPlayer, setNewPlayer] = useState({ playerKey: "", handle: "", role: "TOP" as Role, champions: "" });
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [goalDraft, setGoalDraft] = useState<Record<string, { text: string; due: string }>>({});
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    setError(null);
    setPlayers(null);
    apiFetch<{ players: Player[] }>("/api/players")
      .then((data) => setPlayers(data.players))
      .catch((e: ApiClientError) => setError(e));
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const rows = players ?? [];
  const avgForm = (() => {
    const values = rows.map((p) => p.form).filter((value): value is number => value !== null);
    if (values.length === 0) return null;
    return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  })();
  const available = rows.filter((p) => p.availability === "available").length;
  const questionable = rows.filter((p) => p.availability === "questionable").length;
  const openGoals = rows.flatMap((p) => p.objectives).filter((g) => g.status === "open").length;

  const replacePlayer = (updated: Player) => {
    setPlayers((prev) => (prev ?? []).map((row) => (row.id === updated.id ? updated : row)));
  };

  const addRosterPlayer = async () => {
    if (!newPlayer.playerKey.trim() || !newPlayer.handle.trim()) {
      pushToast("A player needs an ID and a handle.", "warn");
      haptic("invalid", hapticsEnabled);
      return;
    }
    setBusy(true);
    try {
      const created = await apiPost<{ player: Player }>("/api/players", {
        playerKey: newPlayer.playerKey.trim(),
        handle: newPlayer.handle.trim(),
        role: newPlayer.role,
        champions: newPlayer.champions.split(",").map((c) => c.trim()).filter(Boolean),
      });
      setPlayers((prev) => [...(prev ?? []), created.player]);
      setNewPlayer({ playerKey: "", handle: "", role: "TOP", champions: "" });
      setAddOpen(false);
      haptic("complete", hapticsEnabled);
      pushToast(`${created.player.handle} added to the roster.`, "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not add the player."), "error");
      haptic("invalid", hapticsEnabled);
    } finally {
      setBusy(false);
    }
  };

  const removePlayer = async (player: Player) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/players/${player.id}`, { method: "DELETE" });
      setPlayers((prev) => (prev ?? []).filter((row) => row.id !== player.id));
      setConfirmRemove(null);
      pushToast(`${player.handle} removed from the roster.`, "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not remove the player."), "error");
    }
  };

  const submitGoal = async (p: Player) => {
    const d = goalDraft[p.id];
    if (!d?.text.trim()) {
      pushToast("Write the development goal before adding it.", "warn");
      haptic("invalid", hapticsEnabled);
      return;
    }
    try {
      const created = await apiPost<{ objective: Objective }>(`/api/players/${p.id}/objectives`, {
        title: d.text.trim(),
        dueDate: d.due || undefined,
      });
      replacePlayer({ ...p, objectives: [...p.objectives, created.objective] });
      setGoalDraft({ ...goalDraft, [p.id]: { text: "", due: "" } });
      haptic("complete", hapticsEnabled);
      pushToast(`Goal added for ${p.handle}.`, "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not add the goal."), "error");
    }
  };

  const toggleGoal = async (p: Player, g: Objective) => {
    const next = g.status === "done" ? "open" : "done";
    try {
      const updated = await apiFetch<{ objective: Objective }>(`/api/objectives/${g.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      replacePlayer({ ...p, objectives: p.objectives.map((o) => (o.id === g.id ? updated.objective : o)) });
      haptic("pick", hapticsEnabled);
      if (next === "done") pushToast(`Goal completed for ${p.handle}.`, "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not update the goal."), "error");
    }
  };

  const removeGoal = async (p: Player, g: Objective) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/objectives/${g.id}`, { method: "DELETE" });
      replacePlayer({ ...p, objectives: p.objectives.filter((o) => o.id !== g.id) });
      pushToast("Goal removed.", "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not remove the goal."), "error");
    }
  };

  const changeAvailability = async (p: Player, availability: Availability) => {
    try {
      const updated = await apiFetch<{ player: Player }>(`/api/players/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({ availability }),
      });
      replacePlayer(updated.player);
      haptic("pick", hapticsEnabled);
      if (availability !== "available") {
        pushNotification({
          title: `${p.handle} flagged ${AVAILABILITY_STYLE[availability].label.toLowerCase()}`,
          body: "Roster availability changed by the coaching staff. Practice plan may need adjusting.",
          tone: "alert",
        });
      }
      pushToast(`${p.handle} marked ${AVAILABILITY_STYLE[availability].label.toLowerCase()}.`, availability === "available" ? "ok" : "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not update availability."), "error");
    }
  };

  const saveNotes = async (p: Player, notes: string) => {
    try {
      const updated = await apiFetch<{ player: Player }>(`/api/players/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({ notes }),
      });
      replacePlayer(updated.player);
      setNotesDraft({ ...notesDraft, [p.id]: updated.player.notes ?? "" });
      pushToast(`Notes saved for ${p.handle}.`, "ok");
      haptic("complete", hapticsEnabled);
    } catch (e) {
      pushToast(errorMessage(e, "Could not save the notes."), "error");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/60 px-6 py-6 scanlines">
        <div aria-hidden="true" className="grid-floor pointer-events-none absolute inset-0" />
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[var(--accent-cyan)]">Player Hub</p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Develop the roster, not just the draft.
            </h1>
            <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-[var(--text-secondary)]">
              Rolling form, confidence, availability protocol and development goals for every starter —
              stored per workspace through the roster API.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <FixtureBadge />
            <button
              type="button"
              onClick={() => setAddOpen((v) => !v)}
              className="signal-gradient sheen press-fx flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-[13px] font-bold text-[var(--bg-void)]"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
              Add player
            </button>
          </div>
        </div>
      </section>

      {/* Squad summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/70 px-4 py-3 metric-in">
          <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Squad form index</p>
          <p className="tnum mt-1 text-2xl font-semibold text-[var(--accent-cyan)]">{avgForm ?? "—"}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{avgForm === null ? "No form values recorded" : "Rolling average across recorded players"}</p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/70 px-4 py-3 metric-in">
          <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Fully available</p>
          <p className="tnum mt-1 text-2xl font-semibold text-[var(--accent-green)]">
            {available}/{rows.length}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">Cleared for the full scrim block</p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/70 px-4 py-3 metric-in">
          <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Open goals</p>
          <p className="tnum mt-1 text-2xl font-semibold text-[var(--text-primary)]">{openGoals}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">Active development targets</p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/70 px-4 py-3 metric-in">
          <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Questionable</p>
          <p className="tnum mt-1 text-2xl font-semibold text-[var(--accent-amber)]">{questionable}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">Players with a load cap flagged</p>
        </div>
      </div>

      {addOpen && (
        <Panel title="Add player" subtitle="Player IDs are unique within this workspace.">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">Player ID</span>
              <input value={newPlayer.playerKey} onChange={(e) => setNewPlayer({ ...newPlayer, playerKey: e.target.value })} className="cfg-select h-11" placeholder="e.g. p-driftt" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">Handle</span>
              <input value={newPlayer.handle} onChange={(e) => setNewPlayer({ ...newPlayer, handle: e.target.value })} className="cfg-select h-11" placeholder="e.g. Driftt" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">Role</span>
              <select value={newPlayer.role} onChange={(e) => setNewPlayer({ ...newPlayer, role: e.target.value as Role })} className="cfg-select-wrap cfg-select h-11">
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">Champion pool (comma separated)</span>
              <input value={newPlayer.champions} onChange={(e) => setNewPlayer({ ...newPlayer, champions: e.target.value })} className="cfg-select h-11" placeholder="Wukong, Camille, Ornn" />
            </label>
          </div>
          <div className="mt-5 flex gap-3">
            <button type="button" onClick={() => void addRosterPlayer()} disabled={busy} className="signal-gradient press-fx min-h-[44px] rounded-lg px-5 text-[13px] font-bold text-[var(--bg-void)] disabled:opacity-50">
              {busy ? "Saving…" : "Save player"}
            </button>
            <button type="button" onClick={() => setAddOpen(false)} className="press-fx min-h-[44px] rounded-lg border border-[var(--border-subtle)] px-4 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              Cancel
            </button>
          </div>
        </Panel>
      )}

      {error ? (
        <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={load} />
      ) : players === null ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonBlock key={i} className="h-64" />)}
        </div>
      ) : players.length === 0 ? (
        <EmptyState
          title="No players in this workspace"
          message="Add your roster to track form, availability, champion pools and development goals."
          action={
            <button type="button" onClick={() => setAddOpen(true)} className="min-h-[40px] rounded-lg border border-[var(--border-active)] bg-[var(--surface-2)] px-4 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-cyan)]">
              Add player
            </button>
          }
        />
      ) : (
        <StaggerContainer className="grid gap-4 lg:grid-cols-2" gap={0.08}>
          {players.map((p) => {
            const Glyph = ROLE_GLYPHS[p.role];
            const av = AVAILABILITY_STYLE[p.availability];
            const removing = confirmRemove === p.id;
            return (
              <RevealItem key={p.id}>
                <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/85 p-5 backdrop-blur-sm transition-colors hover:border-[var(--border-active)]">
                  <header className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--accent-cyan)]">
                        <Glyph size={20} />
                      </span>
                      <div>
                        <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">{p.handle}</h3>
                        <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">{ROLE_LABEL[p.role]} · {p.playerKey}</p>
                      </div>
                    </div>
                    <label className="sr-only" htmlFor={`av-${p.id}`}>
                      Availability for {p.handle}
                    </label>
                    <select
                      id={`av-${p.id}`}
                      value={p.availability}
                      onChange={(e) => void changeAvailability(p, e.target.value as Availability)}
                      className={`rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-wider ${av.cls} bg-transparent`}
                    >
                      {(Object.keys(AVAILABILITY_STYLE) as Availability[]).map((a) => (
                        <option key={a} value={a} className="bg-[var(--surface-2)] text-[var(--text-primary)]">
                          {AVAILABILITY_STYLE[a].label}
                        </option>
                      ))}
                    </select>
                  </header>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {p.form !== null ? <FormBar value={p.form} label="Rolling form" /> : <p className="text-[11px] text-[var(--text-muted)]">Rolling form not recorded.</p>}
                    {p.confidence !== null ? <FormBar value={p.confidence} label="Self-reported confidence" /> : <p className="text-[11px] text-[var(--text-muted)]">Confidence not recorded.</p>}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {p.champions.length === 0 ? (
                      <span className="text-[11px] text-[var(--text-muted)]">No champion pool recorded.</span>
                    ) : (
                      p.champions.map((c) => (
                        <span key={c} className="rounded bg-[var(--surface-2)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">{c}</span>
                      ))
                    )}
                  </div>

                  <div className="mt-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Development goals ({p.objectives.filter((g) => g.status === "open").length} open)
                    </p>
                    <ul className="mt-2 space-y-2">
                      {p.objectives.map((g) => {
                        const done = g.status === "done";
                        return (
                          <li key={g.id} className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/40 px-3 py-2">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={done}
                              aria-label={`Mark goal “${g.title}” as ${done ? "open" : "done"}`}
                              onClick={() => void toggleGoal(p, g)}
                              className={`press-fx mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                done ? "border-[var(--accent-green)] bg-[var(--accent-green)]/20 text-[var(--accent-green)]" : "border-[var(--border-active)] text-transparent"
                              }`}
                            >
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="M5 12.5 10 17.5 19 7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                            <div className="min-w-0 flex-1">
                              <p className={`text-[13px] leading-snug ${done ? "text-[var(--text-muted)] line-through" : "text-[var(--text-secondary)]"}`}>{g.title}</p>
                              <p className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                                {g.owner} · Due {g.dueDate ?? "not set"}{g.target ? ` · ${g.target}` : ""}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void removeGoal(p, g)}
                              className="press-fx text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-coral)]"
                              aria-label={`Remove goal “${g.title}”`}
                            >
                              Remove
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={goalDraft[p.id]?.text ?? ""}
                        onChange={(e) => setGoalDraft({ ...goalDraft, [p.id]: { text: e.target.value, due: goalDraft[p.id]?.due ?? "" } })}
                        placeholder={`New development goal for ${p.handle}…`}
                        className="cfg-select h-10 flex-1"
                        aria-label={`New goal for ${p.handle}`}
                      />
                      <input
                        type="date"
                        value={goalDraft[p.id]?.due ?? ""}
                        onChange={(e) => setGoalDraft({ ...goalDraft, [p.id]: { text: goalDraft[p.id]?.text ?? "", due: e.target.value } })}
                        className="cfg-select-wrap cfg-select h-10 w-[140px]"
                        aria-label="Goal due date"
                      />
                      <button type="button" onClick={() => void submitGoal(p)} className="press-fx min-h-[40px] rounded-lg border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan)]/10 px-3 text-[12px] font-semibold text-[var(--accent-cyan)] hover:bg-[var(--accent-cyan)]/20">
                        Add
                      </button>
                    </div>
                  </div>

                  <div className="mt-4">
                    <label htmlFor={`notes-${p.id}`} className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Coaching notes
                    </label>
                    <textarea
                      id={`notes-${p.id}`}
                      rows={2}
                      value={notesDraft[p.id] ?? p.notes ?? ""}
                      onChange={(e) => setNotesDraft({ ...notesDraft, [p.id]: e.target.value })}
                      className="cfg-select mt-1.5"
                    />
                    {notesDraft[p.id] !== undefined && notesDraft[p.id] !== (p.notes ?? "") && (
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => void saveNotes(p, notesDraft[p.id])}
                          className="press-fx min-h-[36px] rounded-lg border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan)]/10 px-3 text-[12px] font-semibold text-[var(--accent-cyan)]"
                        >
                          Save notes
                        </button>
                        <button type="button" onClick={() => setNotesDraft({ ...notesDraft, [p.id]: p.notes ?? "" })} className="press-fx min-h-[36px] rounded-lg border border-[var(--border-subtle)] px-3 text-[12px] text-[var(--text-secondary)]">
                          Discard
                        </button>
                      </div>
                    )}
                  </div>

                  <footer className="mt-4 flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                    {removing ? (
                      <>
                        <button type="button" onClick={() => void removePlayer(p)} className="press-fx min-h-[36px] rounded-lg border border-[var(--accent-coral)]/60 bg-[var(--accent-coral)]/10 px-3 text-[12px] font-semibold text-[var(--accent-coral)]">
                          Confirm remove
                        </button>
                        <button type="button" onClick={() => setConfirmRemove(null)} className="press-fx min-h-[36px] rounded-lg border border-[var(--border-subtle)] px-3 text-[12px] text-[var(--text-secondary)]">
                          Keep
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(p.id)}
                        className="press-fx min-h-[36px] rounded-lg border border-[var(--border-subtle)] px-3 text-[12px] text-[var(--text-muted)] hover:text-[var(--accent-coral)]"
                        aria-label={`Remove player ${p.handle}`}
                      >
                        Remove player
                      </button>
                    )}
                  </footer>
                </article>
              </RevealItem>
            );
          })}
        </StaggerContainer>
      )}

      <Reveal>
        <Panel title="Availability protocol" subtitle="How the staff uses these statuses">
          <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
            <li><strong className="text-[var(--text-primary)]">Available</strong> — cleared for scrims and official matches without restriction.</li>
            <li><strong className="text-[var(--text-primary)]">Questionable</strong> — cleared with a load cap; the Practice Planner shows the adjusted block.</li>
            <li><strong className="text-[var(--text-primary)]">Unavailable</strong> — no scrim or match participation; the draft engine still tracks their champion pool for Fearless planning.</li>
          </ul>
        </Panel>
      </Reveal>
    </div>
  );
}
