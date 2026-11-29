import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAssets, getAssetById } from '../services/api';

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function criticalityStyle(crit) {
  switch ((crit || '').toUpperCase()) {
    case 'HIGH':
      return 'bg-rose-50 text-rose-700 border border-rose-200';
    case 'LOW':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    case 'MEDIUM':
    default:
      return 'bg-amber-50 text-amber-700 border border-amber-200';
  }
}

function isView(asset) {
  return (asset?.asset_type || '').toUpperCase() === 'VIEW';
}

function AssetListSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="p-3.5 rounded-xl bg-white border border-slate-200/80 shadow-xs animate-pulse">
          <div className="flex items-center justify-between mb-2">
            <div className="h-4 w-28 bg-slate-100 rounded" />
            <div className="h-4 w-12 bg-slate-100 rounded" />
          </div>
          <div className="h-3 w-20 bg-slate-100 rounded" />
        </div>
      ))}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-4 animate-pulse">
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs h-36" />
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs h-64" />
    </div>
  );
}

function AssetListItem({ asset, selected, onClick }) {
  const isViewAsset = isView(asset);

  return (
    <div
      onClick={onClick}
      className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col gap-2 ${
        selected
          ? 'bg-blue-50/70 border-blue-300 ring-1 ring-blue-300 shadow-xs'
          : 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`material-symbols-outlined text-[18px] shrink-0 ${
              isViewAsset ? 'text-emerald-600' : 'text-blue-600'
            }`}
          >
            {isViewAsset ? 'visibility' : 'table_chart'}
          </span>
          <span className="font-mono text-xs font-semibold text-slate-900 truncate">
            {asset.asset_name}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-medium uppercase ${
              isViewAsset
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-blue-50 text-blue-700 border border-blue-200'
            }`}
          >
            {asset.asset_type}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-medium ${criticalityStyle(
              asset.criticality
            )}`}
          >
            {asset.criticality}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
        <span>{asset.column_count} columns</span>
        <span>{asset.schema_name}</span>
      </div>
    </div>
  );
}

function ColumnRow({ col, idx }) {
  const isPK = col.is_primary_key;
  const isFK = col.is_foreign_key;
  const isUniq = col.is_unique;
  const isNull = col.is_nullable;
  const even = idx % 2 === 1;

  const displayType = col.data_type || col.udt_name || '—';
  const fkTargetTable = col.referenced_table || col.fk_target_table;
  const fkTargetColumn = col.referenced_column || col.fk_target_column;

  function copyDDL() {
    const ddl = `${col.column_name} ${displayType.toUpperCase()}${isNull ? '' : ' NOT NULL'}${col.column_default ? ` DEFAULT ${col.column_default}` : ''}`;
    navigator.clipboard?.writeText(ddl).catch(() => {});
  }

  return (
    <tr className={`hover:bg-slate-50/80 transition-colors group ${even ? 'bg-slate-50/30' : ''}`}>
      <td className={`py-3 px-4 font-mono text-xs font-medium ${isPK ? 'text-blue-700 font-semibold' : 'text-slate-800'}`}>
        <div className="flex items-center gap-1.5">
          {isPK ? (
            <span className="material-symbols-outlined text-amber-500 text-[15px]">key</span>
          ) : isFK ? (
            <span className="material-symbols-outlined text-blue-500 text-[15px]">link</span>
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
          )}
          <span>{col.column_name}</span>
        </div>
      </td>

      <td className="py-3 px-3 font-mono text-xs text-slate-600">
        {displayType}
      </td>

      <td className="py-3 px-3">
        {isNull ? (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
            NULL
          </span>
        ) : (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
            NOT NULL
          </span>
        )}
      </td>

      <td className="py-3 px-3">
        <div className="flex items-center gap-1">
          {isPK && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
              PK
            </span>
          )}
          {isFK && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-bold">
              FK
            </span>
          )}
          {isUniq && !isPK && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
              UNIQUE
            </span>
          )}
          {!isPK && !isFK && !isUniq && <span className="text-slate-300 text-xs">—</span>}
        </div>
      </td>

      <td className="py-3 px-3 font-mono text-xs text-slate-500 max-w-[160px] truncate">
        {isFK && fkTargetTable ? (
          <span className="text-blue-700 bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded text-[11px] truncate inline-block" title={`${fkTargetTable}.${fkTargetColumn}`}>
            → {fkTargetTable}.{fkTargetColumn}
          </span>
        ) : col.column_default ? (
          <span className="text-slate-600 text-[11px] truncate inline-block" title={col.column_default}>
            {col.column_default}
          </span>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </td>

      <td className="py-3 px-4 text-right">
        <button
          className="text-slate-400 hover:text-blue-600 transition-colors p-1 opacity-0 group-hover:opacity-100 cursor-pointer"
          title="Copy column DDL"
          onClick={copyDDL}
        >
          <span className="material-symbols-outlined text-[15px]">content_copy</span>
        </button>
      </td>
    </tr>
  );
}

