"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { SignInScreen } from "@/components/auth/signin";
import { useAuthStore } from "@/store/auth";
import { ApertureLoader, SignalSweep } from "@/components/loading/loaders";

/**
 * Persistent workspace layout: resolves the session once, gates protected
 * views and keeps the application shell mounted while routes change.
 */
export function WorkspaceLayout({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hydrated);

  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-void)]">
        <ApertureLoader />
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  return <AppShell>{children}</AppShell>;
}
