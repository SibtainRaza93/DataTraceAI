import type { SchemaInspectionData } from '../types/api';

export interface LineageGraphEdge {
  id: string;
  source: string;
  target: string;
  type: 'FOREIGN_KEY' | 'VIEW_DEPENDENCY';
  label?: string;
  sourceColumn?: string;
  targetColumn?: string;
  constraintName?: string;
}

export interface LineageHopInfo {
  assetName: string;
  hopDepth: number;
  path: string[];
  dependencyType: 'FOREIGN_KEY' | 'VIEW_DEPENDENCY';
}

export interface TraversalResult {
  selectedAsset: string | null;
  directUpstream: string[];
  indirectUpstream: string[];
  allUpstream: string[];
  directDownstream: string[];
  indirectDownstream: string[];
  allDownstream: string[];
  allRelatedNodes: Set<string>;
  relatedEdgeIds: Set<string>;
  upstreamHops: Record<string, LineageHopInfo>;
  downstreamHops: Record<string, LineageHopInfo>;
}

/**
 * Builds normalized graph edges from catalog schema data.
 */
export function buildLineageEdges(schema: SchemaInspectionData): LineageGraphEdge[] {
  const edges: LineageGraphEdge[] = [];

  // Foreign keys: source_table -> target_table
  // (the target table depends on the source table)
  schema.foreign_keys.forEach((fk) => {
    edges.push({
      id: fk.constraint_name || `fk-${fk.source_table}-${fk.target_table}-${fk.source_column}`,
      source: fk.source_table,
      target: fk.target_table,
      type: 'FOREIGN_KEY',
      label: 'FK',
      sourceColumn: fk.source_column,
      targetColumn: fk.target_column,
      constraintName: fk.constraint_name,
    });
  });

  // View dependencies: source_asset -> target_view
  // (the target view depends on the source asset)
  schema.view_dependencies.forEach((vd) => {
    edges.push({
      id: `view-dep-${vd.source_asset}-${vd.target_view}`,
      source: vd.source_asset,
      target: vd.target_view,
      type: 'VIEW_DEPENDENCY',
      label: 'VIEW',
    });
  });

  return edges;
}

/**
 * Traverses upstream and downstream dependencies centered on `selectedAsset`
 * with cycle detection and BFS shortest-hop depth tracking.
 */
