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
      ? 'bg-error-container text-on-error-container'
      : crit === 'LOW'
      ? 'bg-secondary/15 text-secondary'
      : 'bg-surface-container-high text-tertiary';

  return (
    <div
      className={`w-[240px] rounded-xl bg-surface-container-lowest shadow-md transition-all duration-200 select-none
        ${isSelected
          ? 'ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xl scale-[1.02]'
          : 'hover:shadow-lg'
        }
        ${isDimmed ? 'opacity-30 grayscale-[50%]' : 'opacity-100'}
        ${isMatchingSearch ? 'ring-2 ring-secondary' : ''}
      `}
    >
      {/* Target handle on Left */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-primary !border-2 !border-white !-left-1.5 transition-transform hover:scale-125"
      />

      {/* Header */}
      <div
        className={`px-3 py-2 flex items-center justify-between rounded-t-xl transition-colors
          ${isSelected
            ? isView ? 'bg-secondary text-on-secondary' : 'bg-primary text-on-primary'
            : isView ? 'bg-secondary/15 text-secondary' : 'bg-surface-container text-on-surface'
          }
        `}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="material-symbols-outlined text-[19px] shrink-0">
            {isView ? 'view_quilt' : 'table_chart'}
          </span>
          <span className="font-code-md text-code-md font-semibold truncate text-[13px]" title={data?.name}>
            {data?.name}
          </span>
        </div>
        <span
          className={`font-code-sm text-code-sm px-1.5 py-0.5 rounded font-bold shrink-0 text-[11px]
            ${isSelected
              ? 'bg-white/20 text-white'
              : isView
              ? 'bg-secondary text-on-secondary'
              : 'bg-surface-container-high text-tertiary'
            }
          `}
        >
          {isView ? 'VIEW' : 'TABLE'}
        </span>
      </div>

      {/* Body */}
      <div className="p-2.5 flex flex-col gap-1.5 font-code-sm text-code-sm">
        <div className="flex items-center justify-between px-1 text-tertiary">
          <span className="text-[11px]">Schema</span>
          <span className="font-semibold text-on-surface text-[12px]">{data?.schema_name || 'public'}</span>
        </div>

        <div className="flex items-center justify-between px-1">
          <span className="text-tertiary text-[11px]">Criticality</span>
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${critColor}`}>
            {crit}
          </span>
        </div>

        {/* Link count badges */}
        {(data?.upstreamCount !== undefined || data?.downstreamCount !== undefined) && (
          <div className="flex items-center justify-between px-1 pt-1.5 border-t border-surface-container-high text-[11px] text-tertiary">
            <span className="font-medium text-on-surface-variant">{data.upstreamCount ?? 0} upstream</span>
            <span className="text-outline">•</span>
            <span className="font-medium text-primary">{data.downstreamCount ?? 0} downstream</span>
          </div>
        )}
      </div>

      {/* Source handle on Right */}
      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-primary !border-2 !border-white !-right-1.5 transition-transform hover:scale-125"
      />
    </div>
  );
});

TableOrViewNode.displayName = 'TableOrViewNode';

// ─── Custom Self-Loop Edge Component ──────────────────────────────────────────

const SelfLoopEdge = memo(({ id, sourceX, sourceY, style, markerEnd, data }) => {
  // Loop from right handle upward and back into left or right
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
          className="px-1.5 py-0.5 rounded bg-surface-container-lowest text-[10px] font-mono font-semibold text-primary shadow-sm border border-primary/20 whitespace-nowrap"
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
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold shadow-sm border transition-transform hover:scale-110 whitespace-nowrap
              ${isView
                ? 'bg-surface-container-lowest text-secondary border-secondary/30'
                : 'bg-surface-container-lowest text-primary border-primary/30'
              }
            `}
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

// ─── Node & Edge Types Registries ─────────────────────────────────────────────

const nodeTypes = {
  tableNode: TableOrViewNode,
  viewNode: TableOrViewNode,
  lineageNode: TableOrViewNode,
};

const edgeTypes = {
  selfLoop: SelfLoopEdge,
  customEdge: CustomLineageEdge,
};

// ─── Main Graph Component ─────────────────────────────────────────────────────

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
    <div className="w-full h-full min-h-[580px] bg-surface-bright rounded-xl overflow-hidden relative">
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
          color="#cbdbf5"
          gap={20}
          size={1}
          style={{ backgroundColor: '#f8f9ff' }}
        />
        <Controls
          showInteractive={false}
          className="!bg-surface-container-lowest !border-none !shadow-md !rounded-lg overflow-hidden"
        />
        <MiniMap
          nodeColor={(n) => {
            if (n.data?.type === 'VIEW') return '#006b5f';
            if (n.data?.criticality === 'HIGH') return '#ba1a1a';
            return '#4648d4';
          }}
          maskColor="rgba(248, 249, 255, 0.7)"
          className="!bg-surface-container-lowest !border !border-surface-container-high !rounded-lg !shadow-md"
          zoomable
          pannable
        />
      </ReactFlow>
    </div>
  );
}

// ─── Deterministic Topological Dependency Layout Helper ───────────────────────

export function layoutLineageGraph(rawNodes = [], rawEdges = []) {
  if (!rawNodes || rawNodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  // 1. Separate regular edges and self-loop edges
  const regularEdges = rawEdges.filter((e) => String(e.source) !== String(e.target));
  const nodeIds = rawNodes.map((n) => String(n.id));

  // 2. Build adjacency & in-degree map for regular edges only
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

  // 3. Compute topological tiers (handling cycles safely via bounded iterations)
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

  // 4. Group nodes by tier
  const tierGroups = {};
  nodeIds.forEach((id) => {
    const t = tier[id] || 0;
    if (!tierGroups[t]) tierGroups[t] = [];
    tierGroups[t].push(id);
  });

  // Sort nodes alphabetically within tier for deterministic repeatability
  Object.keys(tierGroups).forEach((t) => {
    tierGroups[t].sort((a, b) => {
      const nameA = rawNodes.find((n) => String(n.id) === a)?.data?.name || a;
      const nameB = rawNodes.find((n) => String(n.id) === b)?.data?.name || b;
      return nameA.localeCompare(nameB);
    });
  });

  // 5. Assign coordinates with vertical centering across tiers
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
      // Vertically center smaller tiers relative to the deepest tier
      const tierVerticalOffset = ((maxTierCount - group.length) * Y_SPACING) / 2;

      group.forEach((id, index) => {
        positions[id] = {
          x: START_X + t * X_SPACING,
          y: START_Y + tierVerticalOffset + index * Y_SPACING,
        };
      });
    });

  // 6. Format formatted nodes
  const formattedNodes = rawNodes.map((n) => {
    const id = String(n.id);
    const pos = positions[id] || { x: 0, y: 0 };
    const isView = (n.data?.type || '').toUpperCase() === 'VIEW';

    // Compute direct up/down counts for hints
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

  // 7. Format formatted edges
  const formattedEdges = rawEdges.map((e) => {
    const isSelf = String(e.source) === String(e.target);
    const isView = e.data?.dependency_type === 'VIEW_REFERENCE';
    const isFK = e.data?.dependency_type === 'FOREIGN_KEY';

    const color = isView ? '#006b5f' : '#4648d4';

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
