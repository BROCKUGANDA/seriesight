"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface VodAnnotation {
  id: string;
  reviewId: string;
  timestampMs: number;
  category: "note" | "objective" | "draft" | "evidence";
  content: string;
  evidenceId?: string;
  createdAt: string;
}
interface VodState {
  annotations: VodAnnotation[];
  addAnnotation: (a: Omit<VodAnnotation, "id" | "createdAt">) => void;
  removeAnnotation: (id: string) => void;
}
export const useVodStore = create<VodState>()(
  persist(
    (set) => ({
      annotations: [],
      addAnnotation: (a) =>
        set((s) => ({ annotations: [...s.annotations, { ...a, id: `a-${Date.now()}`, createdAt: new Date().toISOString() }] })),
      removeAnnotation: (id) => set((s) => ({ annotations: s.annotations.filter((x) => x.id !== id) })),
    }),
    { name: "seriesight-vod" },
  ),
);
