"use client";

import { useEffect, useState } from "react";

/** Cross-app network-offline notice (PRD K5). */
export function NetworkStatus() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-3 border-b border-[var(--accent-amber)]/50 bg-[var(--bg-primary)] px-4 py-2 text-xs text-[var(--accent-amber)]">
      <span>Network offline — actions cannot reach the Seriesight server.</span>
      <a href="/offline" className="underline underline-offset-2">Open offline help</a>
      <button type="button" onClick={() => window.location.reload()} className="rounded border border-[var(--accent-amber)]/50 px-2 py-0.5">Retry</button>
    </div>
  );
}

/** Visible explanation for `?access=admin_required` redirects (PRD K5). */
export function AccessDeniedNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = params.get("access") === "admin_required";
    if (next) queueMicrotask(() => setVisible(true));
  }, []);

  if (!visible) return null;
  return (
    <div role="alert" className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-coral)]/50 bg-[var(--accent-coral)]/10 px-4 py-3 text-xs text-[var(--accent-coral)]">
      <span>Access denied — administrator access is required to open the admin console. Your account has normal user access.</span>
      <div className="flex items-center gap-2">
        <a href="/access-denied" className="underline underline-offset-2">Details</a>
        <button
          type="button"
          onClick={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete("access");
            window.history.replaceState({}, "", url.toString());
            setVisible(false);
          }}
          className="rounded border border-[var(--accent-coral)]/50 px-2 py-1 font-medium"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
