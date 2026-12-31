"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/store/auth";

/** Resolves the server session once on app boot so every route sees the same identity. */
export function AuthBootstrap() {
  useEffect(() => {
    void useAuthStore.getState().refresh();
  }, []);
  return null;
}
