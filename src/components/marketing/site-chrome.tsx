"use client";

/**
 * Public site chrome shared by the landing, license and legal pages.
 */
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import Link from "next/link";
import { SeriesightWordmark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/providers/theme-toggle";
import { useAppRoute } from "@/hooks/use-app-route";
import { useAuthStore } from "@/store/auth";
import { CONTACT_EMAIL } from "@/lib/commercial";
import { routeHref, type WorkspaceRoute } from "@/lib/workspace-routes";

const HEADER_LINKS: { label: string; href: string }[] = [
  { label: "Product", href: "/#product" },
  { label: "How it works", href: "/#how" },
  { label: "License", href: "/pricing" },
  { label: "FAQ", href: "/#faq" },
];

export function SiteHeader() {
  const [, navigate] = useAppRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const wasMenuOpen = useRef(false);
  const signedIn = useAuthStore((s) => s.user !== null);
  const user = useAuthStore((s) => s.user);

  const followSectionLink = (href: string, event: ReactMouseEvent<HTMLAnchorElement>) => {
    setMenuOpen(false);
    const sectionId = href.startsWith("/#") ? href.slice(2) : null;
    // Same-page anchors are already on the landing route: scroll directly and
    // keep the URL shareable instead of fetching the same RSC payload.
    if (sectionId && window.location.pathname === "/") {
      event.preventDefault();
      document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      window.history.replaceState(null, "", href);
    }
  };

  useEffect(() => {
    if (!menuOpen) {
      if (wasMenuOpen.current) menuButtonRef.current?.focus();
      wasMenuOpen.current = false;
      return;
    }
    wasMenuOpen.current = true;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <header className="shell-glass sticky top-0 z-40">
      <div aria-hidden="true" className="game-divider absolute inset-x-0 bottom-0 h-px" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-[var(--surface-3)] focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-4 sm:px-6">
        <Link
          href="/"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="shrink-0"
          aria-label="Seriesight — back to home"
        >
          <SeriesightWordmark compact />
        </Link>

        <nav aria-label="Site" className="ml-4 hidden items-center gap-1 md:flex">
          {HEADER_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={(event) => followSectionLink(l.href, event)}
              className="rounded-lg px-3 py-2 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-1)] hover:text-[var(--text-primary)]"
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle compact />
          <Link
            href={signedIn ? "/dashboard" : "/signin"}
            className="signal-gradient inline-flex min-h-[40px] items-center justify-center rounded-lg px-4 text-[13px] leading-none font-semibold text-[var(--bg-void)] transition-opacity hover:opacity-90"
          >
            {signedIn ? `Open ${user?.name ?? "workspace"}` : "Explore demo"}
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] px-3 text-[var(--text-secondary)] md:hidden"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="site-mobile-navigation"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              {menuOpen ? (
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav id="site-mobile-navigation" aria-label="Site mobile" className="border-t border-[var(--border-subtle)] bg-[var(--bg-void)] px-4 py-3 md:hidden">
          {HEADER_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={(event) => followSectionLink(l.href, event)}
              className="block rounded-lg px-3 py-3 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-1)] hover:text-[var(--text-primary)]"
            >
              {l.label}
            </Link>
          ))}
          <Link
            href={signedIn ? "/dashboard" : "/signin"}
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg px-3 py-3 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-1)] hover:text-[var(--text-primary)]"
          >
            {signedIn ? "Open workspace" : "Explore fixture demo"}
          </Link>
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  const year = new Date().getFullYear();

  const productLinks: { label: string; route: WorkspaceRoute; href: string }[] = (
    [
      ["Command Center", "dashboard"],
      ["Opponent Intelligence", "scouting"],
      ["Draft Room", "draft"],
      ["Series Lab", "series-lab"],
      ["Playbook · Player Hub · VOD", "playbook"],
      ["Practice Planner", "practice"],
      ["Evidence Ledger", "evidence"],
    ] as const
  ).map(([label, route]) => ({ label, route, href: routeHref(route) }));

  const companyLinks: { label: string; route: WorkspaceRoute; href: string }[] = (
    [
      ["License & availability", "pricing"],
      ["Demo use notes", "terms"],
      ["Privacy & data notes", "privacy"],
      ["Data Sources & GRID", "data-sources"],
      ["Workspace Settings", "settings"],
    ] as const
  ).map(([label, route]) => ({ label, route, href: routeHref(route) }));

  return (
    <footer className="shell-glass mt-auto pb-[env(safe-area-inset-bottom)]">
      <div aria-hidden="true" className="game-divider h-px w-full" />
      <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <SeriesightWordmark />
            <p className="mt-3 max-w-xs text-[13px] leading-relaxed text-[var(--text-secondary)]">
              League of Legends pre-match coaching demo with labelled fixture data and an inspectable Fearless Draft workflow.
            </p>
          </div>

          <nav aria-label="Product links">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Product</p>
            <ul className="mt-3 space-y-2.5">
              {productLinks.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-[13px] text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-cyan)]">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Company links">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Project</p>
            <ul className="mt-3 space-y-2.5">
              {companyLinks.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-[13px] text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-cyan)]">
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <a href={`mailto:${CONTACT_EMAIL}`} className="text-[13px] text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-cyan)]">
                  Contact — {CONTACT_EMAIL}
                </a>
              </li>
            </ul>
          </nav>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Status</p>
            <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
              Public fixture-data demo. No paid plans, trial provisioning, or production-ready authentication is included.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-6 text-[11px] text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between">
          <span>© {year} Seriesight. Source licensed under Apache-2.0.</span>
          <span className="font-mono">
            Fixture data is illustrative—not a live feed or official competition result.
          </span>
        </div>
      </div>
    </footer>
  );
}
