import { Link } from 'react-router-dom';
import { AlertTriangle, Database, RefreshCw, RotateCcw } from 'lucide-react';

export function DashboardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading dashboard metrics"
      className="space-y-5"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-28 rounded-lg border border-border-default bg-surface p-4 shadow-xs"
          >
            <div className="h-3 w-20 rounded bg-surface-subtle" />
            <div className="mt-3 h-7 w-14 rounded bg-surface-subtle" />
            <div className="mt-3 h-2.5 w-28 rounded bg-surface-subtle" />
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="h-72 rounded-lg border border-border-default bg-surface shadow-xs" />
        <div className="h-72 rounded-lg border border-border-default bg-surface shadow-xs" />
      </div>

      <div className="h-64 rounded-lg border border-border-default bg-surface shadow-xs" />
    </div>
  );
}

export interface DashboardEmptyStateProps {
  onRestoreDemo: () => void;
}

export function DashboardEmptyState({
  onRestoreDemo,
}: DashboardEmptyStateProps) {
  return (
    <section className="rounded-lg border border-border-default bg-surface px-6 py-12 text-center shadow-xs">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-brand-border bg-brand-soft text-brand">
        <Database className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-base font-semibold text-ink">
        No Cataloged Assets or Analysis Runs
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
        The simulated metadata catalog is currently empty. Connect a target
        schema or restore the default demo dataset to preview analytics.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <Link
          to="/connection"
          className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
        >
          <Database className="h-3.5 w-3.5" />
          <span>Configure Connection</span>
        </Link>
        <button
          type="button"
          onClick={onRestoreDemo}
          className="inline-flex items-center gap-1.5 rounded-md border border-border-default bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Restore Demo Data</span>
        </button>
      </div>
    </section>
  );
}

export interface DashboardErrorStateProps {
  message: string;
  onRetry: () => void;
  onRestoreDemo: () => void;
}

export function DashboardErrorState({
  message,
  onRetry,
  onRestoreDemo,
}: DashboardErrorStateProps) {
  return (
    <section
      role="alert"
      className="rounded-lg border border-risk-high-border bg-surface px-6 py-10 text-center shadow-xs"
    >
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-risk-high-border bg-risk-high-bg text-risk-high">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-base font-semibold text-ink">
        Failed to Load Dashboard Telemetry
      </h3>
      <p className="mx-auto mt-1.5 max-w-lg text-sm text-ink-muted">
        {message}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry Request</span>
        </button>
        <button
          type="button"
          onClick={onRestoreDemo}
          className="inline-flex items-center gap-1.5 rounded-md border border-border-default bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset to Default Demo</span>
        </button>
      </div>
    </section>
  );
}
