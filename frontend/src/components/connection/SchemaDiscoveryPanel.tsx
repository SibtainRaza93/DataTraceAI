import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  GitBranch,
  KeyRound,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  ServerOff,
  Table2,
} from 'lucide-react';
import type {
  ConnectionPhase,
  DiscoveryPhase,
  SimulatedDiscoveryResult,
} from '../../services/connectionService';
import type { ConnectionStatusData } from '../../types/api';

export interface SchemaDiscoveryPanelProps {
  connectionPhase: ConnectionPhase;
  connectionStatus: ConnectionStatusData;
  selectedSchema: string;
  discoveryPhase: DiscoveryPhase;
  discoveryResult: SimulatedDiscoveryResult | null;
  discoveryError: string | null;
  onDiscover: (
    targetSchema?: string,
    options?: { forceFailure?: boolean },
  ) => Promise<void>;
}

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(parsed);
}

/**
 * Schema discovery panel driven by the centralized mock catalog dataset.
 * Styled with light enterprise theme.
 */
export default function SchemaDiscoveryPanel({
  connectionPhase,
  connectionStatus,
  selectedSchema,
  discoveryPhase,
  discoveryResult,
  discoveryError,
  onDiscover,
}: SchemaDiscoveryPanelProps) {
  const [simulateDiscoveryError, setSimulateDiscoveryError] = useState(false);

  const isConnected = connectionPhase === 'connected';
  const isDiscovering = discoveryPhase === 'discovering';

  const handleRunDiscovery = (overrideSchema?: string) => {
    void onDiscover(overrideSchema ?? selectedSchema, {
      forceFailure: simulateDiscoveryError,
    });
  };

  return (
    <section
      aria-labelledby="schema-discovery-heading"
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Search className="h-5 w-5" />
          </div>
          <div>
            <h3
              id="schema-discovery-heading"
              className="text-base font-semibold text-slate-900"
            >
              Schema Discovery
            </h3>
            <p className="text-xs text-slate-500">
              Inspect tables, views, columns, and catalog dependencies for{' '}
              <span className="font-mono font-medium text-blue-700">{selectedSchema}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={simulateDiscoveryError}
              onChange={(e) => setSimulateDiscoveryError(e.target.checked)}
              disabled={!isConnected || isDiscovering}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
            />
            <span>Simulate discovery error</span>
          </label>

          <button
            type="button"
            onClick={() => handleRunDiscovery()}
            disabled={!isConnected || isDiscovering}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDiscovering ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Discovering...</span>
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>
                  {discoveryPhase === 'discovered'
                    ? 'Re-discover Schema'
                    : 'Discover Schema'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {!isConnected && (
        <div className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
          <ServerOff className="h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">
            Active Simulated Connection Required
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Test and establish a simulated PostgreSQL connection above to enable
            catalog schema discovery.
          </p>
        </div>
      )}

      {isConnected && discoveryPhase === 'idle' && (
        <div className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
          <Search className="h-8 w-8 text-blue-600" />
          <p className="mt-3 text-sm font-medium text-slate-900">
            Ready to Discover Schema Metadata
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Click <span className="font-medium text-blue-700">Discover Schema</span>{' '}
            to inspect tables, views, columns, foreign keys, and view
            dependencies in <span className="font-mono">{selectedSchema}</span>.
          </p>
        </div>
      )}

      {isConnected && isDiscovering && (
        <div
          aria-busy="true"
          className="mt-6 flex flex-col items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-6 py-12 text-center"
        >
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="mt-3 text-sm font-medium text-blue-950">
            Inspecting Simulated PostgreSQL Catalogs...
          </p>
          <p className="mt-1 text-xs text-blue-700">
            Reading information_schema and pg_catalog metadata for{' '}
            <span className="font-mono">{selectedSchema}</span>
          </p>
        </div>
      )}

      {isConnected && discoveryPhase === 'error' && discoveryError && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-red-200 bg-red-50 p-6 text-center"
        >
          <AlertTriangle className="mx-auto h-8 w-8 text-red-600" />
          <p className="mt-3 text-sm font-semibold text-red-950">
            Schema Discovery Failed (Simulated)
          </p>
          <p className="mx-auto mt-1 max-w-lg text-xs text-red-700">
            {discoveryError}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => handleRunDiscovery()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-red-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry Discovery</span>
            </button>
          </div>
        </div>
      )}

      {isConnected && discoveryPhase === 'discovered' && discoveryResult && (
        <div className="mt-6 space-y-6">
          {/* Summary metadata bar */}
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">
                Database Name
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {connectionStatus.database}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">
                Discovered Schemas
              </p>
              <p className="mt-1 font-mono text-sm font-medium text-slate-700">
                {discoveryResult.discoveredSchemas.join(', ')}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">
                Discovery Status
              </p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  {discoveryResult.schemaData.tables.length === 0 &&
                  discoveryResult.schemaData.views.length === 0
                    ? 'Completed · Empty Schema (Simulated)'
                    : 'Completed (Simulated)'}
                </span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 uppercase">
                Last Discovery Timestamp
              </p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span>{formatTimestamp(discoveryResult.discoveredAt)}</span>
              </p>
            </div>
          </div>

          {/* Numeric discovery counters */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs text-slate-500">Tables</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                {discoveryResult.schemaData.tables.length}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs text-slate-500">Views</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                {discoveryResult.schemaData.views.length}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs text-slate-500">Columns</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                {discoveryResult.totalColumns}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs text-slate-500">Foreign Keys</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                {discoveryResult.schemaData.foreign_keys.length}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs text-slate-500">Total Dependencies</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                {discoveryResult.totalDependencies}
              </p>
            </div>
          </div>

          {discoveryResult.schemaData.tables.length === 0 &&
          discoveryResult.schemaData.views.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
              <p className="text-sm font-medium text-slate-900">
                No Tables or Views Found in{' '}
                <span className="font-mono font-medium text-blue-700">
                  {discoveryResult.schemaData.schema_name}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                This schema is empty in the simulated catalog. Switch to{' '}
                <span className="font-mono text-slate-700">demo_company</span>{' '}
                to inspect seeded enterprise assets.
              </p>
              <button
                type="button"
                onClick={() => handleRunDiscovery('demo_company')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-blue-700"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Discover demo_company</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Discovered Tables & Views */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
                <h4 className="text-sm font-semibold text-slate-900">
                  Discovered Tables &amp; Views (
                  {discoveryResult.schemaData.tables.length +
                    discoveryResult.schemaData.views.length}
                  )
                </h4>
                <ul className="mt-3 space-y-2">
                  {[
                    ...discoveryResult.schemaData.tables,
                    ...discoveryResult.schemaData.views,
                  ].map((asset) => {
                    const isTable = asset.asset_type === 'TABLE';
                    return (
                      <li
                        key={asset.asset_name}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {isTable ? (
                            <Table2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                          ) : (
                            <Eye className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                          )}
                          <span className="truncate font-mono font-medium text-slate-800">
                            {discoveryResult.schemaData.schema_name}.
                            {asset.asset_name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                              isTable
                                ? 'border-blue-200 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {asset.asset_type}
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            {asset.column_count} cols
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Foreign Key Relationships & View Dependencies */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
                <h4 className="text-sm font-semibold text-slate-900">
                  Foreign Key Relationships &amp; Dependencies (
                  {discoveryResult.totalDependencies})
                </h4>
                <ul className="mt-3 space-y-2">
                  {discoveryResult.schemaData.foreign_keys.map((fk) => (
                    <li
                      key={fk.constraint_name}
                      className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5 font-mono text-emerald-700">
                        <KeyRound className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{fk.constraint_name}</span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-slate-600">
                        {fk.source_table}.{fk.source_column} → {fk.target_table}.
                        {fk.target_column}
                      </p>
                    </li>
                  ))}
                  {discoveryResult.schemaData.view_dependencies.map((edge) => (
                    <li
                      key={`${edge.source_asset}-${edge.target_view}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-mono text-slate-700">
                        {edge.source_asset} → {edge.target_view}
                      </span>
                      <span className="shrink-0 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                        VIEW_DEP
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Action links to Assets and Lineage */}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <Link
              to="/assets"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <Layers className="h-3.5 w-3.5 text-blue-600" />
              <span>View Assets</span>
            </Link>
            <Link
              to="/lineage"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-blue-700"
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span>View Lineage</span>
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
