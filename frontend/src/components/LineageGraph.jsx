import { memo } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  Handle,
  Position,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

// ─── Custom Node Component ───────────────────────────────────────────────────

const TableOrViewNode = memo(({ data, selected }) => {
  const isView = (data?.type || '').toUpperCase() === 'VIEW';
  const isSelected = selected || data?.isSelected;
  const isDimmed = data?.isDimmed;
  const isMatchingSearch = data?.isMatchingSearch;

  const crit = (data?.criticality || 'MEDIUM').toUpperCase();
  const critColor =
    crit === 'HIGH'
      ? 'bg-rose-50 text-rose-700 border border-rose-200'
      : crit === 'LOW'
      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
      : 'bg-amber-50 text-amber-700 border border-amber-200';

  return (
    <div
      className={`w-[230px] rounded-xl bg-white border shadow-xs transition-all duration-150 select-none ${
        isSelected
          ? 'border-blue-600 ring-2 ring-blue-600/30 shadow-md scale-[1.01]'
          : 'border-slate-200/90 hover:border-slate-300 hover:shadow-sm'
      } ${isDimmed ? 'opacity-30 grayscale-[50%]' : 'opacity-100'} ${
        isMatchingSearch ? 'ring-2 ring-emerald-500' : ''
      }`}
    >
      {/* Target handle on Left */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-blue-600 !border-2 !border-white !-left-1.5 transition-transform hover:scale-125"
      />

      {/* Header */}
      <div
        className={`px-3 py-2 flex items-center justify-between rounded-t-xl border-b transition-colors ${
          isSelected
            ? isView
              ? 'bg-emerald-600 text-white border-emerald-700'
              : 'bg-blue-600 text-white border-blue-700'
            : isView
            ? 'bg-emerald-50/60 text-emerald-900 border-emerald-100'
            : 'bg-slate-50 text-slate-800 border-slate-100'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-[17px] shrink-0">
            {isView ? 'visibility' : 'table_chart'}
          </span>
          <span className="font-mono text-xs font-semibold truncate" title={data?.name}>
            {data?.name}
          </span>
        </div>

        <span
          className={`font-mono text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0 uppercase ${
            isSelected
              ? 'bg-white/20 text-white'
              : isView
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-slate-200 text-slate-700'
          }`}
        >
          {isView ? 'VIEW' : 'TABLE'}
        </span>
      </div>

      {/* Body */}
      <div className="p-3 flex flex-col gap-1.5 text-xs">
        <div className="flex items-center justify-between text-slate-500">
          <span className="text-[11px] font-mono">Schema</span>
          <span className="font-mono font-medium text-slate-800">{data?.schema_name || 'public'}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[11px] font-mono text-slate-500">Criticality</span>
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-medium ${critColor}`}>
            {crit}
          </span>
        </div>

        {/* Link count badges */}
        {(data?.upstreamCount !== undefined || data?.downstreamCount !== undefined) && (
          <div className="flex items-center justify-between pt-2 mt-1 border-t border-slate-100 text-[11px] font-mono text-slate-500">
            <span>{data.upstreamCount ?? 0} upstream</span>
            <span className="text-slate-300">•</span>
            <span className="text-blue-600 font-semibold">{data.downstreamCount ?? 0} downstream</span>
          </div>
        )}
      </div>

      {/* Source handle on Right */}
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-blue-600 !border-2 !border-white !-right-1.5 transition-transform hover:scale-125"
      />
    </div>
  );
});

TableOrViewNode.displayName = 'TableOrViewNode';

// ─── Custom Self-Loop Edge Component ──────────────────────────────────────────

const SelfLoopEdge = memo(({ id, sourceX, sourceY, style, markerEnd, data }) => {
  const loopX = sourceX + 55;
  const topY = sourceY - 55;
  const bottomY = sourceY + 35;
  const path = `M ${sourceX} ${sourceY - 8} C ${loopX} ${topY}, ${loopX} ${bottomY}, ${sourceX} ${sourceY + 8}`;

  return (
    <>
      <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${sourceX + 42}px, ${sourceY - 14}px)`,
            pointerEvents: 'all',
          }}
          className="px-1.5 py-0.5 rounded bg-white text-[10px] font-mono font-semibold text-blue-700 shadow-xs border border-blue-200 whitespace-nowrap"
          title={data?.constraint_name || 'Self-referencing relationship'}
        >
          {data?.constraint_name || 'self-reference'}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});

SelfLoopEdge.displayName = 'SelfLoopEdge';

// ─── Custom Regular Edge with Label ───────────────────────────────────────────

const CustomLineageEdge = memo(({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  data,
}) => {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetPosition,
    targetX,
    targetY,
  });

  const isView = data?.dependency_type === 'VIEW_REFERENCE';
  const label = data?.constraint_name || (isView ? 'VIEW_SELECT' : 'FK');

  return (
    <>
      <BaseEdge id={id} path={edgePath} style={style} markerEnd={markerEnd} />
      {label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'all',
            }}
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-medium shadow-xs border whitespace-nowrap transition-transform hover:scale-110 ${
              isView
                ? 'bg-white text-emerald-700 border-emerald-200'
                : 'bg-white text-blue-700 border-blue-200'
            }`}
            title={`${data?.dependency_type || 'DEPENDENCY'}${data?.constraint_name ? `: ${data.constraint_name}` : ''}`}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

CustomLineageEdge.displayName = 'CustomLineageEdge';

const nodeTypes = {
  tableNode: TableOrViewNode,
  viewNode: TableOrViewNode,
  lineageNode: TableOrViewNode,
};

const edgeTypes = {
  selfLoop: SelfLoopEdge,
  customEdge: CustomLineageEdge,
};

export default function LineageGraph({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onNodeClick,
  onPaneClick,
  reactFlowInstanceRef,
}) {
  return (
    <div className="w-full h-full min-h-[580px] bg-slate-50/70 border border-slate-200/80 rounded-xl overflow-hidden relative shadow-xs">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onInit={(instance) => {
          if (reactFlowInstanceRef) {
            reactFlowInstanceRef.current = instance;
          }
          setTimeout(() => {
            instance.fitView({ padding: 0.12, duration: 250 });
          }, 80);
        }}
        fitView
        fitViewOptions={{ padding: 0.12 }}
        minZoom={0.3}
        maxZoom={2.0}
        nodesDraggable={true}
        nodesConnectable={false}
        elementsSelectable={true}
        autoPanOnNodeDrag={true}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          color="#cbd5e1"
          gap={20}
          size={1}
          style={{ backgroundColor: '#f8fafc' }}
        />
        <Controls
          showInteractive={false}
          className="!bg-white !border !border-slate-200 !shadow-xs !rounded-lg overflow-hidden"
        />
        <MiniMap
          nodeColor={(n) => {
            if (n.data?.type === 'VIEW') return '#16a34a';
            if (n.data?.criticality === 'HIGH') return '#e11d48';
            return '#2563eb';
          }}
          maskColor="rgba(248, 250, 252, 0.7)"
          className="!bg-white !border !border-slate-200 !rounded-lg !shadow-xs"
          zoomable
          pannable
        />
      </ReactFlow>
    </div>
  );
}

export function layoutLineageGraph(rawNodes = [], rawEdges = []) {
  if (!rawNodes || rawNodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const regularEdges = rawEdges.filter((e) => String(e.source) !== String(e.target));
  const nodeIds = rawNodes.map((n) => String(n.id));

  const inDegree = {};
  const adj = {};
  nodeIds.forEach((id) => {
    inDegree[id] = 0;
    adj[id] = [];
  });

  regularEdges.forEach((e) => {
    const s = String(e.source);
    const t = String(e.target);
    if (adj[s]) adj[s].push(t);
    if (inDegree[t] !== undefined) inDegree[t] = (inDegree[t] || 0) + 1;
  });

  const tier = {};
  nodeIds.forEach((id) => {
    tier[id] = 0;
  });

  const maxIterations = Math.max(1, nodeIds.length);
  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;
    regularEdges.forEach((e) => {
      const s = String(e.source);
      const t = String(e.target);
      if (tier[s] !== undefined && tier[t] !== undefined) {
        if (tier[s] + 1 > tier[t]) {
          tier[t] = tier[s] + 1;
          changed = true;
        }
      }
    });
    if (!changed) break;
  }

  const tierGroups = {};
  nodeIds.forEach((id) => {
    const t = tier[id] || 0;
    if (!tierGroups[t]) tierGroups[t] = [];
    tierGroups[t].push(id);
  });

  Object.keys(tierGroups).forEach((t) => {
    tierGroups[t].sort((a, b) => {
      const nameA = rawNodes.find((n) => String(n.id) === a)?.data?.name || a;
      const nameB = rawNodes.find((n) => String(n.id) === b)?.data?.name || b;
      return nameA.localeCompare(nameB);
    });
  });

  const X_SPACING = 310;
  const Y_SPACING = 175;
  const START_X = 50;
  const START_Y = 50;

  const maxTierCount = Math.max(...Object.values(tierGroups).map((g) => g.length), 1);

  const positions = {};
  Object.keys(tierGroups)
    .map(Number)
    .sort((a, b) => a - b)
    .forEach((t) => {
      const group = tierGroups[t];
      const tierVerticalOffset = ((maxTierCount - group.length) * Y_SPACING) / 2;

      group.forEach((id, index) => {
        positions[id] = {
          x: START_X + t * X_SPACING,
          y: START_Y + tierVerticalOffset + index * Y_SPACING,
        };
      });
    });

  const formattedNodes = rawNodes.map((n) => {
    const id = String(n.id);
    const pos = positions[id] || { x: 0, y: 0 };
    const isView = (n.data?.type || '').toUpperCase() === 'VIEW';

    const upCount = rawEdges.filter((e) => String(e.target) === id && String(e.source) !== id).length;
    const downCount = rawEdges.filter((e) => String(e.source) === id && String(e.target) !== id).length;

    return {
      id,
      type: isView ? 'viewNode' : 'tableNode',
      position: pos,
      data: {
        ...n.data,
        upstreamCount: upCount,
        downstreamCount: downCount,
      },
    };
  });

  const formattedEdges = rawEdges.map((e) => {
    const isSelf = String(e.source) === String(e.target);
    const isView = e.data?.dependency_type === 'VIEW_REFERENCE';
    const color = isView ? '#16a34a' : '#2563eb';

    if (isSelf) {
      return {
        id: String(e.id),
        source: String(e.source),
        target: String(e.target),
        type: 'selfLoop',
        data: e.data,
        style: {
          stroke: color,
          strokeWidth: 2,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color,
          width: 14,
          height: 14,
        },
      };
    }

    return {
      id: String(e.id),
      source: String(e.source),
      target: String(e.target),
      type: 'customEdge',
      data: e.data,
      style: {
        stroke: color,
        strokeWidth: 2,
        strokeDasharray: isView ? '5 4' : undefined,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color,
        width: 14,
        height: 14,
      },
    };
  });

  return { nodes: formattedNodes, edges: formattedEdges };
}
