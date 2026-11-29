import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Database,
  Eye,
  GitBranch,
  RotateCcw,
  Search,
  ServerOff,
  Table2,
  X,
} from 'lucide-react';
import LineageGraph from '../components/LineageGraph';
import AssetDetailsPanel from '../components/lineage/AssetDetailsPanel';
import { useConnection } from '../context/ConnectionContext';
import {
  MOCK_DEMO_COMPANY_SCHEMA,
  MOCK_PUBLIC_EMPTY_SCHEMA,
} from '../services/mockCatalogData';
import {
  buildLineageEdges,
  traverseLineage,
} from '../utils/lineageTraversal';

export default function Lineage() {
  const { connectionPhase, config, setTargetSchema } = useConnection();

  // Active catalog schema based on connection context
  const schema = useMemo(() => {
    if (config.schema === 'public') {
      return MOCK_PUBLIC_EMPTY_SCHEMA;
    }
    return MOCK_DEMO_COMPANY_SCHEMA;
  }, [config.schema]);

  const allAssets = useMemo(
    () => [...schema.tables, ...schema.views],
    [schema]
  );

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'TABLE' | 'VIEW'>('ALL');
  const [selectedAsset, setSelectedAsset] = useState<string | null>('orders');

  // Build edges & compute traversal
  const graphEdges = useMemo(() => buildLineageEdges(schema), [schema]);

  const traversal = useMemo(
    () => traverseLineage(selectedAsset, graphEdges),
    [selectedAsset, graphEdges]
  );

  const selectedAssetItem = useMemo(
    () => allAssets.find((a) => a.asset_name === selectedAsset) ?? null,
    [allAssets, selectedAsset]
  );

  const stats = [
    {
      label: 'Total Assets',
      value: schema.tables.length + schema.views.length,
      icon: Database,
    },
    {
      label: 'Tables',
      value: schema.tables.length,
      icon: Table2,
    },
    {
      label: 'Views',
      value: schema.views.length,
      icon: Eye,
    },
    {
      label: 'Dependencies',
      value: schema.foreign_keys.length + schema.view_dependencies.length,
      icon: GitBranch,
    },
  ];

  const isConnected = connectionPhase === 'connected';
  const isEmptySchema = allAssets.length === 0;

  return (
    <div className="space-y-6">
      {/* Page Heading & Context */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Lineage Explorer
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Interactive multi-level database dependency tracing and impact analysis for{' '}
            <span className="font-mono font-medium text-blue-700">{schema.schema_name}</span>.
          </p>
        </div>

        {/* Demo Schema Badge & Reset */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-800">
            <Database className="h-4 w-4 text-blue-600" />
            <span>
              Target Schema: <strong>{schema.schema_name}</strong> (Simulated)
            </span>
          </div>

          {selectedAsset && (
            <button
              type="button"
              onClick={() => setSelectedAsset(null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
              <span>Reset Focus</span>
            </button>
          )}
        </div>
      </div>

      {/* Disconnected State Alert */}
      {!isConnected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
          <div className="flex items-center gap-2.5">
            <ServerOff className="h-4 w-4 text-slate-400" />
            <span>
              <strong>Simulated Session Disconnected:</strong> Lineage explorer is displaying
              cached offline metadata. Connect to PostgreSQL to enable live catalog discovery.
            </span>
          </div>
          <Link
            to="/connection"
            className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700"
          >
            <span>Connect Database</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Empty Schema Notice (e.g. public schema) */}
      {isEmptySchema && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <Database className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            No Tables or Views in Schema "{schema.schema_name}"
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            This schema currently has 0 cataloged assets. Switch to the demo enterprise schema
            to inspect tables, views, and relationships.
          </p>
          <button
            type="button"
            onClick={() => setTargetSchema('demo_company')}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-blue-700"
          >
            <Database className="h-3.5 w-3.5" />
            <span>Switch to demo_company</span>
          </button>
        </div>
      )}

      {!isEmptySchema && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500 uppercase">
                      {stat.label}
                    </span>
                    <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
                    {stat.value}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            {/* Search Input */}
            <div className="relative min-w-[240px] flex-1 sm:max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search database tables, views or columns..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search database assets"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filter Buttons */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
              {(
                [
                  { label: `All (${allAssets.length})`, value: 'ALL' },
                  { label: `Tables (${schema.tables.length})`, value: 'TABLE' },
                  { label: `Views (${schema.views.length})`, value: 'VIEW' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setFilterType(tab.value)}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    filterType === tab.value
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Graph Canvas and Details Panel Layout */}
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
            {/* Left: React Flow Graph */}
            <div className="min-w-0">
              <LineageGraph
                schema={schema}
                selectedAsset={selectedAsset}
                traversal={traversal}
                filterType={filterType}
                searchQuery={searchQuery}
                onSelectAsset={(assetName) => setSelectedAsset(assetName)}
                onClearSelection={() => setSelectedAsset(null)}
              />
            </div>

            {/* Right: Selected Asset Details Panel */}
            <div>
              <AssetDetailsPanel
                selectedAsset={selectedAssetItem}
                schema={schema}
                traversal={traversal}
                onSelectAsset={(assetName) => setSelectedAsset(assetName)}
                onClearSelection={() => setSelectedAsset(null)}
              />
            </div>
          </div>

          {/* Dependency Information Lists */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-semibold text-slate-900">
                  Foreign Key Relationships ({schema.foreign_keys.length})
                </h3>
                <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                  Schema Integrity
                </span>
              </div>
              <div className="mt-3.5 space-y-2.5">
                {schema.foreign_keys.map((key) => (
                  <div
                    key={key.constraint_name}
                    onClick={() => setSelectedAsset(key.source_table)}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 p-3 transition hover:border-blue-400 hover:bg-blue-50/30"
                  >
                    <p className="font-mono text-xs font-semibold text-blue-700">
                      {key.source_table} → {key.target_table}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-600">
                      {key.source_column} = {key.target_column} ({key.constraint_name})
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-semibold text-slate-900">
                  View Dependencies ({schema.view_dependencies.length})
                </h3>
                <span className="rounded bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                  Derived Analytics
                </span>
              </div>
              <div className="mt-3.5 space-y-2.5">
                {schema.view_dependencies.map((dependency) => (
                  <div
                    key={`${dependency.source_asset}-${dependency.target_view}`}
                    onClick={() => setSelectedAsset(dependency.source_asset)}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 p-3 transition hover:border-green-400 hover:bg-green-50/30"
                  >
                    <p className="font-mono text-xs font-semibold text-green-700">
                      {dependency.source_asset} → {dependency.target_view}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Source dependency referenced in view query definition
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
