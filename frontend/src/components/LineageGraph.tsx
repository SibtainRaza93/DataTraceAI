import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';

import '@xyflow/react/dist/style.css';

import type { SchemaInspectionData } from '../types/api';
import type { TraversalResult } from '../utils/lineageTraversal';
import AssetNode, { type AssetNodeData } from './lineage/AssetNode';
import { Maximize2, RotateCcw } from 'lucide-react';

export interface LineageGraphProps {
  schema: SchemaInspectionData;
  selectedAsset: string | null;
  traversal: TraversalResult;
  filterType: 'ALL' | 'TABLE' | 'VIEW';
  searchQuery: string;
  onSelectAsset: (assetName: string) => void;
  onClearSelection: () => void;
}

const nodeTypes = {
  asset: AssetNode,
};

// Strategic Left-to-Right Layered Layout
const ASSET_POSITIONS: Record<string, { x: number; y: number }> = {
  customers: { x: 40, y: 60 },
  products: { x: 40, y: 280 },
  orders: { x: 320, y: 60 },
  order_items: { x: 600, y: 280 },
  payments: { x: 600, y: 60 },
  order_summary: { x: 880, y: 160 },
  sales_report: { x: 1160, y: 160 },
};

function LineageGraphInner({
  schema,
  selectedAsset,
  traversal,
  filterType,
  searchQuery,
  onSelectAsset,
  onClearSelection,
}: LineageGraphProps) {
  const { fitView } = useReactFlow();
  const initialFitRef = useRef(false);

  // Combine tables & views from schema
  const allAssets = useMemo(
    () => [...schema.tables, ...schema.views],
    [schema]
  );

  // Compute graph nodes
  const graphNodes = useMemo<Node<AssetNodeData>[]>(() => {
    const query = searchQuery.trim().toLowerCase();

    return allAssets.map((asset) => {
      const isSelected = selectedAsset === asset.asset_name;
      const isUpstream = traversal.allUpstream.includes(asset.asset_name);
      const isDownstream = traversal.allDownstream.includes(asset.asset_name);

      let selectionStatus: AssetNodeData['selectionStatus'] = 'normal';
      if (selectedAsset) {
        if (isSelected) {
          selectionStatus = 'selected';
        } else if (isUpstream) {
          selectionStatus = 'upstream';
        } else if (isDownstream) {
          selectionStatus = 'downstream';
        } else {
          selectionStatus = 'dimmed';
        }
      }

      // Check if filter matches
      const isTypeMatch =
        filterType === 'ALL' || asset.asset_type === filterType;

      // Check search match
      const isSearchMatch =
        query.length > 0 &&
        (asset.asset_name.toLowerCase().includes(query) ||
          asset.columns.some((col) =>
            col.column_name.toLowerCase().includes(query)
          ));

      const hopDepth = isUpstream
        ? traversal.upstreamHops[asset.asset_name]?.hopDepth
        : isDownstream
          ? traversal.downstreamHops[asset.asset_name]?.hopDepth
          : undefined;

      return {
        id: asset.asset_name,
        type: 'asset',
        position: ASSET_POSITIONS[asset.asset_name] ?? { x: 100, y: 100 },
        hidden: !isTypeMatch,
        data: {
          assetName: asset.asset_name,
          assetType: asset.asset_type,
          columnCount: asset.column_count,
          selectionStatus,
          hopDepth,
          isSearchResult: isSearchMatch,
        },
      };
    });
  }, [allAssets, selectedAsset, traversal, filterType, searchQuery]);

  // Compute graph edges
  const graphEdges = useMemo<Edge[]>(() => {
    const edges: Edge[] = [];
    const hasSelection = Boolean(selectedAsset);

    // Foreign key edges
    schema.foreign_keys.forEach((fk) => {
      const edgeId = fk.constraint_name || `fk-${fk.source_table}-${fk.target_table}`;
      const isRelated = traversal.relatedEdgeIds.has(edgeId);

      const isHidden =
        filterType !== 'ALL' &&
        allAssets.some(
          (a) =>
            (a.asset_name === fk.source_table || a.asset_name === fk.target_table) &&
            a.asset_type !== filterType
        );

      edges.push({
        id: edgeId,
        source: fk.source_table,
        target: fk.target_table,
        type: 'smoothstep',
        label: 'FK',
        hidden: isHidden,
        animated: isRelated,
        style: {
          stroke: hasSelection
            ? isRelated
              ? '#2563eb'
              : '#e2e8f0'
            : '#2563eb',
          strokeWidth: isRelated ? 2.8 : 1.8,
          opacity: hasSelection ? (isRelated ? 1 : 0.2) : 1,
        },
        labelStyle: {
          fontSize: 10,
          fontWeight: 600,
          fill: hasSelection && !isRelated ? '#94a3b8' : '#1d4ed8',
        },
        labelBgStyle: {
          fill: '#eff6ff',
          stroke: hasSelection && !isRelated ? '#e2e8f0' : '#bfdbfe',
          strokeWidth: 1,
          rx: 4,
          ry: 4,
        },
        labelBgPadding: [4, 2] as [number, number],
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: hasSelection
            ? isRelated
              ? '#2563eb'
              : '#cbd5e1'
            : '#2563eb',
          width: isRelated ? 18 : 14,
          height: isRelated ? 18 : 14,
        },
      });
    });

    // View dependency edges
    schema.view_dependencies.forEach((vd) => {
      const edgeId = `view-dep-${vd.source_asset}-${vd.target_view}`;
      const isRelated = traversal.relatedEdgeIds.has(edgeId);

      const isHidden =
        filterType !== 'ALL' &&
        allAssets.some(
          (a) =>
            (a.asset_name === vd.source_asset || a.asset_name === vd.target_view) &&
            a.asset_type !== filterType
        );

      edges.push({
        id: edgeId,
        source: vd.source_asset,
        target: vd.target_view,
        type: 'smoothstep',
        label: 'VIEW',
        hidden: isHidden,
        animated: isRelated,
        style: {
          stroke: hasSelection
            ? isRelated
              ? '#16a34a'
              : '#e2e8f0'
            : '#16a34a',
          strokeWidth: isRelated ? 2.8 : 1.8,
          strokeDasharray: '6 4',
          opacity: hasSelection ? (isRelated ? 1 : 0.2) : 1,
        },
        labelStyle: {
          fontSize: 10,
          fontWeight: 600,
          fill: hasSelection && !isRelated ? '#94a3b8' : '#15803d',
        },
        labelBgStyle: {
          fill: '#f0fdf4',
          stroke: hasSelection && !isRelated ? '#e2e8f0' : '#bbf7d0',
          strokeWidth: 1,
          rx: 4,
          ry: 4,
        },
        labelBgPadding: [4, 2] as [number, number],
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: hasSelection
            ? isRelated
              ? '#16a34a'
              : '#cbd5e1'
            : '#16a34a',
          width: isRelated ? 18 : 14,
          height: isRelated ? 18 : 14,
        },
      });
    });

    return edges;
  }, [schema, traversal, selectedAsset, filterType, allAssets]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<AssetNodeData>>(graphNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(graphEdges);

  // Sync state when props change
  useEffect(() => {
    setNodes(graphNodes);
  }, [graphNodes, setNodes]);

  useEffect(() => {
    setEdges(graphEdges);
  }, [graphEdges, setEdges]);

  // Initial fit view
  useEffect(() => {
    if (!initialFitRef.current && nodes.length > 0) {
      initialFitRef.current = true;
      const timer = setTimeout(() => {
        void fitView({ padding: 0.18, duration: 250 });
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [fitView, nodes.length]);

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      onSelectAsset(node.id);
    },
    [onSelectAsset]
  );

  const handlePaneClick = useCallback(() => {
    onClearSelection();
  }, [onClearSelection]);

  const handleFitView = useCallback(() => {
    void fitView({ padding: 0.18, duration: 300 });
  }, [fitView]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Top Header & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <div>
          <h3 className="font-semibold text-slate-900">
            Interactive Lineage Canvas
          </h3>
          <p className="text-xs text-slate-500">
            {allAssets.length} assets · {schema.foreign_keys.length + schema.view_dependencies.length} dependencies
            {selectedAsset && (
              <span className="ml-2 font-medium text-blue-600">
                (Focus: {selectedAsset})
              </span>
            )}
          </p>
        </div>

        {/* Canvas Quick Controls */}
        <div className="flex items-center gap-2">
          {selectedAsset && (
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900"
              title="Reset selection"
            >
              <RotateCcw className="h-3 w-3 text-slate-500" />
              <span>Reset Selection</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleFitView}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900"
            title="Fit view to canvas"
          >
            <Maximize2 className="h-3 w-3 text-slate-500" />
            <span>Fit View</span>
          </button>
        </div>
      </div>

      {/* Legend & Focus Traversal Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-blue-300 bg-blue-50" />
            <span className="text-slate-700">Table</span>
          </span>

          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-green-300 bg-green-50" />
            <span className="text-slate-700">View</span>
          </span>

          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-blue-600" />
            <span className="text-slate-700">Foreign Key</span>
          </span>

          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-green-600" />
            <span className="text-slate-700">View Dependency</span>
          </span>
        </div>

        {selectedAsset && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <span className="font-medium text-amber-900">Upstream ({traversal.allUpstream.length})</span>
            </span>

            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="font-medium text-emerald-900">Downstream ({traversal.allDownstream.length})</span>
            </span>
          </div>
        )}
      </div>

      {/* Canvas Area */}
      <div style={{ width: '100%', height: 560 }} className="bg-[#f8fafc]">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={handleNodeClick}
          onPaneClick={handlePaneClick}
          fitView
          fitViewOptions={{ padding: 0.18 }}
          minZoom={0.2}
          maxZoom={2.2}
          nodesDraggable
          nodesConnectable={false}
          elementsSelectable
          deleteKeyCode={null}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="#cbd5e1"
          />

          <Controls
            showInteractive={false}
            className="!rounded-lg !border !border-slate-200 !bg-white !shadow-xs"
          />

          <MiniMap
            pannable
            zoomable
            nodeColor={(node) =>
              schema.views.some((view) => view.asset_name === node.id)
                ? '#86efac'
                : '#93c5fd'
            }
            maskColor="rgba(248, 250, 252, 0.7)"
            className="!rounded-lg !border !border-slate-200 !shadow-xs"
          />
        </ReactFlow>
      </div>

      {/* Footer Instructions */}
      <div className="flex flex-wrap items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-xs text-slate-500">
        <div>
          Click a node to inspect dependencies · Drag nodes to reposition · Scroll or pinch to zoom
        </div>
        <div className="font-mono text-[11px] text-slate-400">
          Simulated Lineage Graph · {schema.schema_name}
        </div>
      </div>
    </div>
  );
}

export default function LineageGraph(props: LineageGraphProps) {
  return (
    <ReactFlowProvider>
      <LineageGraphInner {...props} />
    </ReactFlowProvider>
  );
}
