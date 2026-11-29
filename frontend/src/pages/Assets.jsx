import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAssets, getAssetById } from '../services/api';

// ─── Utility helpers ──────────────────────────────────────────────────────────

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
    case 'HIGH':   return 'bg-error-container text-on-error-container';
    case 'LOW':    return 'bg-secondary/15 text-secondary';
    case 'MEDIUM':
    default:       return 'bg-surface-container-high text-tertiary';
  }
}

function criticalityDot(crit) {
  switch ((crit || '').toUpperCase()) {
    case 'HIGH':   return 'bg-error';
    case 'LOW':    return 'bg-secondary';
    case 'MEDIUM':
    default:       return 'bg-tertiary';
  }
}

function criticalityText(crit) {
  switch ((crit || '').toUpperCase()) {
    case 'HIGH':   return 'text-error';
    case 'LOW':    return 'text-secondary';
    case 'MEDIUM':
    default:       return 'text-tertiary';
  }
}

function isView(asset) {
  return (asset?.asset_type || '').toUpperCase() === 'VIEW';
}

// ─── Skeleton loaders ─────────────────────────────────────────────────────────

function AssetListSkeleton() {
  return (
    <div className="flex flex-col gap-space-xs">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="p-space-md rounded-xl bg-surface-container-lowest shadow-sm animate-pulse">
          <div className="flex items-start justify-between gap-space-sm mb-space-2xs">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="w-8 h-8 rounded-lg bg-surface-container shrink-0" />
              <div className="flex flex-col gap-1 min-w-0">
                <div className="h-3 w-28 bg-surface-container rounded" />
                <div className="h-2 w-20 bg-surface-container-low rounded" />
              </div>
            </div>
            <div className="flex gap-1">
              <div className="h-5 w-10 rounded bg-surface-container" />
              <div className="h-5 w-12 rounded bg-surface-container" />
            </div>
          </div>
          <div className="flex items-center justify-between pt-space-xs">
            <div className="h-3 w-24 bg-surface-container rounded" />
            <div className="h-3 w-16 bg-surface-container rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-space-lg animate-pulse">
      {/* Top banner */}
      <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg">
        <div className="flex items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-md">
            <div className="w-12 h-12 rounded-xl bg-surface-container shrink-0" />
            <div className="flex flex-col gap-2">
              <div className="h-5 w-36 bg-surface-container rounded" />
              <div className="h-3 w-24 bg-surface-container-low rounded" />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="h-9 w-36 rounded-lg bg-surface-container" />
            <div className="h-9 w-40 rounded-lg bg-surface-container" />
          </div>
        </div>
        <div className="grid grid-cols-5 gap-space-md bg-surface-container-low/70 p-space-md rounded-lg">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex flex-col gap-1">
              <div className="h-2 w-12 bg-surface-container rounded" />
              <div className="h-3 w-20 bg-surface-container rounded" />
            </div>
          ))}
        </div>
      </div>
      {/* Column table skeleton */}
      <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-md">
        <div className="h-5 w-48 bg-surface-container rounded" />
        <div className="flex flex-col divide-y divide-outline-variant/20">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="py-space-sm flex gap-space-md">
              <div className="h-3 w-28 bg-surface-container rounded" />
              <div className="h-3 w-20 bg-surface-container-low rounded" />
              <div className="h-3 w-14 bg-surface-container rounded" />
              <div className="h-3 w-10 bg-surface-container-low rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Asset list item ──────────────────────────────────────────────────────────

