
import { useState } from 'react';
import {
  Database,
  Table2,
  Eye,
  Columns3,
  Search,
  KeyRound,
  Link2,
} from 'lucide-react';
import { MOCK_DEMO_COMPANY_SCHEMA } from '../services/mockCatalogData';

export default function Assets() {
  const schema = MOCK_DEMO_COMPANY_SCHEMA;
  const assets = [...schema.tables, ...schema.views];

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [selectedAsset, setSelectedAsset] = useState('customers');

  const totalColumns = assets.reduce(
    (total, asset) => total + asset.column_count,
    0
  );

  const filteredAssets = assets.filter((asset) => {
    const query = search.trim().toLowerCase();

    const matchesSearch =
      asset.asset_name.toLowerCase().includes(query) ||
      asset.columns.some((column) =>
        column.column_name.toLowerCase().includes(query)
      );

    const matchesFilter =
      filter === 'ALL' || asset.asset_type === filter;

    return matchesSearch && matchesFilter;
  });

  const selected =
    filteredAssets.find(
      (asset) => asset.asset_name === selectedAsset
    ) ?? filteredAssets[0];

  const stats = [
    { label: 'Total Assets', value: assets.length, icon: Database },
    { label: 'Tables', value: schema.tables.length, icon: Table2 },
    { label: 'Views', value: schema.views.length, icon: Eye },
    { label: 'Columns', value: totalColumns, icon: Columns3 },
  ];

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Assets Catalog
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Explore database tables, views and column-level metadata.
        </p>
      </div>

      {/* Schema information */}
      <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
        <Database size={18} />
        <span>
          Demo schema: <strong>{schema.schema_name}</strong>
        </span>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">
                  {stat.label}
                </span>

                <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
                  <Icon size={20} />
                </div>
              </div>

              <p className="mt-3 text-3xl font-semibold text-slate-900">
                {stat.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Search and filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />

          <input
            type="text"
            aria-label="Search assets"
            placeholder="Search tables, views or columns..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {[
            { label: 'All Assets', value: 'ALL' },
            { label: 'Tables', value: 'TABLE' },
            { label: 'Views', value: 'VIEW' },
          ].map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={`rounded-md px-3 py-2 text-sm font-medium ${
                filter === item.value
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Asset explorer */}
      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        {/* Asset list */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 p-4">
            <h2 className="font-semibold text-slate-900">
              Database Assets
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {filteredAssets.length} assets found
            </p>
          </div>

          <div className="space-y-1 p-2">
            {filteredAssets.map((asset) => (
              <button
                key={asset.asset_name}
                type="button"
                aria-pressed={
                  selected?.asset_name === asset.asset_name
                }
                onClick={() => setSelectedAsset(asset.asset_name)}
                className={`flex w-full items-center gap-3 rounded-lg p-3 text-left ${
                  selected?.asset_name === asset.asset_name
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {asset.asset_type === 'TABLE' ? (
                  <Table2 size={19} />
                ) : (
                  <Eye size={19} />
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {asset.asset_name}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    {asset.column_count} columns
                  </p>
                </div>

                <span className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-600">
                  {asset.asset_type}
                </span>
              </button>
            ))}

            {filteredAssets.length === 0 && (
              <p className="p-4 text-center text-sm text-slate-500">
                No matching assets found.
              </p>
            )}
          </div>
        </div>

        {/* Asset details */}
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white">
          {selected ? (
            <>
              <div className="border-b border-slate-200 p-5">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-blue-50 p-3 text-blue-600">
                    {selected.asset_type === 'TABLE' ? (
                      <Table2 size={22} />
                    ) : (
                      <Eye size={22} />
                    )}
                  </div>

                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {selected.asset_name}
                    </h2>

                    <p className="text-sm text-slate-500">
                      {schema.schema_name} · {selected.asset_type}
                    </p>
                  </div>
                </div>
              </div>

              {/* Column metadata */}
              <div className="p-5">
                <h3 className="mb-4 font-semibold text-slate-900">
                  Column Metadata
                </h3>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="p-3 font-medium">#</th>
                        <th className="p-3 font-medium">Column</th>
                        <th className="p-3 font-medium">Data Type</th>
                        <th className="p-3 font-medium">Nullable</th>
                        <th className="p-3 font-medium">Key</th>
                      </tr>
                    </thead>

                    <tbody>
                      {selected.columns.map((column) => (
                        <tr
                          key={column.column_name}
                          className="border-b border-slate-100 hover:bg-slate-50"
                        >
                          <td className="p-3 text-slate-500">
                            {column.ordinal_position}
                          </td>

                          <td className="p-3 font-medium text-slate-900">
                            {column.column_name}
                          </td>

                          <td className="whitespace-nowrap p-3 font-mono text-xs text-blue-700">
                            {column.data_type}
                          </td>

                          <td className="p-3 text-slate-600">
                            {column.is_nullable ? 'Yes' : 'No'}
                          </td>

                          <td className="p-3">
                            <div className="flex flex-wrap gap-1">
                              {column.is_primary_key && (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-700">
                                  <KeyRound size={12} />
                                  PK
                                </span>
                              )}

                              {column.is_foreign_key && (
                                <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-1 text-xs text-blue-700">
                                  <Link2 size={12} />
                                  FK
                                </span>
                              )}

                              {!column.is_primary_key &&
                                !column.is_foreign_key && (
                                  <span className="text-slate-400">
                                    —
                                  </span>
                                )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Dependencies */}
              <div className="border-t border-slate-200 p-5">
                <h3 className="mb-4 font-semibold text-slate-900">
                  Dependencies
                </h3>

                <div className="space-y-2">
                  {schema.foreign_keys
                    .filter(
                      (key) =>
                        key.source_table === selected.asset_name ||
                        key.target_table === selected.asset_name
                    )
                    .map((key) => (
                      <div
                        key={key.constraint_name}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700"
                      >
                        <span className="mb-1 block text-xs font-medium text-blue-600">
                          Foreign Key
                        </span>

                        {key.source_table}.{key.source_column}
                        {' → '}
                        {key.target_table}.{key.target_column}
                      </div>
                    ))}

                  {schema.view_dependencies
                    .filter(
                      (dependency) =>
                        dependency.source_asset === selected.asset_name ||
                        dependency.target_view === selected.asset_name
                    )
                    .map((dependency) => (
                      <div
                        key={`${dependency.source_asset}-${dependency.target_view}`}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700"
                      >
                        <span className="mb-1 block text-xs font-medium text-blue-600">
                          View Dependency
                        </span>

                        {dependency.source_asset}
                        {' → '}
                        {dependency.target_view}
                      </div>
                    ))}

                  {!schema.foreign_keys.some(
                    (key) =>
                      key.source_table === selected.asset_name ||
                      key.target_table === selected.asset_name
                  ) &&
                    !schema.view_dependencies.some(
                      (dependency) =>
                        dependency.source_asset === selected.asset_name ||
                        dependency.target_view === selected.asset_name
                    ) && (
                      <p className="text-sm text-slate-500">
                        No dependencies found.
                      </p>
                    )}
                </div>
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-sm text-slate-500">
              No assets match your search or filter.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
