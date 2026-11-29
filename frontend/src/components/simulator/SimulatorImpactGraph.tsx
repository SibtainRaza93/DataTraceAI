import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { GitBranch, Maximize2 } from 'lucide-react';
import type { SchemaInspectionData } from '../../types/api';
import type {
  ImpactAnalysisResult,
  ImpactedAssetDetail,
} from '../../types/simulator';
import AssetNode, { type AssetNodeData } from '../lineage/AssetNode';

export interface SimulatorImpactGraphProps {
  schema: SchemaInspectionData;
  result: ImpactAnalysisResult;
}

const nodeTypes = {
  asset: AssetNode,
};

const ASSET_POSITIONS: Record<string, { x: number; y: number }> = {
  customers: { x: 40, y: 60 },
  products: { x: 40, y: 260 },
  orders: { x: 310, y: 60 },
  order_items: { x: 580, y: 260 },
  payments: { x: 580, y: 60 },
  order_summary: { x: 850, y: 150 },
  sales_report: { x: 1120, y: 150 },
};

function stripSchemaPrefix(fullName: string): string {
  const idx = fullName.indexOf('.');
  return idx >= 0 ? fullName.slice(idx + 1) : fullName;
}

function SimulatorImpactGraphInner({
  schema,
  result,
}: SimulatorImpactGraphProps) {
  const { fitView } = useReactFlow();
  const [focusedDetail, setFocusedDetail] = useState<string | null>(null);

  const allAssets = useMemo(
    () => [...schema.tables, ...schema.views],
    [schema],
  );

  const { targetName, directMap, indirectMap } = useMemo(() => {
    const tName = stripSchemaPrefix(result.target_asset.asset_name);
    const dMap = new Map<string, ImpactedAssetDetail>();
    const iMap = new Map<string, ImpactedAssetDetail>();

    result.direct_impacts.forEach((imp) => {
      dMap.set(stripSchemaPrefix(imp.impacted_asset_name), imp);
    });
    result.indirect_impacts.forEach((imp) => {
      iMap.set(stripSchemaPrefix(imp.impacted_asset_name), imp);
    });

    return { targetName: tName, directMap: dMap, indirectMap: iMap };
  }, [result]);

  const computedNodes = useMemo<Node<AssetNodeData>[]>(() => {
    return allAssets.map((asset, index) => {
      const name = asset.asset_name;
      const directInfo = directMap.get(name);
      const indirectInfo = indirectMap.get(name);

      let impactRole: AssetNodeData['impactRole'] = 'unaffected';
      let impactStatus: AssetNodeData['impactStatus'];
      let hopDepth: number | undefined;

      if (name === targetName) {
        impactRole = 'target';
      } else if (directInfo) {
        impactRole = 'direct';
        impactStatus = directInfo.impact_status;
        hopDepth = directInfo.hop_depth;
      } else if (indirectInfo) {
        impactRole = 'indirect';
        impactStatus = indirectInfo.impact_status;
        hopDepth = indirectInfo.hop_depth;
      }

      return {
        id: name,
        type: 'asset',
        position: ASSET_POSITIONS[name] ?? {
          x: 60 + (index % 3) * 260,
          y: 60 + Math.floor(index / 3) * 180,
        },
        data: {
          assetName: name,
          assetType: asset.asset_type,
          columnCount: asset.column_count,
          selectionStatus: impactRole === 'unaffected' ? 'dimmed' : 'normal',
          hopDepth,
          impactRole,
          impactStatus,
        },
      };
    });
  }, [allAssets, targetName, directMap, indirectMap]);

  const computedEdges = useMemo<Edge[]>(() => {
    const activeNodes = new Set<string>([
      targetName,
      ...directMap.keys(),
      ...indirectMap.keys(),
    ]);
    const impactedTargets = new Set<string>([
      ...directMap.keys(),
      ...indirectMap.keys(),
    ]);

    const edges: Edge[] = [];

    schema.foreign_keys.forEach((fk) => {
      const isImpactedEdge =
        activeNodes.has(fk.source_table) &&
        impactedTargets.has(fk.target_table);
      const targetDetail =
        directMap.get(fk.target_table) ?? indirectMap.get(fk.target_table);
      const isConfirmed =
        isImpactedEdge && targetDetail?.impact_status === 'CONFIRMED_FAILURE';

      const strokeColor = isImpactedEdge
        ? isConfirmed
          ? '#dc2626'
          : '#d97706'
        : '#cbd5e1';

      edges.push({
        id:
          fk.constraint_name ||
          `sim-fk-${fk.source_table}-${fk.target_table}-${fk.source_column}`,
        source: fk.source_table,
        target: fk.target_table,
        type: 'smoothstep',
        label: 'FK',
        animated: isImpactedEdge,
        style: {
          stroke: strokeColor,
          strokeWidth: isImpactedEdge ? 2.5 : 1.5,
          opacity: isImpactedEdge ? 1 : 0.2,
        },
        labelStyle: {
          fontSize: 10,
          fontWeight: 600,
          fill: isImpactedEdge ? strokeColor : '#94a3b8',
        },
        labelBgStyle: {
          fill: '#ffffff',
          stroke: isImpactedEdge ? strokeColor : '#e2e8f0',
          strokeWidth: 1,
          rx: 4,
          ry: 4,
        },
        labelBgPadding: [4, 2] as [number, number],
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
        },
      });
    });

    schema.view_dependencies.forEach((vd) => {
      const isImpactedEdge =
        activeNodes.has(vd.source_asset) &&
        impactedTargets.has(vd.target_view);
      const targetDetail =
        directMap.get(vd.target_view) ?? indirectMap.get(vd.target_view);
      const isConfirmed =
        isImpactedEdge && targetDetail?.impact_status === 'CONFIRMED_FAILURE';

      const strokeColor = isImpactedEdge
        ? isConfirmed
          ? '#dc2626'
          : '#7c3aed'
        : '#cbd5e1';

      edges.push({
        id: `sim-view-${vd.source_asset}-${vd.target_view}`,
        source: vd.source_asset,
        target: vd.target_view,
        type: 'smoothstep',
        label: 'VIEW',
        animated: isImpactedEdge,
        style: {
          stroke: strokeColor,
          strokeWidth: isImpactedEdge ? 2.5 : 1.5,
          strokeDasharray: isImpactedEdge ? undefined : '4 4',
          opacity: isImpactedEdge ? 1 : 0.2,
        },
        labelStyle: {
          fontSize: 10,
          fontWeight: 600,
          fill: isImpactedEdge ? strokeColor : '#94a3b8',
        },
        labelBgStyle: {
          fill: '#ffffff',
          stroke: isImpactedEdge ? strokeColor : '#e2e8f0',
          strokeWidth: 1,
          rx: 4,
          ry: 4,
        },
        labelBgPadding: [4, 2] as [number, number],
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
        },
      });
    });

    return edges;
  }, [schema, targetName, directMap, indirectMap]);

  const [nodes, setNodes, onNodesChange] =
    useNodesState<Node<AssetNodeData>>(computedNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(computedEdges);

  useEffect(() => {
    setNodes(computedNodes);
    setEdges(computedEdges);
    setFocusedDetail(null);
    const timer = setTimeout(() => {
      fitView({ padding: 0.18, duration: 250 });
    }, 60);
    return () => clearTimeout(timer);
  }, [computedNodes, computedEdges, setNodes, setEdges, fitView]);

  const handleFitView = useCallback(() => {
    fitView({ padding: 0.18, duration: 250 });
  }, [fitView]);

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: Node<AssetNodeData>) => {
      const name = node.id;
      if (name === targetName) {
        setFocusedDetail(
          `Target Asset: ${schema.schema_name}.${name} (${result.change_type.replace(/_/g, ' ')})`,
        );
        return;
      }
      const imp = directMap.get(name) ?? indirectMap.get(name);
      if (imp) {
        setFocusedDetail(
          `${imp.impacted_asset_name} — ${imp.impact_status.replace(/_/g, ' ')} (Hop ${imp.hop_depth}): ${imp.reason}`,
        );
      } else {
        setFocusedDetail(
          `${schema.schema_name}.${name} — Unaffected by this simulated change.`,
        );
      }
    },
    [targetName, directMap, indirectMap, schema.schema_name, result.change_type],
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-blue-600" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
            Interactive Blast-Radius Lineage Graph
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
            Target
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            Direct Impact
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-purple-500" />
            Indirect Impact
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            Unaffected
          </span>

          <button
            type="button"
            onClick={handleFitView}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <Maximize2 className="h-3 w-3" />
            Fit View
          </button>
        </div>
      </div>

      {focusedDetail && (
        <div className="border-b border-blue-100 bg-blue-50/70 px-4 py-2 text-xs text-blue-900">
          {focusedDetail}
        </div>
      )}

      <div className="h-[340px] w-full bg-slate-50/50 sm:h-[380px]">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={handleNodeClick}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.18 }}
          minZoom={0.4}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={18}
            size={1}
            color="#cbd5e1"
          />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}

export default function SimulatorImpactGraph(
  props: SimulatorImpactGraphProps,
) {
  return (
    <ReactFlowProvider>
      <SimulatorImpactGraphInner {...props} />
    </ReactFlowProvider>
  );
}
