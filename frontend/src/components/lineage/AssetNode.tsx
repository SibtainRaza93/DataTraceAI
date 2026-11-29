import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { ArrowDownRight, ArrowUpLeft, Eye, Table2 } from 'lucide-react';
import type { AssetType } from '../../types/api';

export interface AssetNodeData extends Record<string, unknown> {
  assetName: string;
  assetType: AssetType;
  columnCount: number;
  selectionStatus: 'selected' | 'upstream' | 'downstream' | 'dimmed' | 'normal';
  hopDepth?: number;
  isSearchResult?: boolean;
  /** Optional simulator impact visualization metadata */
  impactRole?: 'target' | 'direct' | 'indirect' | 'unaffected';
  impactStatus?: 'CONFIRMED_FAILURE' | 'POTENTIAL_IMPACT';
}

export interface AssetNodeProps {
  data: AssetNodeData;
  selected?: boolean;
}

function AssetNodeComponent({ data, selected }: AssetNodeProps) {
  const isView = data.assetType === 'VIEW';
  const isSelected = selected || data.selectionStatus === 'selected';
  const isUpstream = data.selectionStatus === 'upstream';
  const isDownstream = data.selectionStatus === 'downstream';
  const isDimmed = data.selectionStatus === 'dimmed' || data.impactRole === 'unaffected';
  const isSearchResult = data.isSearchResult;

  // Base styling for status
  let containerClasses =
    'relative min-w-[190px] rounded-lg border bg-white p-3 shadow-xs transition-all duration-150 cursor-pointer select-none';

  if (data.impactRole) {
    if (data.impactRole === 'unaffected') {
      containerClasses += ' opacity-30 border-slate-200';
    } else if (data.impactRole === 'target') {
      containerClasses += ' border-2 border-blue-600 ring-4 ring-blue-100 shadow-md';
    } else if (data.impactRole === 'direct') {
      containerClasses +=
        data.impactStatus === 'CONFIRMED_FAILURE'
          ? ' border-2 border-red-500 bg-red-50/40 ring-2 ring-red-100 shadow-sm'
          : ' border-2 border-amber-500 bg-amber-50/40 ring-2 ring-amber-100 shadow-sm';
    } else if (data.impactRole === 'indirect') {
      containerClasses += ' border-2 border-purple-400 bg-purple-50/30 ring-2 ring-purple-100 shadow-sm';
    }
  } else if (isDimmed) {
    containerClasses += ' opacity-30 border-slate-200';
  } else if (isSelected) {
    containerClasses += ' border-2 border-blue-600 ring-4 ring-blue-100 shadow-md';
  } else if (isUpstream) {
    containerClasses += ' border-amber-400 bg-amber-50/40 ring-2 ring-amber-100';
  } else if (isDownstream) {
    containerClasses += isView
      ? ' border-green-500 bg-green-50/40 ring-2 ring-green-100'
      : ' border-blue-400 bg-blue-50/40 ring-2 ring-blue-100';
  } else if (isView) {
    containerClasses += ' border-green-200 hover:border-green-400 hover:shadow-sm';
  } else {
    containerClasses += ' border-blue-200 hover:border-blue-400 hover:shadow-sm';
  }

  if (isSearchResult && !isSelected) {
    containerClasses += ' ring-2 ring-amber-400';
  }

  return (
    <div className={containerClasses} data-asset-name={data.assetName}>
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !-left-1.5 !border-2 !border-white !bg-slate-400 transition-colors"
      />

      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${
            isView
              ? 'border border-green-200 bg-green-50 text-green-700'
              : 'border border-blue-200 bg-blue-50 text-blue-700'
          }`}
        >
          {isView ? <Eye className="h-3 w-3" /> : <Table2 className="h-3 w-3" />}
          {data.assetType}
        </span>

        {data.impactRole === 'target' && (
          <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-semibold text-white">
            Target
          </span>
        )}
        {data.impactRole === 'direct' && (
          <span
            className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
              data.impactStatus === 'CONFIRMED_FAILURE'
                ? 'bg-red-100 text-red-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            Direct (1)
          </span>
        )}
        {data.impactRole === 'indirect' && (
          <span className="inline-flex items-center gap-0.5 rounded bg-purple-100 px-1.5 py-0.5 text-[9px] font-semibold text-purple-800">
            Indirect ({data.hopDepth ?? 2})
          </span>
        )}
        {!data.impactRole && isSelected && (
          <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-semibold text-white">
            Focus
          </span>
        )}
        {!data.impactRole && isUpstream && (
          <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-medium text-amber-800">
            <ArrowUpLeft className="h-2.5 w-2.5" />
            Up ({data.hopDepth ?? 1})
          </span>
        )}
        {!data.impactRole && isDownstream && (
          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-medium text-emerald-800">
            <ArrowDownRight className="h-2.5 w-2.5" />
            Down ({data.hopDepth ?? 1})
          </span>
        )}
      </div>

      <div className="mt-2">
        <p className="truncate font-mono text-sm font-semibold text-slate-900" title={data.assetName}>
          {data.assetName}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {data.columnCount} {data.columnCount === 1 ? 'column' : 'columns'}
        </p>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !-right-1.5 !border-2 !border-white !bg-slate-400 transition-colors"
      />
    </div>
  );
}

export const AssetNode = memo(AssetNodeComponent);
export default AssetNode;
