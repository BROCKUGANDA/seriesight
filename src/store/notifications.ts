"use client";

import { create } from "zustand";

export interface CoachNotification {
  id: string;
  title: string;
  body: string;
  at: string;
  tone: "info" | "alert" | "success";
  read: boolean;
}

interface NotificationStore {
  notifications: CoachNotification[];
  pushNotification: (input: Omit<CoachNotification, "id" | "at" | "read">) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
}

const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 9)}`;

/** In-session notification feed for the shell notification centre. Starts empty — never pre-seeded. */
export const useNotificationStore = create<NotificationStore>((set, get) => ({
  notifications: [],
  pushNotification: (input) =>
    set({
      notifications: [
        { ...input, id: uid("n"), at: new Date().toISOString(), read: false },
        ...get().notifications,
      ].slice(0, 30),
    }),
  markRead: (id) =>
    set({ notifications: get().notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }),
  markAllRead: () => set({ notifications: get().notifications.map((n) => ({ ...n, read: true })) }),
}));