function AssetListItem({ asset, selected, onClick }) {
  const view = isView(asset);
  const pkCol = asset._pkCol; // injected by parent after detail fetch (best-effort)
  const fkCols = asset._fkCols || [];

  return (
    <div
      className={`cursor-pointer p-space-md rounded-xl bg-surface-container-lowest shadow-sm transition-all
        ${selected
          ? 'ring-2 ring-primary bg-primary/5 shadow-md'
          : 'hover:bg-surface-container-low'
        }`}
      onClick={onClick}
    >
      {/* Row 1: icon + name + badges */}
      <div className="flex items-start justify-between gap-space-sm mb-space-2xs">
        <div className="flex items-center gap-space-sm min-w-0">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0
            ${selected
              ? (view ? 'bg-secondary/15 text-secondary' : 'bg-primary text-on-primary')
              : (view ? 'bg-secondary/15 text-secondary' : 'bg-surface-container-high text-on-surface-variant')
            }`}>
            <span className="material-symbols-outlined text-[18px]">
              {view ? 'view_quilt' : 'table_rows'}
            </span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className={`font-code-md text-code-md font-semibold truncate ${selected ? 'text-primary' : 'text-on-surface'}`}>
              {asset.asset_name}
            </span>
            <span className="font-body-sm text-body-sm text-tertiary truncate">
              {asset.schema_name} • {asset.column_count ?? '—'} columns
            </span>
          </div>
        </div>
        <div className="flex items-center gap-space-2xs shrink-0">
          <span className={`font-code-sm text-code-sm px-space-xs py-space-2xs rounded font-semibold ${criticalityStyle(asset.criticality)}`}>
            {asset.criticality ? asset.criticality.charAt(0) + asset.criticality.slice(1).toLowerCase() : '—'}
          </span>
          <span className={`font-code-sm text-code-sm px-space-xs py-space-2xs rounded font-medium
            ${view ? 'bg-secondary-container text-on-secondary-container font-bold' : 'bg-surface-container text-on-surface-variant'}`}>
            {asset.asset_type}
          </span>
        </div>
      </div>

      {/* Row 2: PK/FK hints + discovered */}
      <div className="flex items-center justify-between pt-space-xs text-outline font-code-sm text-code-sm">
        <div className="flex items-center gap-space-xs min-w-0 truncate">
          {view ? (
            <>
              <span className="px-1.5 py-0.5 rounded bg-surface-container text-tertiary font-semibold text-[10px]">SQL VIEW</span>
              <span className="truncate text-on-surface-variant">Materialized Projection</span>
            </>
          ) : pkCol ? (
            <>
              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[10px]">PK</span>
              <span className="truncate text-on-surface-variant">{pkCol}</span>
              {fkCols.length > 0 && (
                <>
                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 font-semibold text-[10px]">
                    {fkCols.length > 1 ? `${fkCols.length} FKs` : 'FK'}
                  </span>
                  {fkCols.length === 1 && (
                    <span className="text-tertiary truncate">{fkCols[0]}</span>
                  )}
                </>
              )}
            </>
          ) : (
            <span className="text-on-surface-variant truncate">No key info</span>
          )}
        </div>
        <span className="text-tertiary flex items-center gap-space-2xs shrink-0">
          <span className="material-symbols-outlined text-[14px]">schedule</span>
          {asset.last_seen_at ? new Date(asset.last_seen_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—'}
        </span>
      </div>
    </div>
  );
}

// ─── Column table ─────────────────────────────────────────────────────────────

function ColumnRow({ col, idx }) {
  const isPK = col.is_primary_key;
  const isFK = col.is_foreign_key;
  const isUniq = col.is_unique;
  const isNull = col.is_nullable;
  const even = idx % 2 === 1;

  const displayType = col.data_type || col.udt_name || '—';
  const fkTargetTable = col.referenced_table || col.fk_target_table;
  const fkTargetColumn = col.referenced_column || col.fk_target_column;
  const fkTargetSchema = col.referenced_schema || col.fk_target_schema;

  function copyDDL() {
    const ddl = `${col.column_name} ${displayType.toUpperCase()}${isNull ? '' : ' NOT NULL'}${col.column_default ? ` DEFAULT ${col.column_default}` : ''}`;
    navigator.clipboard?.writeText(ddl).catch(() => {});
  }

  return (
    <tr className={`hover:bg-surface-container-lowest transition-colors group ${even ? 'bg-surface-container-lowest/50' : ''}`}>
      {/* Column name */}
      <td className={`py-space-sm px-space-md font-code-md text-code-md font-${isPK ? 'semibold' : 'medium'} ${isPK ? 'text-primary' : 'text-on-surface'}`}>
        <div className="flex items-center gap-space-xs">
          <span className={`w-1.5 h-1.5 rounded-full ${isPK ? 'bg-primary' : 'bg-outline-variant'}`} />
          <span>{col.column_name}</span>
        </div>
      </td>
      {/* Data type */}
      <td className="py-space-sm px-space-sm font-code-sm text-code-sm text-tertiary">
        {displayType}
      </td>
      {/* Nullable */}
      <td className="py-space-sm px-space-sm">
        {isNull ? (
          <span className="font-code-sm text-code-sm px-space-xs py-space-2xs rounded bg-surface-container text-tertiary font-semibold">NULL</span>
        ) : (
          <span className="font-code-sm text-code-sm px-space-xs py-space-2xs rounded bg-error-container/40 text-on-error-container font-semibold">NOT NULL</span>
        )}
      </td>
      {/* Key badges */}
      <td className="py-space-sm px-space-sm">
        <div className="flex flex-wrap gap-1">
          {isPK && (
            <span className="font-code-sm text-code-sm px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold tracking-wider">PK</span>
          )}
          {isFK && (
            <span className="font-code-sm text-code-sm px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 font-bold tracking-wider">FK</span>
          )}
          {isUniq && !isPK && (
            <span className="font-code-sm text-code-sm px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 font-bold tracking-wider">UNIQUE</span>
          )}
          {!isPK && !isFK && !isUniq && (
            <span className="font-code-sm text-code-sm text-outline">—</span>
          )}
        </div>
      </td>
      {/* Default / FK target */}
      <td className="py-space-sm px-space-sm font-code-sm text-code-sm text-tertiary max-w-[160px]">
        {isFK && fkTargetTable ? (
          <span className="px-space-xs py-0.5 rounded bg-indigo-50 text-indigo-700 truncate max-w-[140px] inline-block align-middle" title={`${fkTargetSchema || 'public'}.${fkTargetTable}.${fkTargetColumn}`}>
            → {fkTargetTable}.{fkTargetColumn}
          </span>
        ) : col.column_default ? (
          <span className="px-space-xs py-0.5 rounded bg-surface-container text-on-surface-variant truncate max-w-[140px] inline-block align-middle" title={col.column_default}>
            {col.column_default}
          </span>
        ) : (
          <span className="text-outline">—</span>
        )}
      </td>
      {/* Copy DDL */}
      <td className="py-space-sm px-space-md text-right">
        <button
          className="text-tertiary hover:text-primary transition-colors p-1 opacity-0 group-hover:opacity-100"
          title="Copy column DDL"
          onClick={copyDDL}
        >
          <span className="material-symbols-outlined text-[16px]">content_copy</span>
        </button>
      </td>
    </tr>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function Assets() {
  const navigate = useNavigate();

  // Asset list state
  const [assets, setAssets]               = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError]     = useState(null);
  const [listMeta, setListMeta]           = useState({ total: 0, tables: 0, views: 0, totalColumns: 0 });

  // Filters
  const [searchQuery, setSearchQuery]     = useState('');
  const [typeFilter, setTypeFilter]       = useState('all');  // 'all' | 'TABLE' | 'VIEW'
  const [critFilter, setCritFilter]       = useState('all');  // 'all' | 'HIGH' | 'MEDIUM' | 'LOW'

  // Detail state
  const [selectedId, setSelectedId]       = useState(null);
  const [detail, setDetail]               = useState(null);   // { asset, columns }
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError]     = useState(null);

  // Stale-response guard
  const detailReqId = useRef(0);

  // ── Enrich asset list items with PK/FK column info from detail ──────────────
  // We store enriched hint data for the list panel: { [asset_id]: { pkCol, fkCols } }
  const [columnHints, setColumnHints] = useState({});

  // ── Fetch full asset list ────────────────────────────────────────────────────
  useEffect(() => {
    setAssetsLoading(true);
    setAssetsError(null);

    getAssets()
      .then(data => {
        const list = data?.assets ?? [];
        setAssets(list);

        const tables = list.filter(a => a.asset_type?.toUpperCase() === 'TABLE').length;
        const views  = list.filter(a => a.asset_type?.toUpperCase() === 'VIEW').length;
        const totalCols = list.reduce((acc, a) => acc + (a.column_count ?? 0), 0);
        setListMeta({ total: list.length, tables, views, totalColumns: totalCols });

        // Auto-select first asset
        if (list.length > 0 && selectedId === null) {
          setSelectedId(list[0].asset_id);
        }

        // Prefetch column hints for all assets
        Promise.all(
          list.map(a =>
            getAssetById(a.asset_id)
              .then(res => {
                const cols = res?.columns ?? res?.asset?.columns ?? [];
                const pkCol  = cols.find(c => c.is_primary_key)?.column_name ?? null;
                const fkCols = cols.filter(c => c.is_foreign_key && !c.is_primary_key).map(c => c.column_name);
                return { id: a.asset_id, pkCol, fkCols };
              })
              .catch(() => null)
          )
        ).then(results => {
          const map = {};
          results.forEach(r => {
            if (r) map[r.id] = { pkCol: r.pkCol, fkCols: r.fkCols };
          });
          setColumnHints(prev => ({ ...prev, ...map }));
        });
      })
      .catch(err => {
        setAssetsError(err.message || 'Failed to load assets.');
      })
      .finally(() => setAssetsLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Fetch detail when selectedId changes ─────────────────────────────────────
  useEffect(() => {
    if (selectedId === null) return;

    const reqId = ++detailReqId.current;
    setDetailLoading(true);
    setDetailError(null);
    setDetail(null);

    getAssetById(selectedId)
      .then(data => {
        if (reqId !== detailReqId.current) return; // stale

        const asset   = data?.asset ?? null;
        const columns = data?.columns ?? data?.asset?.columns ?? [];
        setDetail({ asset, columns });

        // Enrich list hints
        const pkCol  = columns.find(c => c.is_primary_key)?.column_name ?? null;
        const fkCols = columns.filter(c => c.is_foreign_key && !c.is_primary_key).map(c => c.column_name);
        setColumnHints(prev => ({
          ...prev,
          [selectedId]: { pkCol, fkCols },
        }));
      })
      .catch(err => {
        if (reqId !== detailReqId.current) return;
        setDetailError(err.message || 'Failed to load asset details.');
      })
      .finally(() => {
        if (reqId === detailReqId.current) setDetailLoading(false);
      });
  }, [selectedId]);

  // ── Filtered asset list ───────────────────────────────────────────────────────
  const filtered = assets.filter(a => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q || a.asset_name.toLowerCase().includes(q) || a.schema_name?.toLowerCase().includes(q);
    const matchesType = typeFilter === 'all' || a.asset_type?.toUpperCase() === typeFilter;
    const matchesCrit = critFilter === 'all' || a.criticality?.toUpperCase() === critFilter.toUpperCase();
    return matchesSearch && matchesType && matchesCrit;
  });

  // ── Handle refresh ────────────────────────────────────────────────────────────
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setAssetsError(null);
    getAssets()
      .then(data => {
        const list = data?.assets ?? [];
        setAssets(list);
        const tables = list.filter(a => a.asset_type?.toUpperCase() === 'TABLE').length;
        const views  = list.filter(a => a.asset_type?.toUpperCase() === 'VIEW').length;
        const totalCols = list.reduce((acc, a) => acc + (a.column_count ?? 0), 0);
        setListMeta({ total: list.length, tables, views, totalColumns: totalCols });

        Promise.all(
          list.map(a =>
            getAssetById(a.asset_id)
              .then(res => {
                const cols = res?.columns ?? res?.asset?.columns ?? [];
                const pkCol  = cols.find(c => c.is_primary_key)?.column_name ?? null;
                const fkCols = cols.filter(c => c.is_foreign_key && !c.is_primary_key).map(c => c.column_name);
                return { id: a.asset_id, pkCol, fkCols };
              })
              .catch(() => null)
          )
        ).then(results => {
          const map = {};
          results.forEach(r => {
            if (r) map[r.id] = { pkCol: r.pkCol, fkCols: r.fkCols };
          });
          setColumnHints(prev => ({ ...prev, ...map }));
        });
      })
      .catch(err => setAssetsError(err.message || 'Refresh failed.'))
      .finally(() => setRefreshing(false));
  }, []);

  // ── Rendered detail panel ─────────────────────────────────────────────────────
  const detailAsset   = detail?.asset ?? null;
  const detailColumns = detail?.columns ?? [];
  const detailView    = detailAsset ? isView(detailAsset) : false;
  const pkCol         = detailColumns.find(c => c.is_primary_key);
  const fkColsList    = detailColumns.filter(c => c.is_foreign_key);

  return (
    <div className="w-full px-space-xl py-space-2xl bg-background min-h-screen">
      <div className="flex flex-col w-full">

        {/* ── Page Header ──────────────────────────────────────────────── */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-lg mb-space-xl">
          {/* Title block */}
          <div className="flex flex-col gap-space-2xs">
            <div className="flex items-center gap-space-xs text-primary font-code-sm text-code-sm uppercase tracking-wider">
              <span className="material-symbols-outlined text-[15px]">database</span>
              <span>Schema Catalog &amp; Metadata Engine</span>
              <span className="w-1 h-1 rounded-full bg-outline-variant" />
              <span className="text-tertiary">PostgreSQL</span>
            </div>
            <h1 className="font-headline-xl text-headline-xl text-on-surface tracking-tight">
              Database Asset Explorer
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant max-w-3xl">
              Explore discovered PostgreSQL tables, views, column definitions, data types, constraints,
              and business criticality across active schemas.
            </p>
          </div>

          {/* Quick stats micro-bar */}
          <div className="flex items-center gap-space-sm self-start lg:self-auto bg-surface-container-low p-space-xs rounded-xl shadow-sm">
            <div className="px-space-md py-space-xs bg-surface-container-lowest rounded-lg shadow-sm flex items-center gap-space-sm">
              <div className="w-7 h-7 rounded bg-primary/10 flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[16px]">grid_view</span>
              </div>
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant">Objects</span>
                <span className="font-code-md text-code-md text-on-surface font-semibold">
                  {assetsLoading ? '…' : `${listMeta.total} Discovered`}
                </span>
              </div>
            </div>
            <div className="px-space-md py-space-xs bg-surface-container-lowest rounded-lg shadow-sm flex items-center gap-space-sm">
              <div className="w-7 h-7 rounded bg-secondary/10 flex items-center justify-center text-secondary">
                <span className="material-symbols-outlined text-[16px]">table_chart</span>
              </div>
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant">Tables</span>
                <span className="font-code-md text-code-md text-on-surface font-semibold">
                  {assetsLoading ? '…' : `${listMeta.tables} Tables`}
                </span>
              </div>
            </div>
            <div className="px-space-md py-space-xs bg-surface-container-lowest rounded-lg shadow-sm flex items-center gap-space-sm">
              <div className="w-7 h-7 rounded bg-error/10 flex items-center justify-center text-error">
                <span className="material-symbols-outlined text-[16px]">verified</span>
              </div>
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-on-surface-variant">Columns</span>
                <span className="font-code-md text-code-md text-on-surface font-semibold">
                  {assetsLoading ? '…' : `${listMeta.totalColumns} Total`}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Search & Filter Bar ──────────────────────────────────────── */}
        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm mb-space-xl flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-space-md">
          <div className="flex flex-1 items-center gap-space-md flex-wrap lg:flex-nowrap">

            {/* Search input */}
            <div className="relative flex-1 min-w-[280px]">
              <span className="material-symbols-outlined absolute left-space-md top-1/2 -translate-y-1/2 text-tertiary text-[20px]">search</span>
              <input
                type="text"
                className="w-full pl-10 pr-space-md py-space-sm bg-surface-container-low text-on-surface placeholder:text-tertiary font-body-md text-body-md rounded-lg focus:outline-none focus:bg-surface-container-lowest shadow-sm transition-all"
                placeholder="Filter assets by table name…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Type filter pills */}
            <div className="flex items-center gap-space-2xs bg-surface-container-low p-space-2xs rounded-lg">
              {[
                { label: `All (${listMeta.total})`, value: 'all' },
                { label: `Tables (${listMeta.tables})`, value: 'TABLE' },
                { label: `Views (${listMeta.views})`, value: 'VIEW' },
              ].map(({ label, value }) => (
                <button
                  key={value}
                  className={`px-space-sm py-space-xs rounded font-label-md text-label-md transition-all
                    ${typeFilter === value
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                    }`}
                  onClick={() => setTypeFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Criticality dropdown */}
            <div className="relative">
              <select
                className="appearance-none pl-space-md pr-8 py-space-sm bg-surface-container-low text-on-surface font-label-md text-label-md rounded-lg focus:outline-none cursor-pointer hover:bg-surface-container transition-colors shadow-sm"
                value={critFilter}
                onChange={e => setCritFilter(e.target.value)}
              >
                <option value="all">All Criticalities</option>
                <option value="HIGH">High Criticality</option>
                <option value="MEDIUM">Medium Criticality</option>
                <option value="LOW">Low Criticality</option>
              </select>
              <span className="material-symbols-outlined absolute right-space-xs top-1/2 -translate-y-1/2 text-tertiary pointer-events-none text-[18px]">expand_more</span>
            </div>
          </div>

          {/* Count indicator + refresh */}
          <div className="flex items-center justify-between xl:justify-end gap-space-sm pt-space-xs xl:pt-0">
            <div className="flex items-center gap-space-2xs px-space-sm py-space-xs rounded-lg bg-surface-container-low text-on-surface-variant font-code-sm text-code-sm">
              <span className="material-symbols-outlined text-[14px] text-secondary">check_circle</span>
              <span>
                Showing <strong className="text-on-surface">{filtered.length}</strong> of {listMeta.total} assets in{' '}
                <span className="text-primary font-semibold">public</span>
              </span>
            </div>
            <button
              className={`flex items-center gap-space-2xs px-space-sm py-space-xs rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low font-label-md text-label-md transition-colors ${refreshing ? 'opacity-50 cursor-not-allowed' : ''}`}
              onClick={handleRefresh}
              disabled={refreshing}
              title="Refresh metadata"
            >
              <span className={`material-symbols-outlined text-[18px] ${refreshing ? 'animate-spin' : ''}`}>refresh</span>
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* ── Error banner (list) ──────────────────────────────────────── */}
        {assetsError && (
          <div className="mb-space-xl bg-error-container rounded-xl p-space-md flex items-center gap-space-sm text-on-error-container font-body-md text-body-md shadow-sm">
            <span className="material-symbols-outlined text-[20px]">error</span>
            <span>{assetsError}</span>
          </div>
        )}

        {/* ── Master-Detail Split Panel ────────────────────────────────── */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-space-xl items-start">

          {/* ── LEFT: Asset List (5 cols) ──────────────────────────────── */}
          <div className="xl:col-span-5 flex flex-col gap-space-sm">
            <div className="flex items-center justify-between px-space-xs">
              <span className="font-label-sm text-label-sm text-tertiary uppercase tracking-wider font-semibold">
                PostgreSQL Relational Entities
              </span>
              <span className="font-code-sm text-code-sm text-outline">Sorted by Discovery Order</span>
            </div>

            {assetsLoading ? (
              <AssetListSkeleton />
            ) : filtered.length === 0 ? (
              <div className="p-space-xl rounded-xl bg-surface-container-lowest shadow-sm text-center flex flex-col items-center gap-space-sm">
                <span className="material-symbols-outlined text-[40px] text-tertiary">search_off</span>
                <p className="font-body-md text-body-md text-on-surface-variant">No assets match the current filter.</p>
                <button className="font-label-md text-label-md text-primary hover:underline" onClick={() => { setSearchQuery(''); setTypeFilter('all'); setCritFilter('all'); }}>
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-space-xs">
                {filtered.map(asset => {
                  const hints = columnHints[asset.asset_id] ?? {};
                  const enriched = { ...asset, _pkCol: hints.pkCol ?? null, _fkCols: hints.fkCols ?? [] };
                  return (
                    <AssetListItem
                      key={asset.asset_id}
                      asset={enriched}
                      selected={selectedId === asset.asset_id}
                      onClick={() => setSelectedId(asset.asset_id)}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* ── RIGHT: Detail Panel (7 cols) ───────────────────────────── */}
          <div className="xl:col-span-7 flex flex-col gap-space-lg">

            {/* No selection */}
            {!selectedId && !assetsLoading && (
              <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col items-center gap-space-md text-center">
                <div className="w-16 h-16 rounded-xl bg-primary/10 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[36px] text-primary">table_chart</span>
                </div>
                <div>
                  <p className="font-headline-sm text-headline-sm text-on-surface">Select an asset</p>
                  <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                    Click any table or view on the left to inspect its schema.
                  </p>
                </div>
              </div>
            )}

            {/* Loading detail */}
            {detailLoading && <DetailSkeleton />}

            {/* Detail error */}
            {!detailLoading && detailError && (
              <div className="bg-error-container rounded-xl p-space-md flex items-center gap-space-sm text-on-error-container font-body-md text-body-md shadow-sm">
                <span className="material-symbols-outlined text-[20px]">error</span>
                <span>{detailError}</span>
              </div>
            )}

            {/* Detail content */}
            {!detailLoading && !detailError && detailAsset && (
              <>
                {/* ── Top Banner ───────────────────────────────────────── */}
                <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg relative overflow-hidden">
                  {/* Background accent */}
                  <div className="absolute -right-16 -top-16 w-56 h-56 bg-primary/5 rounded-full pointer-events-none blur-2xl" />

                  {/* Asset name + action buttons */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md">
                    <div className="flex items-center gap-space-md">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 shadow-md ${detailView ? 'bg-secondary/15 text-secondary' : 'bg-primary text-on-primary'}`}>
                        <span className="material-symbols-outlined text-[26px]">
                          {detailView ? 'view_quilt' : 'table_rows'}
                        </span>
                      </div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-space-xs flex-wrap">
                          <span className="font-headline-lg text-headline-lg text-on-surface font-semibold tracking-tight">
                            {detailAsset.asset_name}
                          </span>
                          <span className="px-space-xs py-space-2xs bg-surface-container text-on-surface-variant font-code-sm text-code-sm rounded">
                            PostgreSQL {detailView ? 'View' : 'Table'}
                          </span>
                        </div>
                        <span className="font-body-sm text-body-sm text-tertiary">
                          {detailView
                            ? `Discovered via pg_catalog.pg_class • relkind = 'v'`
                            : `Discovered via pg_catalog.pg_class • relkind = 'r'`}
                        </span>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-space-sm flex-wrap sm:flex-nowrap">
                      <button
                        className="flex items-center gap-space-xs px-space-md py-space-sm bg-surface-container-low hover:bg-surface-container text-on-surface rounded-lg font-label-md text-label-md transition-all shadow-sm"
                        onClick={() => navigate(detailAsset ? `/lineage?id=${detailAsset.asset_id}` : '/lineage')}
                      >
                        <span className="material-symbols-outlined text-primary text-[18px]">account_tree</span>
                        <span>View in Lineage Graph</span>
                      </button>
                      <button
                        className="flex items-center gap-space-xs px-space-md py-space-sm bg-primary hover:bg-primary-container text-on-primary rounded-lg font-label-md text-label-md transition-all shadow-sm"
                        onClick={() => navigate(detailAsset ? `/simulator?assetId=${detailAsset.asset_id}` : '/simulator')}
                      >
                        <span className="material-symbols-outlined text-secondary-fixed text-[18px]">bolt</span>
                        <span>Simulate Schema Change</span>
                      </button>
                    </div>
                  </div>

                  {/* Metadata row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-space-md bg-surface-container-low/70 p-space-md rounded-lg">
                    <div className="flex flex-col">
                      <span className="font-label-sm text-label-sm text-tertiary uppercase">Schema</span>
                      <span className="font-code-md text-code-md text-on-surface font-semibold">{detailAsset.schema_name ?? '—'}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="font-label-sm text-label-sm text-tertiary uppercase">Type</span>
                      <span className={`font-code-md text-code-md font-semibold ${detailView ? 'text-secondary' : 'text-primary'}`}>
                        {detailAsset.asset_type}
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <span className="font-label-sm text-label-sm text-tertiary uppercase">Columns</span>
                      <span className="font-code-md text-code-md text-on-surface font-semibold">{detailColumns.length}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="font-label-sm text-label-sm text-tertiary uppercase">Criticality</span>
                      <span className={`font-code-md text-code-md font-semibold flex items-center gap-1 ${criticalityText(detailAsset.criticality)}`}>
                        <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${criticalityDot(detailAsset.criticality)}`} />
                        {detailAsset.criticality
                          ? detailAsset.criticality.charAt(0) + detailAsset.criticality.slice(1).toLowerCase()
                          : '—'}
                      </span>
                    </div>
                  </div>

                  {/* Timestamps */}
                  <div className="flex flex-wrap gap-space-lg text-on-surface-variant font-body-sm text-body-sm">
                    <span className="flex items-center gap-space-2xs">
                      <span className="material-symbols-outlined text-[15px] text-tertiary">add_circle</span>
                      Discovered: <span className="font-medium text-on-surface ml-1">{fmtDate(detailAsset.discovered_at)}</span>
                    </span>
                    <span className="flex items-center gap-space-2xs">
                      <span className="material-symbols-outlined text-[15px] text-tertiary">sync</span>
                      Last seen: <span className="font-medium text-on-surface ml-1">{fmtDate(detailAsset.last_seen_at)}</span>
                    </span>
                    <span className={`flex items-center gap-space-2xs px-space-xs py-space-2xs rounded font-code-sm text-code-sm ${detailAsset.is_active ? 'bg-secondary/10 text-secondary' : 'bg-error/10 text-error'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${detailAsset.is_active ? 'bg-secondary animate-pulse' : 'bg-error'}`} />
                      {detailAsset.is_active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                </div>

                {/* ── View Definition (only for VIEWs) ─────────────────── */}
                {detailView && detailAsset.view_definition && (
                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-md">
                    <div className="flex items-center gap-space-sm">
                      <div className="w-8 h-8 rounded-lg bg-secondary/15 text-secondary flex items-center justify-center">
                        <span className="material-symbols-outlined text-[18px]">code</span>
                      </div>
                      <div>
                        <h3 className="font-headline-sm text-headline-sm text-on-surface font-semibold">View Definition</h3>
                        <p className="font-body-sm text-body-sm text-tertiary">SQL query backing this view</p>
                      </div>
                    </div>
                    <div className="overflow-x-auto rounded-lg bg-inverse-surface/5 p-space-md">
                      <pre className="font-code-md text-code-md text-on-surface-variant whitespace-pre-wrap break-all">
                        {detailAsset.view_definition}
                      </pre>
                    </div>
                  </div>
                )}

                {/* ── Column Specifications Table ───────────────────────── */}
                <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-md">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs">
                    <div>
                      <h2 className="font-headline-sm text-headline-sm text-on-surface font-semibold">Column Specifications</h2>
                      <p className="font-body-sm text-body-sm text-tertiary">
                        {detailColumns.length} schema attribute{detailColumns.length !== 1 ? 's' : ''} with nullability, defaults, and constraints
                      </p>
                    </div>
                    <span className="font-code-sm text-code-sm px-space-xs py-space-2xs rounded bg-surface-container text-on-surface-variant">
                      PostgreSQL Attnum 1..{detailColumns.length}
                    </span>
                  </div>

                  {detailColumns.length === 0 ? (
                    <p className="font-body-md text-body-md text-tertiary">No column information available.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg bg-surface-container-low/40">
                      <table className="w-full text-left font-body-md text-body-md border-collapse">
                        <thead>
                          <tr className="bg-surface-container-low text-tertiary font-label-sm text-label-sm uppercase tracking-wider">
                            <th className="py-space-sm px-space-md font-semibold">Column Name</th>
                            <th className="py-space-sm px-space-sm font-semibold">Data Type</th>
                            <th className="py-space-sm px-space-sm font-semibold">Nullable</th>
                            <th className="py-space-sm px-space-sm font-semibold">Key Badges</th>
                            <th className="py-space-sm px-space-sm font-semibold">Default / FK Target</th>
                            <th className="py-space-sm px-space-md text-right font-semibold">Copy</th>
                          </tr>
                        </thead>
                        <tbody className="text-on-surface">
                          {detailColumns
                            .slice()
                            .sort((a, b) => (a.ordinal_position ?? 0) - (b.ordinal_position ?? 0))
                            .map((col, idx) => (
                              <ColumnRow key={col.column_id ?? idx} col={col} idx={idx} />
                            ))
                          }
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ── Dependency Quick Summary ───────────────────────────── */}
                {fkColsList.length > 0 && (
                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-md">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-space-sm">
                        <div className="w-8 h-8 rounded-lg bg-secondary/15 text-secondary flex items-center justify-center">
                          <span className="material-symbols-outlined text-[18px]">account_tree</span>
                        </div>
                        <div>
                          <h3 className="font-headline-sm text-headline-sm text-on-surface font-semibold">Foreign Key References</h3>
                          <p className="font-body-sm text-body-sm text-tertiary">
                            {fkColsList.length} outgoing FK{fkColsList.length !== 1 ? 's' : ''} from this {detailView ? 'view' : 'table'}
                          </p>
                        </div>
                      </div>
                      <button
                        className="flex items-center gap-space-xs px-space-sm py-space-xs rounded-lg bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high font-label-sm text-label-sm transition-colors"
                        onClick={() => navigate(detailAsset ? `/lineage?id=${detailAsset.asset_id}` : '/lineage')}
                      >
                        <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                        Full Lineage
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm">
                      {fkColsList.map(col => (
                        <div key={col.column_id} className="bg-surface-container-low/70 p-space-sm rounded-lg flex items-center justify-between gap-space-sm">
                          <div className="flex items-center gap-space-xs min-w-0">
                            <span className="material-symbols-outlined text-[16px] text-indigo-500">link</span>
                            <span className="font-code-md text-code-md text-on-surface font-semibold truncate">{col.column_name}</span>
                          </div>
                          <span className="font-code-sm text-code-sm text-primary bg-primary/8 px-space-xs py-0.5 rounded truncate shrink-0">
                            → {(col.referenced_table || col.fk_target_table) || '?'}.{(col.referenced_column || col.fk_target_column) || '?'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── Schema Signal / Lineage preview ───────────────────── */}
                {pkCol && (
                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-md">
                    <div className="flex items-center gap-space-xs text-tertiary font-label-sm text-label-sm uppercase tracking-wider">
                      <span className="material-symbols-outlined text-[15px]">schema</span>
                      Schema Signal Vector
                    </div>
                    <div className="p-space-md bg-surface-container-low/50 rounded-lg flex items-center justify-between gap-space-xs py-space-xs overflow-x-auto">
                      {/* Primary key node */}
                      <div className="px-space-sm py-space-xs rounded bg-primary text-on-primary font-code-sm text-code-sm font-semibold shrink-0 shadow-sm">
                        {pkCol.column_name}
                        <span className="ml-1 opacity-60 text-[10px]">PK</span>
                      </div>
                      {fkColsList.slice(0, 3).map((fkc, i) => (
                        <div key={i} className="flex items-center gap-space-xs shrink-0">
                          <svg className="h-4 w-10 text-primary shrink-0" fill="none" viewBox="0 0 64 16">
                            <path d="M0 8h56m0 0l-6-4m6 4l-6 4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
                          </svg>
                          <div className="px-space-xs py-space-2xs rounded bg-surface-container-lowest text-on-surface font-code-sm text-code-sm font-semibold shrink-0 shadow-sm">
                            {(fkc.referenced_table || fkc.fk_target_table) || '?'}
                          </div>
                        </div>
                      ))}
                      {fkColsList.length === 0 && (
                        <span className="font-code-sm text-code-sm text-tertiary">No foreign key references</span>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
