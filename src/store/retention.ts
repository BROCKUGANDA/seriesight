"use client";
import { create } from "zustand";

export interface WatchItem { id: string; teamId: string; label: string; addedAt: string; }
interface RetentionState {
  watchlist: WatchItem[];
  addWatch: (teamId: string, label: string) => void;
  removeWatch: (id: string) => void;
}
export const useRetentionStore = create<RetentionState>((set) => ({
  watchlist: [],
  addWatch: (teamId, label) =>
    set((s) => ({ watchlist: [...s.watchlist, { id: `w-${Date.now()}`, teamId, label, addedAt: new Date().toISOString() }] })),
  removeWatch: (id) => set((s) => ({ watchlist: s.watchlist.filter((w) => w.id !== id) })),
}));
