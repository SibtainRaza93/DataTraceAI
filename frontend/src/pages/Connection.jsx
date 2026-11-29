import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getConnectionSchema,
  getConnectionStatus,
  syncAssets,
} from '../services/api';

function formatTimestamp(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function ConnectionSkeleton() {
  return (
    <div className="flex flex-col gap-space-lg animate-pulse">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
        <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm h-64" />
        <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm h-64" />
      </div>
      <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm h-40" />
      <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm h-72" />
    </div>
  );
}

export default function Connection() {
  const navigate = useNavigate();

  const [statusData, setStatusData] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState(null);

  const [selectedSchema, setSelectedSchema] = useState('public');
  const [schemaData, setSchemaData] = useState(null);
  const [schemaLoading, setSchemaLoading] = useState(true);
  const [schemaError, setSchemaError] = useState(null);

  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [syncError, setSyncError] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const data = await getConnectionStatus();
      setStatusData(data);
      if (data?.target_database?.default_schema) {
        setSelectedSchema((prev) => prev || data.target_database.default_schema);
      }
    } catch (err) {
      setStatusData(null);
      setStatusError(err?.message || 'Unable to retrieve database connection status.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const loadSchema = useCallback(
    async (schemaName = selectedSchema) => {
      setSchemaLoading(true);
      setSchemaError(null);
      try {
        const data = await getConnectionSchema(schemaName);
        setSchemaData(data);
      } catch (err) {
        setSchemaData(null);
        setSchemaError(err?.message || 'Unable to discover target schema metadata.');
      } finally {
        setSchemaLoading(false);
      }
    },
    [selectedSchema]
  );

  useEffect(() => {
    loadStatus();
    loadSchema('public');
  }, [loadStatus, loadSchema]);

  const handleRefreshStatus = () => {
    loadStatus();
  };

  const handleDiscoverSchema = () => {
    loadSchema(selectedSchema);
  };

  const handleSyncMetadata = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const result = await syncAssets();
      setSyncResult(result);
    } catch (err) {
      setSyncError(err?.message || 'Metadata synchronization failed.');
    } finally {
      setSyncing(false);
    }
  };

  const appDb = statusData?.app_database;
  const targetDb = statusData?.target_database;
  const availableSchemas = statusData?.available_schemas || targetDb?.available_schemas || ['public'];

  const tables = Array.isArray(schemaData?.tables) ? schemaData.tables : [];
  const views = Array.isArray(schemaData?.views) ? schemaData.views : [];
  const primaryKeys = Array.isArray(schemaData?.primary_keys) ? schemaData.primary_keys : [];
  const foreignKeys = Array.isArray(schemaData?.foreign_keys) ? schemaData.foreign_keys : [];
  const viewDependencies = Array.isArray(schemaData?.view_dependencies)
    ? schemaData.view_dependencies
    : [];
  const summary = schemaData?.summary || {};

  const totalDiscoveredColumns = useMemo(() => {
    return [...tables, ...views].reduce(
      (sum, obj) => sum + Number(obj.column_count ?? obj.columns?.length ?? 0),
      0
    );
  }, [tables, views]);

  const discoveredObjects = useMemo(() => {
    const pkByTable = new Map(primaryKeys.map((pk) => [pk.table_name, pk.columns || []]));

    const allObjects = [...tables, ...views].map((obj) => {
      const name = obj.asset_name;
      const pkCols = pkByTable.get(name) || [];
      const outgoingFks = foreignKeys.filter((fk) => fk.source_table === name).length;
      const incomingFks = foreignKeys.filter((fk) => fk.target_table === name).length;
      const viewRefs = viewDependencies.filter(
        (vd) => vd.source_asset === name || vd.target_view === name
      ).length;

      return {
        schema_name: schemaData?.schema_name || selectedSchema,
        asset_name: name,
        asset_type: obj.asset_type,
        column_count: Number(obj.column_count ?? obj.columns?.length ?? 0),
        pkCount: pkCols.length,
        fkCount: outgoingFks + incomingFks,
        viewRefCount: viewRefs,
      };
    });

    return allObjects.filter((obj) => {
      const matchesType = typeFilter === 'ALL' || obj.asset_type === typeFilter;
      const matchesSearch = obj.asset_name
        .toLowerCase()
        .includes(searchQuery.trim().toLowerCase());
      return matchesType && matchesSearch;
    });
  }, [
    tables,
    views,
    primaryKeys,
    foreignKeys,
    viewDependencies,
    schemaData?.schema_name,
    selectedSchema,
    typeFilter,
    searchQuery,
  ]);

  return (
    <div className="flex flex-col w-full gap-space-xl">
      {/* Page Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-space-lg">
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-space-xs mb-space-2xs">
            <span className="w-2 h-2 rounded-full bg-secondary" />
            <span className="font-code-sm text-code-sm uppercase tracking-wider text-secondary font-semibold">
              Discovery Engine // Telemetry Mode
            </span>
          </div>
          <h1 className="font-headline-xl text-headline-xl text-on-surface tracking-tight">
            Database Connection &amp; Discovery
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-3xl mt-space-2xs">
            Inspect PostgreSQL connection health, discover live schema objects, and synchronize metadata safely into the DataTrace repository.
          </p>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-space-sm shrink-0">
          <div className="flex items-center gap-space-xs bg-surface-container-lowest px-space-sm py-space-xs rounded shadow-sm border border-outline-variant/40">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
              Schema:
            </span>
            <select
              value={selectedSchema}
              onChange={(e) => setSelectedSchema(e.target.value)}
              disabled={schemaLoading || syncing}
              className="font-code-md text-code-md text-on-surface bg-transparent focus:outline-none"
              aria-label="Target schema"
            >
              {availableSchemas.map((schemaName) => (
                <option key={schemaName} value={schemaName}>
                  {schemaName}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleRefreshStatus}
            disabled={statusLoading || syncing}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-surface-container-lowest text-on-surface shadow-sm hover:bg-surface-container transition-colors font-label-md text-label-md disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[18px] text-tertiary ${
                statusLoading ? 'animate-spin' : ''
              }`}
            >
              refresh
            </span>
            <span>{statusLoading ? 'Checking...' : 'Refresh Status'}</span>
          </button>

          <button
            type="button"
            onClick={handleDiscoverSchema}
            disabled={schemaLoading || syncing}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-secondary text-on-secondary shadow-sm hover:opacity-95 transition-opacity font-label-md text-label-md font-semibold disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[18px] ${
                schemaLoading ? 'animate-spin' : ''
              }`}
            >
              manage_search
            </span>
            <span>{schemaLoading ? 'Discovering...' : 'Discover Schema'}</span>
          </button>

          <button
            type="button"
            onClick={handleSyncMetadata}
            disabled={syncing || statusLoading}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-primary text-on-primary shadow-sm hover:bg-primary-container transition-colors font-label-md text-label-md font-semibold disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[18px] ${
                syncing ? 'animate-spin' : ''
              }`}
            >
              sync
            </span>
            <span>{syncing ? 'Synchronizing...' : 'Sync Metadata'}</span>
          </button>
        </div>
      </div>

      {/* Database Security Information Banner */}
      <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border-l-4 border-secondary flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
        <div className="flex items-start gap-space-md">
          <div className="w-10 h-10 rounded-lg bg-secondary-fixed/30 text-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]">verified_user</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-space-xs">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Least-Privilege Read-Only Discovery Architecture
              </h2>
              <span className="px-space-xs py-0.5 rounded bg-surface-container-low text-secondary font-code-sm text-code-sm font-semibold">
                {targetDb?.read_only_safeguard || 'BEGIN READ ONLY'}
              </span>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-space-2xs">
              Target inspection executes strictly inside read-only transactions using a restricted reader role against PostgreSQL{' '}
              <code className="font-code-sm bg-surface-container px-1 rounded text-on-surface">
                information_schema
              </code>{' '}
              and{' '}
              <code className="font-code-sm bg-surface-container px-1 rounded text-on-surface">
                pg_catalog
              </code>
              . Simulations evaluate impact using persisted metadata without modifying the target database.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-space-xs shrink-0 font-code-sm text-code-sm">
          <span className="px-space-xs py-1 rounded bg-surface-container-low text-on-surface-variant">
            Restricted App Role
          </span>
          <span className="px-space-xs py-1 rounded bg-surface-container-low text-on-surface-variant">
            Read-Only Target
          </span>
          <span className="px-space-xs py-1 rounded bg-surface-container-low text-on-surface-variant">
            Metadata-Only Scan
          </span>
          <span className="px-space-xs py-1 rounded bg-surface-container-low text-on-surface-variant">
            Zero Target DDL Writes
          </span>
        </div>
      </div>

      {/* Sync Result / Error Feedback */}
      {syncError && (
        <div className="bg-error-container/60 text-on-error-container rounded-xl p-space-lg flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
          <div className="flex items-start gap-space-sm">
            <span className="material-symbols-outlined text-error text-[22px]">error</span>
            <div>
              <div className="font-headline-sm text-headline-sm">Metadata Synchronization Failed</div>
              <div className="font-body-sm text-body-sm mt-space-2xs">{syncError}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSyncMetadata}
            disabled={syncing}
            className="px-space-md py-space-xs rounded bg-error text-on-error font-label-md text-label-md font-semibold self-start sm:self-auto"
          >
            Retry Sync
          </button>
        </div>
      )}

      {syncResult && (
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-secondary/30 flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
          <div className="flex items-start gap-space-md">
            <div className="w-10 h-10 rounded-lg bg-secondary-fixed/30 text-secondary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">check_circle</span>
            </div>
            <div>
              <div className="font-headline-sm text-headline-sm text-on-surface">
                Metadata Synchronization Complete
              </div>
              <div className="font-body-sm text-body-sm text-on-surface-variant mt-space-2xs">
                Synchronized{' '}
                <strong className="text-on-surface font-code-sm">
                  {syncResult.asset_count} assets
                </strong>{' '}
                ({syncResult.table_count} tables, {syncResult.view_count} views),{' '}
                <strong className="text-on-surface font-code-sm">
                  {syncResult.column_count} columns
                </strong>
                , and{' '}
                <strong className="text-on-surface font-code-sm">
                  {syncResult.dependency_count} dependencies
                </strong>{' '}
                at {formatTimestamp(syncResult.synced_at)}.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/assets')}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-primary text-on-primary font-label-md text-label-md font-semibold hover:bg-primary-container transition-colors shrink-0 self-start lg:self-auto"
          >
            <span>View Asset Catalog</span>
            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {statusLoading && !statusData && <ConnectionSkeleton />}

      {/* Connection Status Error */}
      {!statusLoading && statusError && (
        <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm border border-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
          <div className="flex items-start gap-space-sm">
            <span className="material-symbols-outlined text-error text-[24px]">cloud_off</span>
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Connection Status Unavailable
              </h2>
              <p className="font-body-md text-body-md text-on-surface-variant mt-space-2xs">
                {statusError}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRefreshStatus}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-primary text-on-primary font-label-md text-label-md font-semibold hover:bg-primary-container transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Dual Database Connection Cards */}
      {statusData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
          {/* Application Database Card */}
          <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col justify-between gap-space-md">
            <div className="flex items-start justify-between gap-space-sm">
              <div className="flex items-center gap-space-sm">
                <div className="w-10 h-10 rounded-lg bg-primary-fixed/40 text-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]">database</span>
                </div>
                <div>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">
                    Application Database
                  </h2>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Internal metadata, lineage &amp; audit repository
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-space-xs py-0.5 rounded-full font-code-sm text-code-sm font-semibold ${
                  appDb?.connected
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-error-container text-on-error-container'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    appDb?.connected ? 'bg-emerald-500' : 'bg-error'
                  }`}
                />
                {appDb?.connected ? 'CONNECTED' : 'DISCONNECTED'}
              </span>
            </div>

            <div className="divide-y divide-surface-container text-body-sm">
              <div className="py-space-xs flex justify-between gap-space-md">
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                  Database Name
                </span>
                <span className="font-code-md text-code-md font-semibold text-primary">
                  {appDb?.database || '—'}
                </span>
              </div>
              <div className="py-space-xs flex justify-between gap-space-md">
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                  Connected Role
                </span>
                <span className="font-code-md text-code-md text-on-surface">
                  {appDb?.username || '—'}
                </span>
              </div>
              <div className="py-space-xs flex justify-between gap-space-md">
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                  Metadata Schema
                </span>
                <span className="font-code-md text-code-md text-on-surface">
                  {appDb?.metadata_ready ? 'Ready' : 'Incomplete'} (
                  {appDb?.found_tables?.length ?? 0}/{appDb?.expected_tables_count ?? 8} tables)
                </span>
              </div>
              <div className="py-space-xs flex justify-between gap-space-md">
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                  Missing Tables
                </span>
                <span className="font-code-md text-code-md text-on-surface">
                  {appDb?.missing_tables?.length ?? 0}
                </span>
              </div>
            </div>

            <div className="p-space-sm rounded-lg bg-surface-container-low font-body-sm text-body-sm text-on-surface-variant">
              Stores synchronized schema catalogs, dependency graphs, risk assessments, and append-only audit logs.
            </div>
          </div>

          {/* Target Database Card */}
          <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col justify-between gap-space-md">
            <div className="flex items-start justify-between gap-space-sm">
              <div className="flex items-center gap-space-sm">
                <div className="w-10 h-10 rounded-lg bg-secondary-fixed/30 text-secondary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]">manage_search</span>
                </div>
                <div>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">
                    Target Database
                  </h2>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Live read-only schema inspection source
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-space-xs">
                <span className="px-space-xs py-0.5 rounded bg-surface-container-low text-on-surface-variant font-code-sm text-code-sm font-medium">
                  Read-Only
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-space-xs py-0.5 rounded-full font-code-sm text-code-sm font-semibold ${
                    targetDb?.connected
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-error-container text-on-error-container'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      targetDb?.connected ? 'bg-emerald-500' : 'bg-error'
                    }`}
                  />
                  {targetDb?.connected ? 'CONNECTED' : 'DISCONNECTED'}
                </span>
              </div>
            </div>

            <div className="divide-y divide-surface-container text-body-sm">
              <div className="py-space-xs flex justify-between gap-space-md">
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                  Database Name
                </span>
                <span className="font-code-md text-code-md font-semibold text-secondary">
                  {targetDb?.database || statusData?.database || '—'}
                </span>
              </div>
              <div className="py-space-xs flex justify-between gap-space-md">
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                  PostgreSQL Version
                </span>
                <span className="font-code-md text-code-md text-on-surface">
                  {statusData?.postgres_version || '—'}
                </span>
              </div>
              <div className="py-space-xs flex justify-between gap-space-md">
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                  Reader Role
                </span>
                <span className="font-code-md text-code-md text-on-surface">
                  {targetDb?.username || statusData?.username || '—'}
                </span>
              </div>
              <div className="py-space-xs flex justify-between gap-space-md">
                <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                  Available Schemas
                </span>
                <span className="font-code-md text-code-md text-on-surface">
                  {availableSchemas.join(', ') || '—'}
                </span>
              </div>
            </div>

            <div className="p-space-sm rounded-lg bg-surface-container-low flex flex-wrap items-center justify-between gap-space-xs font-code-sm text-code-sm text-on-surface-variant">
              <span>Safeguard: {targetDb?.read_only_safeguard || 'BEGIN READ ONLY'}</span>
              <span>Server Time: {formatTimestamp(statusData?.server_time)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Schema Discovery Section */}
      {schemaError && (
        <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm border border-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
          <div className="flex items-start gap-space-sm">
            <span className="material-symbols-outlined text-error text-[24px]">warning</span>
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Schema Discovery Failed
              </h2>
              <p className="font-body-md text-body-md text-on-surface-variant mt-space-2xs">
                {schemaError}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDiscoverSchema}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-secondary text-on-secondary font-label-md text-label-md font-semibold shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            <span>Retry Discovery</span>
          </button>
        </div>
      )}

      {schemaData && (
        <>
          {/* Schema Discovery Overview Cards */}
          <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm mb-space-lg">
              <div>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Schema Discovery Overview (
                  <code className="font-code-md text-primary">{schemaData.schema_name}</code>)
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Live read-only inspection results from the target PostgreSQL catalog
                </p>
              </div>
              <span className="px-space-sm py-space-xs rounded bg-surface-container-low font-code-sm text-code-sm text-on-surface font-semibold self-start sm:self-auto">
                Total Dependencies: {summary.total_dependency_count ?? 0}
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-space-md">
              <div className="p-space-md rounded-lg bg-surface-container-low">
                <div className="flex items-center justify-between text-on-surface-variant mb-space-xs">
                  <span className="font-label-sm text-label-sm uppercase">Tables</span>
                  <span className="material-symbols-outlined text-[18px] text-primary">
                    table_chart
                  </span>
                </div>
                <div className="font-headline-lg text-headline-lg text-on-surface font-bold">
                  {summary.table_count ?? tables.length}
                </div>
              </div>

              <div className="p-space-md rounded-lg bg-surface-container-low">
                <div className="flex items-center justify-between text-on-surface-variant mb-space-xs">
                  <span className="font-label-sm text-label-sm uppercase">Views</span>
                  <span className="material-symbols-outlined text-[18px] text-secondary">
                    visibility
                  </span>
                </div>
                <div className="font-headline-lg text-headline-lg text-on-surface font-bold">
                  {summary.view_count ?? views.length}
                </div>
              </div>

              <div className="p-space-md rounded-lg bg-surface-container-low">
                <div className="flex items-center justify-between text-on-surface-variant mb-space-xs">
                  <span className="font-label-sm text-label-sm uppercase">Columns</span>
                  <span className="material-symbols-outlined text-[18px] text-tertiary">
                    view_column
                  </span>
                </div>
                <div className="font-headline-lg text-headline-lg text-on-surface font-bold">
                  {totalDiscoveredColumns}
                </div>
              </div>

              <div className="p-space-md rounded-lg bg-surface-container-low">
                <div className="flex items-center justify-between text-on-surface-variant mb-space-xs">
                  <span className="font-label-sm text-label-sm uppercase">FK Deps</span>
                  <span className="material-symbols-outlined text-[18px] text-primary">
                    link
                  </span>
                </div>
                <div className="font-headline-lg text-headline-lg text-on-surface font-bold">
                  {summary.foreign_key_count ?? foreignKeys.length}
                </div>
              </div>

              <div className="p-space-md rounded-lg bg-surface-container-low">
                <div className="flex items-center justify-between text-on-surface-variant mb-space-xs">
                  <span className="font-label-sm text-label-sm uppercase">View Refs</span>
                  <span className="material-symbols-outlined text-[18px] text-secondary">
                    account_tree
                  </span>
                </div>
                <div className="font-headline-lg text-headline-lg text-on-surface font-bold">
                  {summary.view_dependency_count ?? viewDependencies.length}
                </div>
              </div>
            </div>
          </div>

          {/* Discovered Database Objects Table */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
            <div className="p-space-xl flex flex-col md:flex-row md:items-center justify-between gap-space-md">
              <div>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Discovered Database Objects
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Tables and views discovered in schema{' '}
                  <code className="font-code-sm text-primary">{schemaData.schema_name}</code>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-space-sm">
                <div className="relative">
                  <span className="material-symbols-outlined text-[18px] text-outline absolute left-2.5 top-1/2 -translate-y-1/2">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter objects..."
                    className="pl-8 pr-3 py-1.5 rounded border border-outline-variant/60 bg-surface-container-lowest font-body-sm text-body-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="inline-flex rounded bg-surface-container-low p-0.5 font-label-sm text-label-sm">
                  {['ALL', 'TABLE', 'VIEW'].map((filterType) => (
                    <button
                      key={filterType}
                      type="button"
                      onClick={() => setTypeFilter(filterType)}
                      className={`px-space-sm py-1 rounded transition-colors ${
                        typeFilter === filterType
                          ? 'bg-primary text-on-primary font-semibold'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {filterType}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {discoveredObjects.length === 0 ? (
              <div className="px-space-xl pb-space-xl">
                <div className="py-space-xl text-center bg-surface-container-low/50 rounded-lg font-body-md text-body-md text-on-surface-variant">
                  No discovered objects match the current filter.
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                      <th className="py-space-sm px-space-lg font-medium">Schema</th>
                      <th className="py-space-sm px-space-md font-medium">Object Name</th>
                      <th className="py-space-sm px-space-md font-medium">Object Type</th>
                      <th className="py-space-sm px-space-md font-medium">Columns</th>
                      <th className="py-space-sm px-space-lg font-medium">
                        Constraints &amp; Dependencies
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container font-body-md text-body-md text-on-surface">
                    {discoveredObjects.map((obj) => {
                      const isView = obj.asset_type === 'VIEW';
                      return (
                        <tr
                          key={obj.asset_name}
                          className="hover:bg-surface-container-low/60 transition-colors"
                        >
                          <td className="py-space-md px-space-lg font-code-sm text-code-sm text-on-surface-variant">
                            {obj.schema_name}
                          </td>
                          <td className="py-space-md px-space-md">
                            <div className="flex items-center gap-space-xs font-code-md text-code-md font-semibold">
                              <span
                                className={`material-symbols-outlined text-[16px] ${
                                  isView ? 'text-secondary' : 'text-primary'
                                }`}
                              >
                                {isView ? 'visibility' : 'table_chart'}
                              </span>
                              <span>{obj.asset_name}</span>
                            </div>
                          </td>
                          <td className="py-space-md px-space-md">
                            <span
                              className={`px-space-xs py-0.5 rounded font-code-sm text-code-sm font-semibold ${
                                isView
                                  ? 'bg-secondary-fixed/40 text-on-secondary-fixed-variant'
                                  : 'bg-primary-fixed/40 text-primary'
                              }`}
                            >
                              {obj.asset_type}
                            </span>
                          </td>
                          <td className="py-space-md px-space-md font-code-md text-code-md">
                            {obj.column_count}
                          </td>
                          <td className="py-space-md px-space-lg font-code-sm text-code-sm text-on-surface-variant">
                            <div className="flex flex-wrap gap-space-xs">
                              {obj.pkCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                  PK: {obj.pkCount}
                                </span>
                              )}
                              {obj.fkCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-primary-fixed/40 text-primary">
                                  FK edges: {obj.fkCount}
                                </span>
                              )}
                              {obj.viewRefCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-secondary-fixed/40 text-secondary">
                                  View refs: {obj.viewRefCount}
                                </span>
                              )}
                              {obj.pkCount === 0 && obj.fkCount === 0 && obj.viewRefCount === 0 && (
                                <span>None</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Dependency Discovery */}
          <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm mb-space-lg">
              <div>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Discovered Dependencies
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Foreign key constraints and view references detected in{' '}
                  <code className="font-code-sm text-primary">{schemaData.schema_name}</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/lineage')}
                className="inline-flex items-center gap-space-xs px-space-sm py-space-xs rounded bg-surface-container-low text-primary font-label-md text-label-md hover:bg-surface-container transition-colors self-start sm:self-auto"
              >
                <span>View Data Lineage</span>
                <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </button>
            </div>

            {foreignKeys.length === 0 && viewDependencies.length === 0 ? (
              <div className="py-space-xl text-center bg-surface-container-low/50 rounded-lg font-body-md text-body-md text-on-surface-variant">
                No foreign key or view reference dependencies discovered in this schema.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
                {/* Foreign Keys */}
                <div className="flex flex-col gap-space-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-label-md text-label-md font-semibold text-on-surface">
                      Foreign Key Relationships ({foreignKeys.length})
                    </span>
                  </div>
                  <div className="flex flex-col gap-space-xs">
                    {foreignKeys.map((fk, index) => (
                      <div
                        key={`${fk.constraint_name}-${index}`}
                        className="p-space-sm rounded-lg bg-surface-container-low flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-space-xs">
                          <span className="font-code-sm text-code-sm text-primary font-semibold truncate">
                            {fk.constraint_name}
                          </span>
                          {fk.is_self_referencing && (
                            <span className="px-1.5 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed font-code-sm text-code-sm font-semibold">
                              SELF-REF
                            </span>
                          )}
                        </div>
                        <div className="font-code-sm text-code-sm text-on-surface flex flex-wrap items-center gap-1">
                          <span>
                            {fk.source_table}.{fk.source_column}
                          </span>
                          <span className="material-symbols-outlined text-[14px] text-outline">
                            arrow_forward
                          </span>
                          <span className="font-semibold">
                            {fk.target_table}.{fk.target_column}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* View References */}
                <div className="flex flex-col gap-space-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-label-md text-label-md font-semibold text-on-surface">
                      View References ({viewDependencies.length})
                    </span>
                  </div>
                  <div className="flex flex-col gap-space-xs">
                    {viewDependencies.map((vd, index) => (
                      <div
                        key={`${vd.source_asset}-${vd.target_view}-${index}`}
                        className="p-space-sm rounded-lg bg-surface-container-low flex items-center justify-between gap-space-sm"
                      >
                        <div className="font-code-sm text-code-sm text-on-surface flex flex-wrap items-center gap-1">
                          <span>{vd.source_asset}</span>
                          <span className="material-symbols-outlined text-[14px] text-secondary">
                            arrow_forward
                          </span>
                          <span className="font-semibold text-secondary">{vd.target_view}</span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-secondary-fixed/40 text-on-secondary-fixed-variant font-code-sm text-code-sm shrink-0">
                          VIEW_REFERENCE
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