export function traverseLineage(
  selectedAsset: string | null,
  edges: LineageGraphEdge[],
  maxDepth = 15
): TraversalResult {
  if (!selectedAsset) {
    return {
      selectedAsset: null,
      directUpstream: [],
      indirectUpstream: [],
      allUpstream: [],
      directDownstream: [],
      indirectDownstream: [],
      allDownstream: [],
      allRelatedNodes: new Set(),
      relatedEdgeIds: new Set(),
      upstreamHops: {},
      downstreamHops: {},
    };
  }

  // Build adjacency maps
  // Upstream: incoming edges (edges where edge.target === node -> edge.source is upstream)
  const incomingMap: Record<string, LineageGraphEdge[]> = {};
  // Downstream: outgoing edges (edges where edge.source === node -> edge.target is downstream)
  const outgoingMap: Record<string, LineageGraphEdge[]> = {};

  edges.forEach((edge) => {
    if (!incomingMap[edge.target]) incomingMap[edge.target] = [];
    incomingMap[edge.target]!.push(edge);

    if (!outgoingMap[edge.source]) outgoingMap[edge.source] = [];
    outgoingMap[edge.source]!.push(edge);
  });

  const directUpstream: string[] = [];
  const indirectUpstream: string[] = [];
  const directDownstream: string[] = [];
  const indirectDownstream: string[] = [];
  const relatedEdgeIds = new Set<string>();

  // Upstream BFS traversal (finding nodes that feed INTO selectedAsset)
  const upstreamHops: Record<string, LineageHopInfo> = {};
  const upstreamQueue: Array<{
    node: string;
    depth: number;
    path: string[];
    lastEdgeType: 'FOREIGN_KEY' | 'VIEW_DEPENDENCY';
  }> = [];

  const visitedUpstream = new Set<string>([selectedAsset]);

  // Initial direct incoming
  (incomingMap[selectedAsset] || []).forEach((edge) => {
    relatedEdgeIds.add(edge.id);
    if (!visitedUpstream.has(edge.source)) {
      visitedUpstream.add(edge.source);
      directUpstream.push(edge.source);
      upstreamHops[edge.source] = {
        assetName: edge.source,
        hopDepth: 1,
        path: [selectedAsset, edge.source],
        dependencyType: edge.type,
      };
      upstreamQueue.push({
        node: edge.source,
        depth: 1,
        path: [selectedAsset, edge.source],
        lastEdgeType: edge.type,
      });
    }
  });

  while (upstreamQueue.length > 0) {
    const current = upstreamQueue.shift()!;
    if (current.depth >= maxDepth) continue;

    const incoming = incomingMap[current.node] || [];
    incoming.forEach((edge) => {
      relatedEdgeIds.add(edge.id);
      if (!visitedUpstream.has(edge.source)) {
        visitedUpstream.add(edge.source);
        indirectUpstream.push(edge.source);
        const nextDepth = current.depth + 1;
        const nextPath = [...current.path, edge.source];
        upstreamHops[edge.source] = {
          assetName: edge.source,
          hopDepth: nextDepth,
          path: nextPath,
          dependencyType: edge.type,
        };
        upstreamQueue.push({
          node: edge.source,
          depth: nextDepth,
          path: nextPath,
          lastEdgeType: edge.type,
        });
      }
    });
  }

  // Downstream BFS traversal (finding nodes that depend ON selectedAsset)
  const downstreamHops: Record<string, LineageHopInfo> = {};
  const downstreamQueue: Array<{
    node: string;
    depth: number;
    path: string[];
    lastEdgeType: 'FOREIGN_KEY' | 'VIEW_DEPENDENCY';
  }> = [];

  const visitedDownstream = new Set<string>([selectedAsset]);

  // Initial direct outgoing
  (outgoingMap[selectedAsset] || []).forEach((edge) => {
    relatedEdgeIds.add(edge.id);
    if (!visitedDownstream.has(edge.target)) {
      visitedDownstream.add(edge.target);
      directDownstream.push(edge.target);
      downstreamHops[edge.target] = {
        assetName: edge.target,
        hopDepth: 1,
        path: [selectedAsset, edge.target],
        dependencyType: edge.type,
      };
      downstreamQueue.push({
        node: edge.target,
        depth: 1,
        path: [selectedAsset, edge.target],
        lastEdgeType: edge.type,
      });
    }
  });

  while (downstreamQueue.length > 0) {
    const current = downstreamQueue.shift()!;
    if (current.depth >= maxDepth) continue;

    const outgoing = outgoingMap[current.node] || [];
    outgoing.forEach((edge) => {
      relatedEdgeIds.add(edge.id);
      if (!visitedDownstream.has(edge.target)) {
        visitedDownstream.add(edge.target);
        indirectDownstream.push(edge.target);
        const nextDepth = current.depth + 1;
        const nextPath = [...current.path, edge.target];
        downstreamHops[edge.target] = {
          assetName: edge.target,
          hopDepth: nextDepth,
          path: nextPath,
          dependencyType: edge.type,
        };
        downstreamQueue.push({
          node: edge.target,
          depth: nextDepth,
          path: nextPath,
          lastEdgeType: edge.type,
        });
      }
    });
  }

  const allUpstream = [...directUpstream, ...indirectUpstream];
  const allDownstream = [...directDownstream, ...indirectDownstream];

  const allRelatedNodes = new Set<string>([
    selectedAsset,
    ...allUpstream,
    ...allDownstream,
  ]);

  return {
    selectedAsset,
    directUpstream,
    indirectUpstream,
    allUpstream,
    directDownstream,
    indirectDownstream,
    allDownstream,
    allRelatedNodes,
    relatedEdgeIds,
    upstreamHops,
    downstreamHops,
  };
}
