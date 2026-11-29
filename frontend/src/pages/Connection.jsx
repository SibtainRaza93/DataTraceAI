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
    <div className="flex flex-col gap-6 animate-pulse">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs h-64" />
        <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs h-64" />
      </div>
      <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs h-40" />
      <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs h-72" />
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
      loadSchema(selectedSchema);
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
    <div className="flex flex-col w-full gap-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Database Connection &amp; Discovery
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Inspect dual PostgreSQL database pools, discover live schema objects, and synchronize metadata safely.
          </p>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 text-xs shadow-xs">
            <span className="text-slate-400 font-mono uppercase text-[11px] font-semibold">
              Schema:
            </span>
            <select
              value={selectedSchema}
              onChange={(e) => setSelectedSchema(e.target.value)}
              disabled={schemaLoading || syncing}
              className="font-mono text-slate-800 bg-transparent focus:outline-none cursor-pointer"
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition-colors shadow-xs disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[16px] text-slate-500 ${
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition-colors shadow-xs disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[16px] text-slate-500 ${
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
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors shadow-xs disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[16px] ${
                syncing ? 'animate-spin' : ''
              }`}
            >
              sync
            </span>
            <span>{syncing ? 'Synchronizing...' : 'Sync Metadata'}</span>
          </button>
        </div>
      </div>

      {/* Security Safeguard Banner */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">shield</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                Least-Privilege Read-Only Architecture
              </span>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                {targetDb?.read_only_safeguard || 'READ ONLY ROLE'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Target database inspection executes strictly with reader credentials via PostgreSQL{' '}
              <code className="font-mono bg-slate-100 px-1 py-0.5 rounded text-slate-800 border border-slate-200">
                information_schema
              </code>{' '}
              and{' '}
              <code className="font-mono bg-slate-100 px-1 py-0.5 rounded text-slate-800 border border-slate-200">
                pg_catalog
              </code>
              . Target data is never modified.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs font-mono text-slate-500">
          <span className="px-2.5 py-1 rounded bg-slate-50 border border-slate-200">
            Role: datatrace_reader
          </span>
          <span className="px-2.5 py-1 rounded bg-slate-50 border border-slate-200">
            Zero Target Writes
          </span>
        </div>
      </div>

      {/* Sync Success Feedback */}
      {syncResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-emerald-600 text-[22px]">check_circle</span>
            <div>
              <div className="text-sm font-semibold text-emerald-900">
                Metadata Synchronization Successful
              </div>
              <div className="text-xs text-emerald-700 mt-0.5">
                Cataloged {syncResult.asset_count} assets ({syncResult.table_count} tables, {syncResult.view_count} views), {syncResult.column_count} columns, and {syncResult.dependency_count} dependencies at {formatTimestamp(syncResult.synced_at)}.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/assets')}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors shrink-0 self-start sm:self-auto"
          >
            View Asset Catalog
          </button>
        </div>
      )}

      {/* Sync Error Feedback */}
      {syncError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-rose-600 text-[20px]">error</span>
            <div className="text-xs text-rose-700 font-medium">{syncError}</div>
          </div>
          <button
            type="button"
            onClick={handleSyncMetadata}
            className="px-3 py-1 bg-rose-600 text-white text-xs rounded-lg font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {/* Initial Skeleton */}
      {statusLoading && !statusData && <ConnectionSkeleton />}

      {/* Dual Database Pool Cards */}
      {statusData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: App Database */}
          <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">database</span>
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Application Database
                    </h2>
                    <p className="text-xs text-slate-500">
                      Internal metadata, lineage DAG &amp; simulation history
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  CONNECTED
                </span>
              </div>

              <div className="divide-y divide-slate-100 text-xs mt-3">
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500 font-medium">Database Name</span>
                  <span className="font-mono font-semibold text-blue-600">{appDb?.database || 'datatrace_db'}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500 font-medium">Connecting Role</span>
                  <span className="font-mono font-medium text-slate-800">{appDb?.username || 'datatrace_app'}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500 font-medium">Repository Status</span>
                  <span className="font-mono text-slate-700">
                    Ready ({appDb?.found_tables?.length ?? 8}/{appDb?.expected_tables_count ?? 8} tables)
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500 font-medium">Access Mode</span>
                  <span className="font-mono text-slate-700">Read / Write (Atomic Transactions)</span>
                </div>
              </div>
            </div>

            <div className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200/60 text-xs text-slate-500">
              Stores discovered schema catalogs, dependency edges, risk assessments, and audit trails.
            </div>
          </div>

          {/* Card 2: Target Database */}
          <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">manage_search</span>
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Target Database
                    </h2>
                    <p className="text-xs text-slate-500">
                      Live monitored database for schema inspection
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[11px] font-mono text-slate-500 bg-slate-100 border border-slate-200">
                    Read-Only
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    CONNECTED
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs mt-3">
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500 font-medium">Database Name</span>
                  <span className="font-mono font-semibold text-emerald-700">{targetDb?.database || statusData?.database || 'ecommerce_db'}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500 font-medium">PostgreSQL Version</span>
                  <span className="font-mono text-slate-800">{statusData?.postgres_version ? statusData.postgres_version.split(' ')[0] + ' ' + statusData.postgres_version.split(' ')[1] : 'PostgreSQL 16'}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500 font-medium">Reader Role</span>
                  <span className="font-mono font-medium text-slate-800">{targetDb?.username || statusData?.username || 'datatrace_reader'}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500 font-medium">Available Schemas</span>
                  <span className="font-mono text-slate-700">{availableSchemas.join(', ')}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200/60 text-xs text-slate-500 flex items-center justify-between">
              <span>Safeguard: {targetDb?.read_only_safeguard || 'BEGIN READ ONLY'}</span>
              <span className="font-mono text-[11px] text-slate-400">Pool: targetPool</span>
            </div>
          </div>
        </div>
      )}

      {/* Discovered Schema Overview & Table */}
      {schemaData && (
        <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
          {/* Header & Controls */}
          <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Discovered Database Objects
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tables, views, and relationships cataloged in schema{' '}
                <code className="font-mono font-medium text-blue-600 bg-blue-50 px-1 py-0.5 rounded">{schemaData.schema_name}</code>
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative">
                <span className="material-symbols-outlined text-[16px] text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter objects..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-blue-500 w-44"
                />
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
                {['ALL', 'TABLE', 'VIEW'].map((filterType) => (
                  <button
                    key={filterType}
                    type="button"
                    onClick={() => setTypeFilter(filterType)}
                    className={`px-3 py-1 rounded-md transition-colors ${
                      typeFilter === filterType
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {filterType}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 divide-x divide-slate-100 border-b border-slate-100 bg-slate-50/50 text-center py-3 text-xs">
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">Tables</span>
              <span className="font-mono font-bold text-slate-900 text-sm">{summary.table_count ?? tables.length}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">Views</span>
              <span className="font-mono font-bold text-slate-900 text-sm">{summary.view_count ?? views.length}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">Columns</span>
              <span className="font-mono font-bold text-slate-900 text-sm">{totalDiscoveredColumns}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">FK Dependencies</span>
              <span className="font-mono font-bold text-slate-900 text-sm">{summary.foreign_key_count ?? foreignKeys.length}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">View References</span>
              <span className="font-mono font-bold text-slate-900 text-sm">{summary.view_dependency_count ?? viewDependencies.length}</span>
            </div>
          </div>

          {/* Discovered Objects Table */}
          {discoveredObjects.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              No discovered objects match current search.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 font-mono text-[11px] uppercase tracking-wider border-b border-slate-100">
                    <th className="py-3 px-5 font-semibold">Schema</th>
                    <th className="py-3 px-4 font-semibold">Object Name</th>
                    <th className="py-3 px-4 font-semibold">Type</th>
                    <th className="py-3 px-4 font-semibold">Columns</th>
                    <th className="py-3 px-5 font-semibold">Foreign Keys &amp; References</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {discoveredObjects.map((obj) => {
                    const isViewObj = obj.asset_type === 'VIEW';
                    return (
                      <tr key={obj.asset_name} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-5 font-mono text-slate-400">{obj.schema_name}</td>
                        <td className="py-3 px-4">
                          <span className="font-mono font-medium text-slate-900 flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[16px] text-slate-400">
                              {isViewObj ? 'visibility' : 'table_chart'}
                            </span>
                            {obj.asset_name}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium uppercase ${
                              isViewObj
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {obj.asset_type}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono">{obj.column_count} cols</td>
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-2">
                            {obj.pkCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                {obj.pkCount} PK
                              </span>
                            )}
                            {obj.fkCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-slate-100 text-slate-700 border border-slate-200">
                                {obj.fkCount} FK deps
                              </span>
                            )}
                            {obj.viewRefCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {obj.viewRefCount} View refs
                              </span>
                            )}
                            {obj.pkCount === 0 && obj.fkCount === 0 && obj.viewRefCount === 0 && (
                              <span className="text-slate-400 text-[11px]">—</span>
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
      )}
    </div>
  );
}
