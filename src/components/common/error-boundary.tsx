"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  label?: string;
}

interface State {
  error: Error | null;
}

/**
 * Component-level recovery boundary (PRD K1): a noncritical workspace widget
 * or route view that throws is replaced with a recoverable panel while the
 * shell, navigation and session remain usable.
 */
export class ComponentErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (process.env.NODE_ENV !== "production") {
      console.error("Workspace component failed", error, info.componentStack);
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="game-panel mx-4 my-6 flex flex-col items-center gap-4 p-8 text-center">
        <div className="critical-gradient h-1 w-32 rounded-full" />
        <p className="text-lg font-semibold text-[var(--text-primary)]">{this.props.label ?? "This workspace section failed to render"}</p>
        <p className="max-w-md text-sm text-[var(--text-secondary)]">
          The rest of Seriesight remains available. Retry this section without losing your session or navigation.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="min-h-[44px] rounded-lg border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 px-4 text-sm font-medium text-[var(--accent-cyan)]"
          >
            Retry section
          </button>
          <a
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-active)] px-4 text-sm font-medium text-[var(--text-secondary)]"
          >
            Back to Command Center
          </a>
        </div>
      </div>
    );
  }
}
