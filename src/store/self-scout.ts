"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface RosterPlayer {
  playerId: string;
  handle: string;
  role: "TOP" | "JUNGLE" | "MID" | "BOT" | "SUPPORT";
}
export interface Objective {
  id: string;
  title: string;
  owner: string;
  status: "open" | "done";
  target: string;
  dueDate?: string;
  createdAt: string;
}
interface SelfScoutState {
  roster: RosterPlayer[];
  addPlayer: (p: RosterPlayer) => void;
  removePlayer: (playerId: string) => void;
  objectives: Objective[];
  addObjective: (o: Omit<Objective, "id" | "createdAt">) => void;
  toggleObjective: (id: string) => void;
  removeObjective: (id: string) => void;
}
export const useSelfScoutStore = create<SelfScoutState>()(
  persist(
    (set) => ({
      roster: [],
      addPlayer: (p) =>
        set((s) => ({ roster: [...s.roster.filter((r) => r.playerId !== p.playerId), p] })),
      removePlayer: (playerId) => set((s) => ({ roster: s.roster.filter((r) => r.playerId !== playerId) })),
      objectives: [],
      addObjective: (o) =>
        set((s) => ({ objectives: [...s.objectives, { ...o, id: `o-${Date.now()}`, createdAt: new Date().toISOString() }] })),
      toggleObjective: (id) =>
        set((s) => ({
          objectives: s.objectives.map((o) => (o.id === id ? { ...o, status: o.status === "open" ? "done" : "open" } : o)),
        })),
      removeObjective: (id) => set((s) => ({ objectives: s.objectives.filter((o) => o.id !== id) })),
    }),
    { name: "seriesight-self-scout" },
  ),
);
