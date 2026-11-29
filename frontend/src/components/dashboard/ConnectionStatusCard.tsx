import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Loader2,
  ServerOff,
} from 'lucide-react';
import type { ConnectionPhase } from '../../services/connectionService';
import type { ConnectionStatusData } from '../../types/api';

export interface ConnectionStatusCardProps {
  connection: ConnectionStatusData;
  phase?: ConnectionPhase;
  targetSchema?: string;
}

const PHASE_STATUS: Record<
  ConnectionPhase,
  { badgeClass: string; label: string }
> = {
  connected: {
    badgeClass: 'border-risk-low-border bg-risk-low-bg text-risk-low',
    label: 'Simulated',
  },
  connecting: {
    badgeClass: 'border-brand-border bg-brand-soft text-brand',
    label: 'Connecting...',
  },
  error: {
    badgeClass: 'border-risk-high-border bg-risk-high-bg text-risk-high',
    label: 'Failed (Simulated)',
  },
  disconnected: {
    badgeClass: 'border-border-default bg-surface-subtle text-ink-muted',
    label: 'Disconnected',
  },
};

/**
 * Simulated PostgreSQL connection status summary panel synchronized with ConnectionContext.
 */
export default function ConnectionStatusCard({
  connection,
  phase = connection.connected ? 'connected' : 'disconnected',
  targetSchema,
}: ConnectionStatusCardProps) {
  const statusDisplay = PHASE_STATUS[phase];

  return (
    <section
      aria-labelledby="connection-status-heading"
      className="flex flex-col justify-between rounded-lg border border-border-default bg-surface p-5 shadow-xs"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-brand-border bg-brand-soft text-brand">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h3
                id="connection-status-heading"
                className="text-sm font-semibold text-ink"
              >
                PostgreSQL Status
              </h3>
              <p className="text-xs text-ink-muted">
                Simulated metadata environment
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${statusDisplay.badgeClass}`}
          >
            {phase === 'connected' && <CheckCircle2 className="h-3.5 w-3.5" />}
            {phase === 'connecting' && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            {phase === 'error' && <AlertCircle className="h-3.5 w-3.5" />}
            {phase === 'disconnected' && <ServerOff className="h-3.5 w-3.5" />}
            <span>{statusDisplay.label}</span>
          </span>
        </div>

        <dl className="mt-3.5 grid grid-cols-2 gap-3 rounded-md border border-border-default bg-canvas p-3 text-xs">
          <div>
            <dt className="text-ink-muted">Database</dt>
            <dd className="mt-0.5 truncate font-mono font-medium text-ink">
              {connection.database}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Target Schema</dt>
            <dd className="mt-0.5 truncate font-mono font-medium text-ink">
              {phase === 'connected'
                ? (targetSchema ?? connection.available_schemas[0] ?? 'None')
                : 'Not connected'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Engine</dt>
            <dd className="mt-0.5 truncate font-medium text-ink">
              {connection.postgres_version}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Metadata Catalog</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {connection.metadata_schema_ready ? 'Ready (Mock)' : 'Offline'}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-border-default pt-3">
        <span className="text-[11px] text-ink-muted">
          Role:{' '}
          <span className="font-mono text-ink">{connection.username}</span>
        </span>
        <Link
          to="/connection"
          className="inline-flex items-center gap-1 text-xs font-medium text-brand transition-colors hover:text-brand-hover"
        >
          <span>Inspect Connection</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}
