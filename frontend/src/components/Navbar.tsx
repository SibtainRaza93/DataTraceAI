import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Database,
  FlaskConical,
  Menu,
} from 'lucide-react';
import type { ConnectionPhase } from '../services/connectionService';
import type { ConnectionStatusData } from '../types/api';

export interface NavbarProps {
  currentTitle: string;
  connectionStatus: ConnectionStatusData;
  connectionPhase: ConnectionPhase;
  onOpenMobileMenu: () => void;
}

const PHASE_BADGE: Record<
  ConnectionPhase,
  { dotClass: string; textClass: string; label: string }
> = {
  connected: {
    dotClass: 'bg-risk-low',
    textClass: 'text-risk-low',
    label: 'Simulated',
  },
  connecting: {
    dotClass: 'bg-brand',
    textClass: 'text-brand',
    label: 'Connecting...',
  },
  error: {
    dotClass: 'bg-risk-high',
    textClass: 'text-risk-high',
    label: 'Error (Simulated)',
  },
  disconnected: {
    dotClass: 'bg-ink-muted',
    textClass: 'text-ink-muted',
    label: 'Disconnected',
  },
};

/**
 * Top enterprise bar with contextual breadcrumbs, Demo Mode indicator,
 * and synchronized simulated PostgreSQL connection status.
 */
export default function Navbar({
  currentTitle,
  connectionStatus,
  connectionPhase,
  onOpenMobileMenu,
}: NavbarProps) {
  const badge = PHASE_BADGE[connectionPhase];

  return (
    <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border-default bg-surface px-4 py-2 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex shrink-0 items-center justify-center rounded-md border border-border-default bg-surface p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1 text-xs text-ink-muted"
          >
            <Link
              to="/"
              className="font-medium text-brand transition-colors hover:text-brand-hover"
            >
              DataTrace AI
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
            <span className="truncate text-ink-muted">{currentTitle}</span>
          </nav>
          <h1 className="truncate text-sm font-semibold text-ink sm:text-base">
            {currentTitle}
          </h1>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand"
          title="Application is running on static mock metadata without a live backend"
        >
          <FlaskConical className="h-3.5 w-3.5" />
          <span>Demo Mode</span>
        </span>

        <Link
          to="/connection"
          className="inline-flex items-center gap-2 rounded-md border border-border-default bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
          title={`Simulated PostgreSQL (${connectionStatus.database}) — ${badge.label}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${badge.dotClass}`}
            aria-hidden="true"
          />
          <Database className="h-3.5 w-3.5 text-ink-muted" />
          <span className="hidden text-ink-muted sm:inline">PostgreSQL:</span>
          <span className={badge.textClass}>{badge.label}</span>
        </Link>
      </div>
    </header>
  );
}
