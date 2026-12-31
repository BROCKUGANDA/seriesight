"use client";

/**
 * Team Workspace — organization members, invitations, workspace creation and
 * workspace switching backed by the existing organization APIs. Requires a
 * coach account; judge sandboxes remain isolated.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { Panel, EmptyState, ErrorState, SkeletonBlock } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useAuthStore } from "@/store/auth";
import { useWorkspaceStore } from "@/store/workspace";

interface OrganizationSummary {
  id: string;
  name: string;
  role: string;
  workspaces: { id: string; name: string; kind: string }[];
}

interface MemberRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  personalWorkspaceId: string;
  role: "coach" | "analyst" | "viewer" | "owner";
  joinedAt: string;
}

interface WorkspaceSummary {
  id: string;
  name: string;
  kind: string;
  organizationId: string;
  organizationName: string;
  role: string;
}

interface InvitationResult {
  invitationId: string;
  token: string;
  expiresAt: string;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

export function Collaboration() {
  const user = useAuthStore((s) => s.user);
  const switchWorkspace = useAuthStore((s) => s.switchWorkspace);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [organizations, setOrganizations] = useState<OrganizationSummary[] | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [accessDenied, setAccessDenied] = useState(false);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState("");

  const [members, setMembers] = useState<MemberRow[] | null>(null);
  const [membersError, setMembersError] = useState<ApiClientError | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"coach" | "analyst" | "viewer">("coach");
  const [inviteToken, setInviteToken] = useState<InvitationResult | null>(null);
  const [workspaceName, setWorkspaceName] = useState("");
  const [joinToken, setJoinToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const loadOrganizations = useCallback(() => {
    setError(null);
    setAccessDenied(false);
    setOrganizations(null);
    Promise.all([
      apiFetch<{ organizations: OrganizationSummary[] }>("/api/organizations"),
      apiFetch<{ workspaces: WorkspaceSummary[] }>("/api/workspaces"),
    ])
      .then(([orgData, wsData]) => {
        setOrganizations(orgData.organizations);
        setWorkspaces(wsData.workspaces);
        setSelectedOrgId((current) =>
          orgData.organizations.some((org) => org.id === current)
            ? current
            : orgData.organizations[0]?.id ?? "",
        );
      })
      .catch((e: ApiClientError) => {
        if (e.code === "ACCESS_DENIED" || e.code === "SESSION_EXPIRED") {
          setAccessDenied(true);
          setOrganizations([]);
        } else {
          setError(e);
        }
      });
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadOrganizations, 0);
    return () => clearTimeout(timer);
  }, [loadOrganizations]);

  const loadMembers = useCallback((organizationId: string) => {
    if (!organizationId) return;
    setMembersError(null);
    setMembers(null);
    apiFetch<{ members: MemberRow[] }>(`/api/organizations/${encodeURIComponent(organizationId)}/members`)
      .then((data) => setMembers(data.members))
      .catch((e: ApiClientError) => setMembersError(e));
  }, []);

  useEffect(() => {
    if (!selectedOrgId || organizations === null) return;
    const timer = setTimeout(() => loadMembers(selectedOrgId), 0);
    return () => clearTimeout(timer);
  }, [selectedOrgId, organizations, loadMembers]);

  const selectedOrg = organizations?.find((org) => org.id === selectedOrgId) ?? null;

  const inviteMember = async () => {
    if (!selectedOrgId || !inviteEmail.trim()) {
      pushToast("Enter the invitee's email address.", "warn");
      return;
    }
    setBusy(true);
    try {
      const result = await apiPost<InvitationResult>(`/api/organizations/${encodeURIComponent(selectedOrgId)}/members`, {
        action: "invite",
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteToken(result);
      setInviteEmail("");
      loadMembers(selectedOrgId);
      pushToast("Invitation created. Copy the token now — it is shown once.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not create the invitation."), "error");
    } finally {
      setBusy(false);
    }
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      pushToast("Invitation token copied.", "ok");
    } catch {
      pushToast("Clipboard unavailable — select and copy the token manually.", "warn");
    }
  };

  const removeMember = async (member: MemberRow) => {
    if (!selectedOrgId) return;
    setBusy(true);
    try {
      await apiPost<{ removed: boolean }>(`/api/organizations/${encodeURIComponent(selectedOrgId)}/members`, {
        action: "remove",
        userId: member.userId,
      });
      setConfirmRemoveId(null);
      loadMembers(selectedOrgId);
      pushToast(`${member.name} removed from the organization.`, "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not remove the member."), "error");
    } finally {
      setBusy(false);
    }
  };

  const acceptInvitation = async () => {
    const token = joinToken.trim();
    if (!/^[a-f0-9]{64}$/.test(token)) {
      pushToast("Paste the 64-character invitation token.", "warn");
      return;
    }
    setBusy(true);
    try {
      const result = await apiPost<{ organizationId: string; workspaceId: string }>("/api/organizations/invitations", { token });
      setJoinToken("");
      loadOrganizations();
      pushToast(`Invitation accepted — joined organization workspace ${result.workspaceId.slice(0, 8)}….`, "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not accept the invitation."), "error");
    } finally {
      setBusy(false);
    }
  };

  const createWorkspace = async () => {
    if (!selectedOrgId || workspaceName.trim().length < 2) {
      pushToast("Name the workspace (at least 2 characters).", "warn");
      return;
    }
    setBusy(true);
    try {
      await apiPost<{ id: string; name: string }>("/api/workspaces", {
        organizationId: selectedOrgId,
        name: workspaceName.trim(),
      });
      setWorkspaceName("");
      const refreshed = await apiFetch<{ workspaces: WorkspaceSummary[] }>("/api/workspaces");
      setWorkspaces(refreshed.workspaces);
      pushToast("Team workspace created.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not create the workspace."), "error");
    } finally {
      setBusy(false);
    }
  };

  const switchToWorkspace = async (workspace: WorkspaceSummary) => {
    if (workspace.id === user?.workspaceId) return;
    setBusy(true);
    try {
      await switchWorkspace(workspace.id);
      pushToast(`Switched to ${workspace.name}. Workspace data reloaded.`, "ok");
    } catch (e) {
      pushToast(e instanceof Error ? e.message : "Could not switch workspace.", "error");
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={loadOrganizations} />;
  }

  if (accessDenied || (user && user.kind !== "coach")) {
    return (
      <div className="flex flex-col gap-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Team Workspace</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Members, roles and shared preparation. Private data stays workspace-scoped.</p>
        </header>
        <EmptyState
          title="Coach account required"
          message="Team workspaces require a signed-in coach account with an organization. Judge demo sessions use an isolated fixture sandbox and cannot manage organizations."
        />
      </div>
    );
  }

  if (organizations === null) {
    return (
      <div className="flex flex-col gap-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Team Workspace</h1>
        </header>
        <SkeletonBlock className="h-40" />
        <SkeletonBlock className="h-56" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Team Workspace</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Organizations, members, roles and workspace switching. Organization management uses the server-side role checks; private data stays workspace-scoped.
          </p>
        </header>
      </Reveal>

      <Panel title="Join an organization" subtitle="Accept an invitation shared by an organization owner">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            value={joinToken}
            onChange={(e) => setJoinToken(e.target.value)}
            placeholder="64-character invitation token"
            aria-label="Invitation token"
            autoComplete="off"
            spellCheck={false}
            className="min-h-[40px] min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
          />
          <button
            type="button"
            onClick={() => void acceptInvitation()}
            disabled={busy || joinToken.trim().length === 0}
            className="min-h-[40px] rounded-md border border-[var(--border-active)] px-4 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-cyan)] disabled:opacity-50"
          >
            Accept invitation
          </button>
        </div>
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          The invitation must be issued to your signed-in coach email address; expired or already-used tokens are rejected by the server.
        </p>
      </Panel>

      {organizations.length === 0 ? (
        <EmptyState
          title="No organizations yet"
          message="Create an organization in Workspace Settings to start inviting teammates and managing team workspaces."
        />
      ) : (
        <>
          <Panel title="Organization" subtitle="Select the organization whose members and workspaces you want to manage">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="collab-org" className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Organization</label>
              <select
                id="collab-org"
                value={selectedOrgId}
                onChange={(e) => {
                  setSelectedOrgId(e.target.value);
                  setInviteToken(null);
                  setConfirmRemoveId(null);
                }}
                className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>{org.name}</option>
                ))}
              </select>
              {selectedOrg && (
                <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">
                  Your role: {selectedOrg.role}
                </span>
              )}
            </div>
          </Panel>

          <Panel title="Members" subtitle="Invite coaches, analysts or viewers; owner access cannot be granted by invitation">
            {membersError ? (
              <ErrorState
                code={membersError.code}
                message={membersError.message}
                recovery={membersError.recovery}
                retryable={membersError.retryable}
                onRetry={() => loadMembers(selectedOrgId)}
              />
            ) : members === null ? (
              <SkeletonBlock className="h-24" />
            ) : (
              <ul className="space-y-2">
                {members.map((member) => {
                  const removing = confirmRemoveId === member.id;
                  const isOwner = member.role === "owner";
                  return (
                    <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {member.name}
                          {member.email === user?.email ? " (you)" : ""}
                        </p>
                        <p className="truncate text-xs text-[var(--text-muted)]">{member.email} · {member.role} · joined {new Date(member.joinedAt).toLocaleDateString()}</p>
                      </div>
                      {isOwner ? (
                        <span className="text-[11px] text-[var(--text-muted)]">Organization owner</span>
                      ) : removing ? (
                        <span className="flex gap-2">
                          <button type="button" onClick={() => void removeMember(member)} disabled={busy} className="rounded-md border border-[var(--accent-coral)]/60 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-coral)] disabled:opacity-50">Confirm remove</button>
                          <button type="button" onClick={() => setConfirmRemoveId(null)} className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">Keep</button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => setConfirmRemoveId(member.id)} className="text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-coral)]" aria-label={`Remove ${member.name}`}>
                          Remove
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_160px_auto]">
              <input
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Invitee email"
                aria-label="Invitee email"
                className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as "coach" | "analyst" | "viewer")}
                aria-label="Invitation role"
                className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="coach">Coach</option>
                <option value="analyst">Analyst</option>
                <option value="viewer">Viewer</option>
              </select>
              <button type="button" onClick={() => void inviteMember()} disabled={busy} className="min-h-[40px] rounded-md bg-[var(--accent-indigo)] px-4 text-sm font-medium text-[var(--bg-void)] disabled:opacity-50">
                Invite
              </button>
            </div>

            {inviteToken && (
              <div className="mt-3 rounded-lg border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/10 px-3 py-2.5" role="status">
                <p className="text-[11px] font-semibold text-[var(--accent-green)]">Invitation token — shown once. Copy it now and deliver it securely.</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 break-all font-mono text-[10px] text-[var(--text-secondary)]">{inviteToken.token}</code>
                  <button type="button" onClick={() => void copyToken(inviteToken.token)} className="rounded-md border border-[var(--accent-green)]/40 px-2.5 py-1 text-[11px] font-medium text-[var(--accent-green)]">
                    Copy token
                  </button>
                </div>
                <p className="mt-1 text-[10px] text-[var(--text-muted)]">Expires {new Date(inviteToken.expiresAt).toLocaleString()}</p>
              </div>
            )}
          </Panel>

          <Panel title="Workspaces" subtitle="Create team workspaces for this organization and switch your active workspace">
            {workspaces.length === 0 ? (
              <EmptyState title="No workspaces" message="Create a team workspace for the selected organization." />
            ) : (
              <ul className="space-y-2">
                {workspaces.map((workspace) => {
                  const active = workspace.id === user?.workspaceId;
                  return (
                    <li key={workspace.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 ${active ? "border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/5" : "border-[var(--border-subtle)]"}`}>
                      <div>
                        <p className="text-sm font-medium text-[var(--text-primary)]">{workspace.name}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{workspace.organizationName} · {workspace.kind} · {workspace.role}</p>
                      </div>
                      {active ? (
                        <span className="rounded-full border border-[var(--accent-cyan)]/50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-cyan)]">Active</span>
                      ) : (
                        <button type="button" onClick={() => void switchToWorkspace(workspace)} disabled={busy} className="min-h-[36px] rounded-md border border-[var(--border-active)] px-3 text-xs text-[var(--text-primary)] hover:border-[var(--accent-cyan)] disabled:opacity-50">
                          Switch
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
              <input
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="New team workspace name"
                aria-label="New team workspace name"
                className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              <button type="button" onClick={() => void createWorkspace()} disabled={busy || workspaceName.trim().length < 2} className="min-h-[40px] rounded-md bg-[var(--accent-cyan)] px-4 text-sm font-medium text-[var(--bg-void)] disabled:opacity-50">
                Create workspace
              </button>
            </div>
            {selectedOrg && selectedOrg.role !== "owner" && (
              <p className="mt-2 text-[11px] text-[var(--text-muted)]">Only organization owners can create team workspaces; the server enforces this.</p>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