export default function Assets() {
  const navigate = useNavigate();

  const [assets, setAssets]               = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError]     = useState(null);
  const [listMeta, setListMeta]           = useState({ total: 0, tables: 0, views: 0, totalColumns: 0 });

  const [searchQuery, setSearchQuery]     = useState('');
  const [typeFilter, setTypeFilter]       = useState('all');
  const [critFilter, setCritFilter]       = useState('all');

  const [selectedId, setSelectedId]       = useState(null);
  const [detail, setDetail]               = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError]     = useState(null);

  const detailReqId = useRef(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setAssetsLoading(true);
    setAssetsError(null);

    getAssets()
      .then((data) => {
        const list = data?.assets ?? [];
        setAssets(list);

        const tables = list.filter((a) => a.asset_type?.toUpperCase() === 'TABLE').length;
        const views  = list.filter((a) => a.asset_type?.toUpperCase() === 'VIEW').length;
        const totalCols = list.reduce((acc, a) => acc + (a.column_count ?? 0), 0);
        setListMeta({ total: list.length, tables, views, totalColumns: totalCols });

        if (list.length > 0 && selectedId === null) {
          setSelectedId(list[0].asset_id);
        }
      })
      .catch((err) => {
        setAssetsError(err.message || 'Failed to load assets.');
      })
      .finally(() => setAssetsLoading(false));
  }, []);

  useEffect(() => {
    if (selectedId === null) return;

    const reqId = ++detailReqId.current;
    setDetailLoading(true);
    setDetailError(null);
    setDetail(null);

    getAssetById(selectedId)
      .then((data) => {
        if (reqId !== detailReqId.current) return;
        const asset   = data?.asset ?? null;
        const columns = data?.columns ?? data?.asset?.columns ?? [];
        setDetail({ asset, columns });
      })
      .catch((err) => {
        if (reqId !== detailReqId.current) return;
        setDetailError(err.message || 'Failed to load asset details.');
      })
      .finally(() => {
        if (reqId === detailReqId.current) setDetailLoading(false);
      });
  }, [selectedId]);

  const filtered = assets.filter((a) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q || a.asset_name.toLowerCase().includes(q) || a.schema_name?.toLowerCase().includes(q);
    const matchesType = typeFilter === 'all' || a.asset_type?.toUpperCase() === typeFilter;
    const matchesCrit = critFilter === 'all' || a.criticality?.toUpperCase() === critFilter.toUpperCase();
    return matchesSearch && matchesType && matchesCrit;
  });

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setAssetsError(null);
    getAssets()
      .then((data) => {
        const list = data?.assets ?? [];
        setAssets(list);
        const tables = list.filter((a) => a.asset_type?.toUpperCase() === 'TABLE').length;
        const views  = list.filter((a) => a.asset_type?.toUpperCase() === 'VIEW').length;
        const totalCols = list.reduce((acc, a) => acc + (a.column_count ?? 0), 0);
        setListMeta({ total: list.length, tables, views, totalColumns: totalCols });
      })
      .catch((err) => setAssetsError(err.message || 'Refresh failed.'))
      .finally(() => setRefreshing(false));
  }, []);

  const detailAsset   = detail?.asset ?? null;
  const detailColumns = detail?.columns ?? [];
  const detailView    = detailAsset ? isView(detailAsset) : false;

  return (
    <div className="flex flex-col w-full gap-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Asset Catalog
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            PostgreSQL tables, views, schema definitions, and column constraints cataloged in DataTrace.
          </p>
        </div>

        {/* Top KPI Chips */}
        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono shadow-xs flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-600" />
            <span className="text-slate-600">{listMeta.total} Objects</span>
          </div>
          <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono shadow-xs flex items-center gap-1.5">
            <span className="text-slate-600">{listMeta.tables} Tables</span>
          </div>
          <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono shadow-xs flex items-center gap-1.5">
            <span className="text-slate-600">{listMeta.views} View</span>
          </div>
          <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono shadow-xs flex items-center gap-1.5">
            <span className="text-slate-600">{listMeta.totalColumns} Columns</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">
              search
            </span>
            <input
              type="text"
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 rounded-lg focus:outline-none focus:border-blue-500"
              placeholder="Search table or column..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium shrink-0">
            {[
              { label: `All (${listMeta.total})`, value: 'all' },
              { label: `Tables (${listMeta.tables})`, value: 'TABLE' },
              { label: `Views (${listMeta.views})`, value: 'VIEW' },
            ].map(({ label, value }) => (
              <button
                key={value}
                type="button"
                className={`px-3 py-1 rounded-md transition-colors ${
                  typeFilter === value
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setTypeFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
          <select
            className="px-2.5 py-1.5 bg-white border border-slate-200 text-xs text-slate-700 rounded-lg focus:outline-none cursor-pointer"
            value={critFilter}
            onChange={(e) => setCritFilter(e.target.value)}
          >
            <option value="all">All Criticalities</option>
            <option value="HIGH">High Criticality</option>
            <option value="MEDIUM">Medium Criticality</option>
            <option value="LOW">Low Criticality</option>
          </select>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors shadow-xs"
            title="Refresh assets"
          >
            <span className={`material-symbols-outlined text-[18px] ${refreshing ? 'animate-spin' : ''}`}>
              refresh
            </span>
          </button>
        </div>
      </div>

      {/* Error alert */}
      {assetsError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-700 flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{assetsError}</span>
        </div>
      )}

      {/* Master-Detail Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Pane: Asset List (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-2">
          <div className="text-[11px] font-mono uppercase font-semibold text-slate-400 px-1 tracking-wider">
            Discovered Tables &amp; Views ({filtered.length})
          </div>

          {assetsLoading ? (
            <AssetListSkeleton />
          ) : filtered.length === 0 ? (
            <div className="p-8 bg-white border border-slate-200/80 rounded-xl text-center text-xs text-slate-400">
              No matching assets found.
            </div>
          ) : (
            filtered.map((asset) => (
              <AssetListItem
                key={asset.asset_id}
                asset={asset}
                selected={selectedId === asset.asset_id}
                onClick={() => setSelectedId(asset.asset_id)}
              />
            ))
          )}
        </div>

        {/* Right Pane: Selected Detail (8 cols) */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          {detailLoading && <DetailSkeleton />}

          {!detailLoading && detailError && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-700 flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">error</span>
              <span>{detailError}</span>
            </div>
          )}

          {!detailLoading && !detailError && detailAsset && (
            <>
              {/* Asset Header Card */}
              <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      detailView
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-blue-50 text-blue-700 border border-blue-200'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[24px]">
                      {detailView ? 'visibility' : 'table_chart'}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-900 font-mono">
                        {detailAsset.asset_name}
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium uppercase ${
                          detailView
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}
                      >
                        {detailAsset.asset_type}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium ${criticalityStyle(detailAsset.criticality)}`}>
                        {detailAsset.criticality}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">
                      Schema: <span className="font-semibold text-slate-700">{detailAsset.schema_name}</span> • Discovered: {fmtDate(detailAsset.discovered_at)}
                    </div>
                  </div>
                </div>

                {/* Quick deep-link actions */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate(`/lineage?id=${detailAsset.asset_id}`)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors shadow-xs"
                  >
                    <span className="material-symbols-outlined text-[16px]">account_tree</span>
                    <span>View Lineage</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate(`/simulator?assetId=${detailAsset.asset_id}`)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors shadow-xs"
                  >
                    <span className="material-symbols-outlined text-[16px]">bolt</span>
                    <span>Simulate Change</span>
                  </button>
                </div>
              </div>

              {/* View Definition Preview (if VIEW) */}
              {detailView && detailAsset.view_definition && (
                <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs">
                  <div className="text-xs font-mono font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-emerald-600">code</span>
                    <span>View SQL Definition</span>
                  </div>
                  <pre className="text-xs font-mono bg-slate-50 p-3 rounded-lg border border-slate-200 text-slate-800 overflow-x-auto whitespace-pre-wrap">
                    {detailAsset.view_definition}
                  </pre>
                </div>
              )}

              {/* Columns Metadata Table Card */}
              <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Column Schema Definition ({detailColumns.length})
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Types, primary keys, foreign constraints, and defaults
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-500 font-mono text-[11px] uppercase tracking-wider border-b border-slate-100">
                        <th className="py-2.5 px-4 font-semibold">Column Name</th>
                        <th className="py-2.5 px-3 font-semibold">Data Type</th>
                        <th className="py-2.5 px-3 font-semibold">Nullability</th>
                        <th className="py-2.5 px-3 font-semibold">Constraints</th>
                        <th className="py-2.5 px-3 font-semibold">Default / Target</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Copy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailColumns.map((col, idx) => (
                        <ColumnRow key={col.column_id || col.column_name} col={col} idx={idx} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
