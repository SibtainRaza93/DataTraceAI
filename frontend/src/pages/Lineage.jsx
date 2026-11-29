import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useNodesState, useEdgesState } from '@xyflow/react';
import LineageGraph, { layoutLineageGraph } from '../components/LineageGraph';
import { getLineage, getAssetLineage } from '../services/api';

export default function Lineage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [rawGraph, setRawGraph]         = useState({ nodes: [], edges: [], summary: {} });
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState(null);
  const [refreshing, setRefreshing]     = useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const reactFlowInstanceRef = useRef(null);

  const [searchQuery, setSearchQuery]   = useState('');
  const [linkFilter, setLinkFilter]     = useState('all');
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [showInspector, setShowInspector] = useState(true);

  const [inspectorData, setInspectorData]     = useState(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorError, setInspectorError]     = useState(null);
  const inspectorReqId = useRef(0);

  const fetchLineageData = useCallback((preserveSelection = false) => {
    return getLineage()
      .then((data) => {
        const rawNodes = data?.nodes || [];
        const rawEdges = data?.edges || [];
        const summary = data?.summary || { asset_count: rawNodes.length, dependency_count: rawEdges.length };

        setRawGraph({ nodes: rawNodes, edges: rawEdges, summary });

        const layout = layoutLineageGraph(rawNodes, rawEdges);
        setNodes(layout.nodes);
        setEdges(layout.edges);

        const targetParam = searchParams.get('asset') || searchParams.get('id') || searchParams.get('assetId');
        if (targetParam) {
          const matching = rawNodes.find(
            (n) => String(n.id) === targetParam || n.data?.name?.toLowerCase() === targetParam.toLowerCase()
          );
          if (matching) {
            setSelectedNodeId(String(matching.id));
            setShowInspector(true);
            return;
          }
        }

        if (!preserveSelection) {
          const defaultNode = rawNodes.find((n) => n.data?.name === 'customers') || rawNodes[0];
          if (defaultNode) {
            setSelectedNodeId(String(defaultNode.id));
          }
        }
      })
      .catch((err) => {
        setError(err.message || 'Failed to load database lineage graph.');
      });
  }, [searchParams, setNodes, setEdges]);

  useEffect(() => {
    setLoading(true);
    fetchLineageData(false).finally(() => setLoading(false));
  }, [fetchLineageData]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (reactFlowInstanceRef.current) {
        reactFlowInstanceRef.current.fitView({ padding: 0.12, duration: 300 });
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [showInspector]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchLineageData(true).finally(() => setRefreshing(false));
  }, [fetchLineageData]);

  const handleResetLayout = useCallback(() => {
    if (rawGraph.nodes.length === 0) return;
    const layout = layoutLineageGraph(rawGraph.nodes, rawGraph.edges);
    setNodes(layout.nodes);
    setEdges(layout.edges);
    setTimeout(() => {
      if (reactFlowInstanceRef.current) {
        reactFlowInstanceRef.current.fitView({ padding: 0.12, duration: 400 });
      }
    }, 50);
  }, [rawGraph, setNodes, setEdges]);

  const handleFitView = useCallback(() => {
    if (reactFlowInstanceRef.current) {
      reactFlowInstanceRef.current.fitView({ padding: 0.12, duration: 350 });
    }
  }, []);

  useEffect(() => {
    if (!selectedNodeId) {
      setInspectorData(null);
      return;
    }

    const reqId = ++inspectorReqId.current;
    setInspectorLoading(true);
    setInspectorError(null);

    getAssetLineage(selectedNodeId)
      .then((data) => {
        if (reqId !== inspectorReqId.current) return;
        setInspectorData(data);
      })
      .catch((err) => {
        if (reqId !== inspectorReqId.current) return;
        setInspectorError(err.message || 'Failed to load asset details.');
      })
      .finally(() => {
        if (reqId === inspectorReqId.current) setInspectorLoading(false);
      });
  }, [selectedNodeId]);

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();

    setNodes((prevNodes) =>
      prevNodes.map((n) => {
        const isSelected = selectedNodeId && String(n.id) === String(selectedNodeId);
        const nameMatches = q ? n.data?.name?.toLowerCase().includes(q) : false;
        const isDimmed = q ? !nameMatches : false;

        return {
          ...n,
          data: {
            ...n.data,
            isSelected,
            isDimmed,
            isMatchingSearch: q ? nameMatches : false,
          },
        };
      })
    );

    setEdges((prevEdges) =>
      prevEdges.map((e) => {
        const isConnectedToSelected =
          selectedNodeId &&
          (String(e.source) === String(selectedNodeId) || String(e.target) === String(selectedNodeId));

        const edgeType = e.data?.dependency_type;
        const matchesFilter =
          linkFilter === 'all' ||
          (linkFilter === 'FOREIGN_KEY' && edgeType === 'FOREIGN_KEY') ||
          (linkFilter === 'VIEW_REFERENCE' && edgeType === 'VIEW_REFERENCE');

        const isView = edgeType === 'VIEW_REFERENCE';
        const color = isView ? '#16a34a' : '#2563eb';

        return {
          ...e,
          hidden: !matchesFilter,
          style: {
            ...e.style,
            stroke: isConnectedToSelected ? (isView ? '#15803d' : '#1d4ed8') : color,
            strokeWidth: isConnectedToSelected ? 3 : 2,
            opacity: matchesFilter ? (selectedNodeId && !isConnectedToSelected ? 0.35 : 1) : 0,
          },
        };
      })
    );
  }, [selectedNodeId, searchQuery, linkFilter, setNodes, setEdges]);

  const handleNodeClick = useCallback(
    (_, node) => {
      setSelectedNodeId(String(node.id));
      setShowInspector(true);
      setSearchParams({ id: node.id });
    },
    [setSearchParams]
  );

  const handleFocusSelect = useCallback(
    (e) => {
      const val = e.target.value;
      if (val === 'all') {
        setSelectedNodeId(null);
        handleFitView();
        setSearchParams({});
      } else {
        setSelectedNodeId(val);
        setShowInspector(true);
        setSearchParams({ id: val });

        if (reactFlowInstanceRef.current) {
          const targetNode = nodes.find((n) => String(n.id) === val);
          if (targetNode && targetNode.position) {
            reactFlowInstanceRef.current.setCenter(
              targetNode.position.x + 115,
              targetNode.position.y + 75,
              { zoom: 1.1, duration: 500 }
            );
          }
        }
      }
    },
    [nodes, handleFitView, setSearchParams]
  );

  const summaryMetrics = useMemo(() => {
    const rawNodes = rawGraph.nodes || [];
    const rawEdges = rawGraph.edges || [];

    const totalAssets    = rawNodes.length;
    const tableCount     = rawNodes.filter((n) => (n.data?.type || '').toUpperCase() !== 'VIEW').length;
    const viewAssetCount = rawNodes.filter((n) => (n.data?.type || '').toUpperCase() === 'VIEW').length;
    const totalDeps      = rawEdges.length;
    const fkCount        = rawEdges.filter((e) => e.data?.dependency_type === 'FOREIGN_KEY').length;
    const viewCount      = rawEdges.filter((e) => e.data?.dependency_type === 'VIEW_REFERENCE').length;
    const selfRefs       = rawEdges.filter((e) => String(e.source) === String(e.target)).length;

    return { totalAssets, tableCount, viewAssetCount, totalDeps, fkCount, viewCount, selfRefs };
  }, [rawGraph]);

  const selectedNode = useMemo(() => {
    if (!selectedNodeId) return null;
    return rawGraph.nodes.find((n) => String(n.id) === String(selectedNodeId)) || null;
  }, [rawGraph.nodes, selectedNodeId]);

  return (
    <div className="flex flex-col w-full gap-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Data Lineage Explorer
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Interactive directed acyclic graph mapping foreign keys, views, and transitive database dependencies.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleFitView}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]">fit_screen</span>
            <span>Fit View</span>
          </button>

          <button
            type="button"
            onClick={handleResetLayout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]">restart_alt</span>
            <span>Reset Layout</span>
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors shadow-xs"
            title="Refresh graph"
          >
            <span className={`material-symbols-outlined text-[18px] ${refreshing ? 'animate-spin' : ''}`}>
              refresh
            </span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">Nodes</span>
            <span className="font-mono font-bold text-slate-900 text-lg">
              {loading ? '…' : `${summaryMetrics.totalAssets} (${summaryMetrics.tableCount}T / ${summaryMetrics.viewAssetCount}V)`}
            </span>
          </div>
          <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]">account_tree</span>
          </span>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">Dependencies</span>
            <span className="font-mono font-bold text-slate-900 text-lg">
              {loading ? '…' : `${summaryMetrics.totalDeps} Edges`}
            </span>
          </div>
          <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]">hub</span>
          </span>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">Foreign Keys</span>
            <span className="font-mono font-bold text-blue-700 text-lg">
              {loading ? '…' : `${summaryMetrics.fkCount} (${summaryMetrics.selfRefs} self)`}
            </span>
          </div>
          <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]">link</span>
          </span>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-mono font-medium">View References</span>
            <span className="font-mono font-bold text-emerald-700 text-lg">
              {loading ? '…' : `${summaryMetrics.viewCount} Projections`}
            </span>
          </div>
          <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]">visibility</span>
          </span>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Focus Dropdown */}
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400 font-mono uppercase text-[11px] font-semibold">Focus:</span>
            <select
              value={selectedNodeId || 'all'}
              onChange={handleFocusSelect}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="all">All Assets ({rawGraph.nodes.length})</option>
              {rawGraph.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.data?.name} ({n.data?.type})
                </option>
              ))}
            </select>
          </div>

          <div className="h-4 w-[1px] bg-slate-200 hidden sm:block" />

          {/* Link Type Filter */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setLinkFilter('all')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                linkFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              All Links ({summaryMetrics.totalDeps})
            </button>
            <button
              type="button"
              onClick={() => setLinkFilter('FOREIGN_KEY')}
              className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1.5 ${
                linkFilter === 'FOREIGN_KEY'
                  ? 'bg-white text-blue-700 shadow-xs font-semibold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
              <span>FK ({summaryMetrics.fkCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setLinkFilter('VIEW_REFERENCE')}
              className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1.5 ${
                linkFilter === 'VIEW_REFERENCE'
                  ? 'bg-white text-emerald-700 shadow-xs font-semibold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
              <span>View ({summaryMetrics.viewCount})</span>
            </button>
          </div>

          <div className="h-4 w-[1px] bg-slate-200 hidden md:block" />

          {/* Search Node Input */}
          <div className="relative">
            <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[16px]">
              search
            </span>
            <input
              type="text"
              placeholder="Highlight node..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 w-40"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowInspector(!showInspector)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 ${
              showInspector
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">dock_to_left</span>
            <span>Inspector {showInspector ? 'Open' : 'Closed'}</span>
          </button>
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchLineageData(false)}
            className="text-xs font-semibold underline text-rose-800"
          >
            Retry
          </button>
        </div>
      )}

      {/* Canvas Workspace & Inspector Container */}
      <div className="relative w-full rounded-xl bg-white border border-slate-200/80 shadow-xs overflow-hidden flex" style={{ minHeight: '600px', height: '620px' }}>
        {/* Graph Canvas */}
        <div className="relative flex-1 h-full overflow-hidden">
          {loading ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-slate-400 animate-pulse">
              <span className="material-symbols-outlined text-[36px] text-blue-600 animate-spin">
                progress_activity
              </span>
              <p className="text-xs font-medium text-slate-500">
                Computing database dependency graph…
              </p>
            </div>
          ) : (
            <LineageGraph
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={handleNodeClick}
              onPaneClick={() => setSelectedNodeId(null)}
              reactFlowInstanceRef={reactFlowInstanceRef}
            />
          )}
        </div>

        {/* Right Inspector Drawer */}
        {showInspector && (
          <aside className="w-[320px] shrink-0 border-l border-slate-200 bg-white flex flex-col overflow-y-auto">
            {/* Inspector Header */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-slate-400 text-[18px]">info</span>
                <span className="text-xs font-semibold text-slate-800 uppercase tracking-wider font-mono">
                  Asset Inspector
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowInspector(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Inspector Content */}
            {!selectedNode ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Click any node on the canvas to inspect its schema and dependency relationships.
              </div>
            ) : inspectorLoading ? (
              <div className="p-8 text-center text-xs text-slate-400 animate-pulse">
                Loading asset metadata…
              </div>
            ) : inspectorError ? (
              <div className="p-4 m-4 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
                {inspectorError}
              </div>
            ) : (
              <div className="p-4 flex flex-col gap-4 text-xs">
                {/* Selected Node Header */}
                <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {selectedNode.data?.name}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                      {selectedNode.data?.type}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Schema: public • Criticality: {selectedNode.data?.criticality || 'MEDIUM'}
                  </div>
                </div>

                {/* Quick actions for selected node */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/assets?id=${selectedNode.id}`)}
                    className="flex-1 py-1.5 px-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 font-medium text-xs text-center transition-colors shadow-xs"
                  >
                    View in Catalog
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/simulator?assetId=${selectedNode.id}`)}
                    className="flex-1 py-1.5 px-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium text-xs text-center transition-colors shadow-xs"
                  >
                    Simulate Change
                  </button>
                </div>

                {/* Upstream Dependencies */}
                <div className="flex flex-col gap-2">
                  <div className="text-[11px] font-mono uppercase font-semibold text-slate-400 flex items-center justify-between">
                    <span>Depends On ({inspectorData?.upstream?.length ?? 0})</span>
                    <span className="text-[10px]">Upstream</span>
                  </div>

                  {(!inspectorData?.upstream || inspectorData.upstream.length === 0) ? (
                    <div className="p-3 bg-slate-50 rounded-lg text-slate-400 text-center text-[11px]">
                      No upstream parent dependencies
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {inspectorData.upstream.map((up) => (
                        <div
                          key={up.asset_id || up.asset_name}
                          onClick={() => {
                            setSelectedNodeId(String(up.asset_id));
                            setSearchParams({ id: up.asset_id });
                          }}
                          className="p-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer flex items-center justify-between transition-colors shadow-xs"
                        >
                          <span className="font-mono font-medium text-slate-800 truncate">
                            {up.asset_name}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {up.dependency_type || 'FK'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Downstream Dependencies */}
                <div className="flex flex-col gap-2">
                  <div className="text-[11px] font-mono uppercase font-semibold text-slate-400 flex items-center justify-between">
                    <span>Depended Upon By ({inspectorData?.downstream?.length ?? 0})</span>
                    <span className="text-[10px]">Downstream</span>
                  </div>

                  {(!inspectorData?.downstream || inspectorData.downstream.length === 0) ? (
                    <div className="p-3 bg-slate-50 rounded-lg text-slate-400 text-center text-[11px]">
                      No downstream dependents
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {inspectorData.downstream.map((down) => (
                        <div
                          key={down.asset_id || down.asset_name}
                          onClick={() => {
                            setSelectedNodeId(String(down.asset_id));
                            setSearchParams({ id: down.asset_id });
                          }}
                          className="p-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer flex items-center justify-between transition-colors shadow-xs"
                        >
                          <span className="font-mono font-medium text-slate-800 truncate">
                            {down.asset_name}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {down.dependency_type || 'FK'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
