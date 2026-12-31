"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { SignInScreen } from "@/components/auth/signin";
import { useAuthStore } from "@/store/auth";
import { ApertureLoader } from "@/components/loading/loaders";
import { ComponentErrorBoundary } from "@/components/common/error-boundary";

/**
 * Persistent workspace layout: resolves the session once, gates protected
 * views and keeps the application shell mounted while routes change.
 */
export function WorkspaceLayout({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hydrated);
  const pathname = usePathname();

  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-transparent">
        <ApertureLoader />
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  return (
    <AppShell>
      <ComponentErrorBoundary key={pathname}>{children}</ComponentErrorBoundary>
    </AppShell>
  );
}
