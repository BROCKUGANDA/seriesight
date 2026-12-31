"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { SeriesightWordmark } from "@/components/brand/logo";
import { useAuthStore } from "@/store/auth";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  systemRole: "admin" | "user";
  emailVerified: boolean;
  createdAt: string;
  workspaceId: string;
}

interface AdminOverview {
  generatedAt: string;
  totals: {
    users: number;
    admins: number;
    activeSessions: number;
    organizations: number;
    workspaces: number;
    draftSessions: number;
    activeDraftSessions: number;
    completedDraftSessions: number;
    leads: number;
    newLeads: number;
    leadsLast7Days: number;
    ingestionJobs: number;
    failedIngestionJobs: number;
    integrationEvents: { pending: number; dead: number; delivered: number };
  };
  users: AdminUser[];
}

const STAT_CARDS: { key: string; label: string; hint: string; tone: string }[] = [
  { key: "users", label: "Coach accounts", hint: "Registered workspaces", tone: "var(--accent-cyan)" },
  { key: "admins", label: "Administrators", hint: "System-wide access", tone: "var(--accent-violet)" },
  { key: "activeSessions", label: "Active sessions", hint: "Unexpired sign-ins", tone: "var(--accent-green)" },
  { key: "organizations", label: "Organizations", hint: "Tenant boundaries", tone: "var(--accent-amber)" },
  { key: "workspaces", label: "Workspaces", hint: "Team workspaces", tone: "var(--accent-cyan)" },
  { key: "draftSessions", label: "Draft sessions", hint: "Active + completed", tone: "var(--accent-violet)" },
  { key: "leads", label: "Leads", hint: "Commercial enquiries", tone: "var(--accent-coral)" },
  { key: "failedIngestionJobs", label: "Failed imports", hint: "Ingestion jobs", tone: "var(--accent-coral)" },
];

export function AdminConsole() {
  const currentUser = useAuthStore((s) => s.user);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<AdminOverview>("/api/admin/overview");
      setOverview(data);
    } catch (e) {
      setError(e instanceof ApiClientError ? `${e.message} (${e.code})` : "Unable to load the admin overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const metrics = useMemo(() => {
    if (!overview) return null;
    return {
      ...overview.totals,
      integrationSummary: `${overview.totals.integrationEvents.pending} pending · ${overview.totals.integrationEvents.dead} dead · ${overview.totals.integrationEvents.delivered} delivered`,
    };
  }, [overview]);

  const updateRole = async (user: AdminUser, systemRole: "admin" | "user") => {
    setSavingId(user.id);
    setNotice(null);
    setError(null);
    try {
      await apiFetch<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(user.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ systemRole }),
      });
      setNotice(`${user.email} is now ${systemRole === "admin" ? "an administrator" : "a normal user"}.`);
      await load();
    } catch (e) {
      setError(e instanceof ApiClientError ? `${e.message} (${e.code})` : "Unable to update the account role.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1400px] flex-col px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div className="flex items-center gap-4">
          <Link href="/" aria-label="Seriesight home">
            <SeriesightWordmark />
          </Link>
          <span className="rounded-full border border-[var(--accent-violet)]/40 bg-[var(--accent-violet)]/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--accent-violet)]">
            Admin console
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard"
            className="press-fx inline-flex min-h-[40px] items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 text-[13px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-active)] hover:text-[var(--text-primary)]"
          >
            Back to workspace
          </Link>
          <span className="hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-[12px] text-[var(--text-muted)] sm:inline-flex">
            {currentUser?.email ?? "admin"}
          </span>
        </div>
      </header>

      <main id="main-content" className="flex-1 py-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[var(--accent-cyan)]">Operations</p>
            <h1 className="editorial-title mt-1 text-3xl text-[var(--text-primary)] sm:text-4xl">Admin console</h1>
            <p className="mt-2 max-w-[72ch] text-sm text-[var(--text-secondary)]">
              System-wide accounts, tenant boundaries and integration health. Normal users and fixture demo sessions cannot open this area.
            </p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} className="ctrl-btn">
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {notice && (
          <p role="status" className="mt-4 rounded-lg border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/10 px-3 py-2 text-sm text-[var(--accent-green)]">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-[var(--accent-coral)]/40 bg-[var(--accent-coral)]/10 px-3 py-2 text-sm text-[var(--accent-coral)]">
            {error}
          </p>
        )}

        {loading && !overview ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-[112px] animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)]" />
            ))}
          </div>
        ) : overview && metrics ? (
          <>
            <section aria-label="Platform metrics" className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {STAT_CARDS.map((card) => (
                <div key={card.key} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4">
                  <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">{card.label}</p>
                  <p className="tnum mt-1 text-3xl font-semibold" style={{ color: card.tone }}>
                    {metrics[card.key as keyof typeof metrics] as number}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">{card.hint}</p>
                </div>
              ))}
            </section>

            <section className="mt-4 grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4">
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Draft activity</p>
                <p className="tnum mt-2 text-sm text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">{overview.totals.activeDraftSessions}</span> active ·{" "}
                  <span className="font-semibold text-[var(--text-primary)]">{overview.totals.completedDraftSessions}</span> completed
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4">
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Leads</p>
                <p className="tnum mt-2 text-sm text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">{overview.totals.newLeads}</span> new ·{" "}
                  <span className="font-semibold text-[var(--text-primary)]">{overview.totals.leadsLast7Days}</span> in the last 7 days
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4">
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Integration outbox</p>
                <p className="tnum mt-2 text-sm text-[var(--text-secondary)]">{metrics.integrationSummary}</p>
              </div>
            </section>

            <section className="mt-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">Accounts and roles</h2>
                  <p className="text-[11px] text-[var(--text-muted)]">System roles control access to admin routes; organization roles remain separate.</p>
                </div>
                <span className="tnum font-mono text-[11px] text-[var(--text-muted)]">
                  {overview.users.length} of {overview.totals.users} accounts
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th scope="col" className="px-4 py-2.5 font-medium">Account</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">System role</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Email</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Created</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.users.map((user) => {
                      const isSelf = currentUser?.email === user.email;
                      const saving = savingId === user.id;
                      return (
                        <tr key={user.id} className="border-b border-[var(--border-subtle)]/60 last:border-b-0">
                          <td className="px-4 py-3">
                            <p className="font-medium text-[var(--text-primary)]">{user.name}{isSelf ? " (you)" : ""}</p>
                            <p className="font-mono text-[10px] text-[var(--text-muted)]">{user.email}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                                user.systemRole === "admin"
                                  ? "border-[var(--accent-violet)]/40 bg-[var(--accent-violet)]/10 text-[var(--accent-violet)]"
                                  : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-muted)]"
                              }`}
                            >
                              {user.systemRole}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[12px] text-[var(--text-secondary)]">
                            {user.emailVerified ? "Verified" : "Unverified"}
                          </td>
                          <td className="tnum px-4 py-3 text-[12px] text-[var(--text-muted)]">
                            {new Date(user.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void updateRole(user, user.systemRole === "admin" ? "user" : "admin")}
                              className="ctrl-btn min-h-[34px] px-2.5 text-[11px] disabled:opacity-50"
                            >
                              {saving ? "Saving…" : user.systemRole === "admin" ? "Revoke admin" : "Make admin"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {overview.users.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">
                          No coach accounts registered yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <p className="mt-4 font-mono text-[10px] text-[var(--text-muted)]">
              Overview generated {new Date(overview.generatedAt).toLocaleString("en-GB")} · Admin-only API and middleware enforced.
            </p>
          </>
        ) : null}
      </main>
    </div>
  );
}
