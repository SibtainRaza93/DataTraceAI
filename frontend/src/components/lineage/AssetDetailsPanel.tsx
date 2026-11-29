import {
  ArrowDownRight,
  ArrowUpLeft,
  Columns3,
  Eye,
  GitBranch,
  KeyRound,
  Link2,
  Table2,
  X,
} from 'lucide-react';
import type { SchemaAssetItem, SchemaInspectionData } from '../../types/api';
import type { TraversalResult } from '../../utils/lineageTraversal';

export interface AssetDetailsPanelProps {
  selectedAsset: SchemaAssetItem | null;
  schema: SchemaInspectionData;
  traversal: TraversalResult;
  onSelectAsset: (assetName: string) => void;
  onClearSelection: () => void;
}

export default function AssetDetailsPanel({
  selectedAsset,
  schema,
  traversal,
  onSelectAsset,
  onClearSelection,
}: AssetDetailsPanelProps) {
  if (!selectedAsset) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
          <GitBranch className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-sm font-semibold text-slate-900">
          No Asset Selected
        </h3>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
          Click any table or view in the lineage canvas to inspect column definitions,
          foreign keys, and upstream/downstream dependency chains.
        </p>
      </div>
    );
  }

  const isView = selectedAsset.asset_type === 'VIEW';
  const totalUpstream = traversal.allUpstream.length;
  const totalDownstream = traversal.allDownstream.length;

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-lg ${
              isView
                ? 'border border-green-200 bg-green-50 text-green-700'
                : 'border border-blue-200 bg-blue-50 text-blue-700'
            }`}
          >
            {isView ? <Eye className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-base font-semibold text-slate-900">
                {selectedAsset.asset_name}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                  isView
                    ? 'border border-green-200 bg-green-50 text-green-700'
                    : 'border border-blue-200 bg-blue-50 text-blue-700'
                }`}
              >
                {selectedAsset.asset_type}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {schema.schema_name} · {selectedAsset.column_count} columns
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClearSelection}
          className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          title="Clear selection"
          aria-label="Clear selection"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Traversal Summary Counters */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
            <ArrowUpLeft className="h-3.5 w-3.5 text-amber-700" />
            <span>Upstream: {totalUpstream}</span>
          </div>
          <p className="mt-1 text-[11px] text-amber-800">
            {traversal.directUpstream.length} direct · {traversal.indirectUpstream.length} indirect
          </p>
        </div>

        <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
            <ArrowDownRight className="h-3.5 w-3.5 text-blue-700" />
            <span>Downstream: {totalDownstream}</span>
          </div>
          <p className="mt-1 text-[11px] text-blue-800">
            {traversal.directDownstream.length} direct · {traversal.indirectDownstream.length} indirect
          </p>
        </div>
      </div>

      {/* Upstream Dependencies List */}
      <div>
        <h4 className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
          <span>Upstream Assets ({totalUpstream})</span>
        </h4>
        {totalUpstream === 0 ? (
          <p className="mt-1.5 rounded-md border border-slate-100 bg-slate-50 p-2 text-xs text-slate-500">
            Root asset — no upstream dependencies feed into this object.
          </p>
        ) : (
          <div className="mt-1.5 max-h-36 space-y-1.5 overflow-y-auto pr-1">
            {traversal.allUpstream.map((name) => {
              const hop = traversal.upstreamHops[name];
              const isDirect = hop?.hopDepth === 1;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => onSelectAsset(name)}
                  className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs transition hover:border-blue-400 hover:bg-blue-50/40"
                >
                  <span className="truncate font-mono font-medium text-slate-800">
                    {name}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      isDirect
                        ? 'border border-amber-300 bg-amber-100 text-amber-900'
                        : 'border border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {isDirect ? 'Direct' : `Hop ${hop?.hopDepth ?? 2}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Downstream Dependencies List */}
      <div>
        <h4 className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
          <span>Downstream Impact ({totalDownstream})</span>
        </h4>
        {totalDownstream === 0 ? (
          <p className="mt-1.5 rounded-md border border-slate-100 bg-slate-50 p-2 text-xs text-slate-500">
            Leaf asset — no other tables or views depend on this object.
          </p>
        ) : (
          <div className="mt-1.5 max-h-36 space-y-1.5 overflow-y-auto pr-1">
            {traversal.allDownstream.map((name) => {
              const hop = traversal.downstreamHops[name];
              const isDirect = hop?.hopDepth === 1;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => onSelectAsset(name)}
                  className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs transition hover:border-blue-400 hover:bg-blue-50/40"
                >
                  <span className="truncate font-mono font-medium text-slate-800">
                    {name}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      isDirect
                        ? 'border border-blue-300 bg-blue-100 text-blue-900'
                        : 'border border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {isDirect ? 'Direct' : `Hop ${hop?.hopDepth ?? 2}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Columns & Keys Table */}
      <div className="border-t border-slate-200 pt-3">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Columns3 className="h-3.5 w-3.5" />
          <span>Column Metadata ({selectedAsset.columns.length})</span>
        </h4>

        <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 font-medium text-slate-600">
              <tr>
                <th className="px-2.5 py-1.5">Column</th>
                <th className="px-2.5 py-1.5">Type</th>
                <th className="px-2.5 py-1.5 text-right">Key</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {selectedAsset.columns.map((col) => (
                <tr key={col.column_name} className="hover:bg-slate-50">
                  <td className="px-2.5 py-1.5 font-mono text-slate-900">
                    {col.column_name}
                  </td>
                  <td className="px-2.5 py-1.5 font-mono text-[11px] text-blue-700">
                    {col.data_type}
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    {col.is_primary_key && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 font-semibold text-[10px] text-amber-800">
                        <KeyRound className="h-2.5 w-2.5" /> PK
                      </span>
                    )}
                    {col.is_foreign_key && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1 py-0.5 font-semibold text-[10px] text-blue-800">
                        <Link2 className="h-2.5 w-2.5" /> FK
                      </span>
                    )}
                    {!col.is_primary_key && !col.is_foreign_key && (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
