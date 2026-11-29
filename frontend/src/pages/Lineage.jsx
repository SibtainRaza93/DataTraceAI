import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useNodesState, useEdgesState } from '@xyflow/react';
import LineageGraph, { layoutLineageGraph } from '../components/LineageGraph';
import { getLineage, getAssetLineage } from '../services/api';

export default function Lineage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Raw API data
  const [rawGraph, setRawGraph]         = useState({ nodes: [], edges: [], summary: {} });
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState(null);
  const [refreshing, setRefreshing]     = useState(false);

  // React Flow state
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const reactFlowInstanceRef = useRef(null);

  // Filter & Search controls
  const [searchQuery, setSearchQuery]   = useState('');
  const [linkFilter, setLinkFilter]     = useState('all'); // 'all' | 'FOREIGN_KEY' | 'VIEW_REFERENCE'
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [showInspector, setShowInspector] = useState(true);

  // Inspector detailed lineage
  const [inspectorData, setInspectorData]     = useState(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorError, setInspectorError]     = useState(null);
  const inspectorReqId = useRef(0);

  // ── 1. Fetch Lineage Graph Data ──────────────────────────────────────────────
  const fetchLineageData = useCallback((preserveSelection = false) => {
    return getLineage()
      .then((data) => {
        const rawNodes = data?.nodes || [];
        const rawEdges = data?.edges || [];
        const summary = data?.summary || { asset_count: rawNodes.length, dependency_count: rawEdges.length };

        setRawGraph({ nodes: rawNodes, edges: rawEdges, summary });

        // Calculate layout
        const layout = layoutLineageGraph(rawNodes, rawEdges);
        setNodes(layout.nodes);
        setEdges(layout.edges);

        // Check if URL has asset parameter (by name or ID)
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

        // Auto-select first asset or customers if not preserving selection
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

  // Initial load
  useEffect(() => {
    setLoading(true);
    fetchLineageData(false).finally(() => setLoading(false));
  }, [fetchLineageData]);

  // Refit graph on inspector toggle
  useEffect(() => {
    const timer = setTimeout(() => {
      if (reactFlowInstanceRef.current) {
        reactFlowInstanceRef.current.fitView({ padding: 0.12, duration: 300 });
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [showInspector]);

  // ── 2. Refresh Action ────────────────────────────────────────────────────────
  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchLineageData(true).finally(() => setRefreshing(false));
  }, [fetchLineageData]);

  // ── 3. Reset Layout Action ───────────────────────────────────────────────────
  const handleResetLayout = useCallback(() => {
    if (rawGraph.nodes.length === 0) return;
    const layout = layoutLineageGraph(rawGraph.nodes, rawGraph.edges);
    setNodes(layout.nodes);
    setEdges(layout.edges);
    if (reactFlowInstanceRef.current) {
      setTimeout(() => {
        reactFlowInstanceRef.current.fitView({ padding: 0.2 });
      }, 50);
    }
  }, [rawGraph, setNodes, setEdges]);

  // ── 4. Fit Graph View Action ─────────────────────────────────────────────────
  const handleFitView = useCallback(() => {
    if (reactFlowInstanceRef.current) {
      reactFlowInstanceRef.current.fitView({ padding: 0.2, duration: 400 });
    }
  }, []);

  // ── 5. Fetch Inspector Data when selectedNodeId changes ───────────────────────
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
        if (reqId !== inspectorReqId.current) return; // stale response protection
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

  // ── 6. Synchronize Visual Highlighting & Filtering ───────────────────────────
  useEffect(() => {
    const q = searchQuery.toLowerCase().trim();

    setNodes((prevNodes) =>
      prevNodes.map((n) => {
        const isSelected = String(n.id) === String(selectedNodeId);
        const nameMatches = !q || n.data?.name?.toLowerCase().includes(q);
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
        const isSelf = String(e.source) === String(e.target);
        const isConnectedToSelected =
          selectedNodeId &&
          (String(e.source) === String(selectedNodeId) || String(e.target) === String(selectedNodeId));

        const edgeType = e.data?.dependency_type;
        const matchesFilter =
          linkFilter === 'all' ||
          (linkFilter === 'FOREIGN_KEY' && edgeType === 'FOREIGN_KEY') ||
          (linkFilter === 'VIEW_REFERENCE' && edgeType === 'VIEW_REFERENCE');

        const isView = edgeType === 'VIEW_REFERENCE';
        const color = isView ? '#006b5f' : '#4648d4';

        return {
          ...e,
          hidden: !matchesFilter,
          style: {
            ...e.style,
            stroke: isConnectedToSelected ? (isView ? '#00897b' : '#303f9f') : color,
            strokeWidth: isConnectedToSelected ? 3 : 2,
            opacity: matchesFilter ? (selectedNodeId && !isConnectedToSelected ? 0.35 : 1) : 0,
          },
        };
      })
    );
  }, [selectedNodeId, searchQuery, linkFilter, setNodes, setEdges]);

  // ── 7. Node Click Handler ────────────────────────────────────────────────────
  const handleNodeClick = useCallback(
    (_, node) => {
      setSelectedNodeId(String(node.id));
      setShowInspector(true);
      setSearchParams({ id: node.id });
    },
    [setSearchParams]
  );

  // ── 8. Focus Dropdown Handler ────────────────────────────────────────────────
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

        // Center on the selected node
        if (reactFlowInstanceRef.current) {
          const targetNode = nodes.find((n) => String(n.id) === val);
          if (targetNode && targetNode.position) {
            reactFlowInstanceRef.current.setCenter(
              targetNode.position.x + 110,
              targetNode.position.y + 80,
              { zoom: 1.1, duration: 500 }
            );
          }
        }
      }
    },
    [nodes, handleFitView, setSearchParams]
  );

  // ── Summary Metrics ──────────────────────────────────────────────────────────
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

  // Selected node object from nodes
  const selectedNode = useMemo(() => {
    return rawGraph.nodes.find((n) => String(n.id) === String(selectedNodeId)) || null;
  }, [rawGraph.nodes, selectedNodeId]);

  return (
    <div className="w-full px-space-xl py-space-2xl bg-background min-h-screen">
      <div className="flex flex-col w-full gap-space-lg">

        {/* ── Page Header ──────────────────────────────────────────────── */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
          <div className="flex flex-col gap-space-2xs">
            <div className="flex items-center gap-space-xs font-code-sm text-code-sm text-tertiary uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
              <span>Topological Dependency Graph • Relationship Engine</span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface">
              Interactive Data Lineage Explorer
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant max-w-3xl">
              Visualize table foreign keys, SQL view dependencies, and downstream propagation pathways across{' '}
              <span className="font-code-sm text-code-sm bg-surface-container-high px-space-xs py-space-2xs rounded font-semibold text-primary">
                ecommerce_db.public
              </span>.
            </p>
          </div>

          <div className="flex items-center gap-space-sm self-start lg:self-auto flex-wrap">
            <button
              className={`px-space-md py-space-xs rounded bg-surface-container-low hover:bg-surface-container text-on-surface-variant font-label-md text-label-md flex items-center gap-space-xs transition-colors shadow-sm ${refreshing ? 'opacity-50 cursor-not-allowed' : ''}`}
              onClick={handleRefresh}
              disabled={refreshing}
              title="Re-query database dependencies"
            >
              <span className={`material-symbols-outlined text-[18px] ${refreshing ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>Refresh Graph</span>
            </button>
            <button
              className="px-space-md py-space-xs rounded bg-surface-container-low hover:bg-surface-container text-on-surface-variant font-label-md text-label-md flex items-center gap-space-xs transition-colors shadow-sm"
              onClick={handleFitView}
              title="Fit graph to canvas"
            >
              <span className="material-symbols-outlined text-[18px]">fit_screen</span>
              <span>Fit View</span>
            </button>
            <button
              className="px-space-md py-space-xs rounded bg-primary text-on-primary font-label-md text-label-md flex items-center gap-space-xs shadow-md hover:bg-primary-container transition-all"
              onClick={() => navigate(selectedNodeId ? `/simulator?assetId=${selectedNodeId}` : '/simulator')}
            >
              <span className="material-symbols-outlined text-[18px]">bolt</span>
              <span>Simulate Schema Diff</span>
            </button>
          </div>
        </div>

        {/* ── Summary Cards Micro-Bar ──────────────────────────────────── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-space-md">
          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex items-center gap-space-md">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[24px]">account_tree</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-label-sm text-label-sm text-tertiary uppercase">Discovered Assets</span>
              <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                {loading ? '…' : `${summaryMetrics.totalAssets} Nodes`}
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex items-center gap-space-md">
            <div className="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-tertiary">
              <span className="material-symbols-outlined text-[24px]">hub</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-label-sm text-label-sm text-tertiary uppercase">Total Dependencies</span>
              <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                {loading ? '…' : `${summaryMetrics.totalDeps} Links`}
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex items-center gap-space-md">
            <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[24px]">link</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-label-sm text-label-sm text-tertiary uppercase">Foreign Keys</span>
              <span className="font-headline-sm text-headline-sm text-primary font-semibold">
                {loading ? '…' : `${summaryMetrics.fkCount} Constraints`}
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex items-center gap-space-md">
            <div className="w-10 h-10 rounded-lg bg-secondary-container/40 flex items-center justify-center text-secondary">
              <span className="material-symbols-outlined text-[24px]">view_quilt</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-label-sm text-label-sm text-tertiary uppercase">View Dependencies</span>
              <span className="font-headline-sm text-headline-sm text-secondary font-semibold">
                {loading ? '…' : `${summaryMetrics.viewCount} Projections`}
              </span>
            </div>
          </div>
        </div>

        {/* ── Search & Filter Controls Bar ─────────────────────────────── */}
        <div className="bg-surface-container-lowest rounded-xl p-space-sm shadow-sm flex flex-wrap items-center justify-between gap-space-md">
          <div className="flex flex-wrap items-center gap-space-md">
            {/* Focus Dropdown */}
            <div className="flex items-center gap-space-xs">
              <span className="font-label-sm text-label-sm text-tertiary uppercase tracking-wider">Focus:</span>
              <div className="relative">
                <select
                  className="appearance-none bg-surface-container-low text-on-surface font-code-sm text-code-sm py-space-xs pl-space-sm pr-space-xl rounded focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer shadow-sm"
                  value={selectedNodeId || 'all'}
                  onChange={handleFocusSelect}
                >
                  <option value="all">All Assets ({rawGraph.nodes.length})</option>
                  {rawGraph.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.data?.name} ({n.data?.type})
                    </option>
                  ))}
                </select>
                <span className="material-symbols-outlined absolute right-space-xs top-1/2 -translate-y-1/2 text-[16px] text-tertiary pointer-events-none">
                  expand_more
                </span>
              </div>
            </div>

            <div className="h-5 w-[1px] bg-surface-container-high hidden sm:block" />

            {/* Link Type Filter Pills */}
            <div className="flex items-center gap-space-xs">
              <button
                className={`px-space-sm py-space-2xs rounded-full font-label-sm text-label-sm transition-all flex items-center gap-space-2xs
                  ${linkFilter === 'all'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                  }
                `}
                onClick={() => setLinkFilter('all')}
              >
                <span>All Links</span>
                <span className={`px-space-2xs py-0.5 rounded-full text-[10px] ${linkFilter === 'all' ? 'bg-on-primary/20' : 'bg-surface-container-high'}`}>
                  {summaryMetrics.totalDeps}
                </span>
              </button>

              <button
                className={`px-space-sm py-space-2xs rounded-full font-label-sm text-label-sm transition-all flex items-center gap-space-2xs
                  ${linkFilter === 'FOREIGN_KEY'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                  }
                `}
                onClick={() => setLinkFilter('FOREIGN_KEY')}
              >
                <span className="w-2 h-2 rounded-full bg-primary" />
                <span>Foreign Keys</span>
                <span className={`px-space-2xs py-0.5 rounded-full text-[10px] ${linkFilter === 'FOREIGN_KEY' ? 'bg-on-primary/20' : 'bg-surface-container-high'}`}>
                  {summaryMetrics.fkCount}
                </span>
              </button>

              <button
                className={`px-space-sm py-space-2xs rounded-full font-label-sm text-label-sm transition-all flex items-center gap-space-2xs
                  ${linkFilter === 'VIEW_REFERENCE'
                    ? 'bg-secondary text-on-secondary shadow-sm'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                  }
                `}
                onClick={() => setLinkFilter('VIEW_REFERENCE')}
              >
                <span className="w-2 h-2 rounded-full bg-secondary" />
                <span>View References</span>
                <span className={`px-space-2xs py-0.5 rounded-full text-[10px] ${linkFilter === 'VIEW_REFERENCE' ? 'bg-on-secondary/20' : 'bg-surface-container-high'}`}>
                  {summaryMetrics.viewCount}
                </span>
              </button>
            </div>

            <div className="h-5 w-[1px] bg-surface-container-high hidden md:block" />

            {/* Search Input */}
            <div className="relative min-w-[200px]">
              <span className="material-symbols-outlined absolute left-space-xs top-1/2 -translate-y-1/2 text-tertiary text-[16px]">
                search
              </span>
              <input
                type="text"
                placeholder="Highlight asset node..."
                className="w-full pl-7 pr-space-sm py-space-2xs bg-surface-container-low text-on-surface placeholder:text-tertiary font-body-sm text-body-sm rounded focus:outline-none focus:bg-surface-container-lowest transition-all"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Quick Graph Actions */}
          <div className="flex items-center gap-space-xs">
            <button
              className="px-space-sm py-space-2xs rounded bg-surface-container-low hover:bg-surface-container text-on-surface-variant font-label-sm text-label-sm flex items-center gap-space-2xs transition-colors"
              onClick={handleResetLayout}
              title="Reset node positions to default dependency layout"
            >
              <span className="material-symbols-outlined text-[16px]">restart_alt</span>
              <span className="hidden sm:inline">Reset Layout</span>
            </button>
            <button
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${showInspector ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'}`}
              onClick={() => setShowInspector(!showInspector)}
              title="Toggle Asset Inspector Panel"
            >
              <span className="material-symbols-outlined text-[18px]">dock_to_left</span>
            </button>
          </div>
        </div>

        {/* ── Error Banner ─────────────────────────────────────────────── */}
        {error && (
          <div className="bg-error-container rounded-xl p-space-md flex items-center justify-between text-on-error-container shadow-sm">
            <div className="flex items-center gap-space-sm">
              <span className="material-symbols-outlined text-[20px]">error</span>
              <span>{error}</span>
            </div>
            <button
              className="px-space-sm py-space-xs rounded bg-surface-container-lowest text-error font-label-md text-label-md hover:underline"
              onClick={() => fetchLineageData(false)}
            >
              Retry
            </button>
          </div>
        )}

        {/* ── Main Canvas Workspace + Floating Inspector Panel ─────────── */}
        <div className="relative w-full rounded-xl bg-surface-bright shadow-md overflow-hidden flex border border-surface-container-high/60" style={{ minHeight: '620px', height: '650px' }}>

          {/* Graph viewport */}
          <div className="relative flex-1 h-full overflow-hidden">
            {loading ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-space-md text-tertiary animate-pulse">
                <span className="material-symbols-outlined text-[48px] text-primary animate-spin">
                  progress_activity
                </span>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  Computing dependency topology and propagation pathways…
                </p>
              </div>
            ) : rawGraph.nodes.length === 0 ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-space-sm text-tertiary">
                <span className="material-symbols-outlined text-[48px]">account_tree</span>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  No dependency metadata discovered in database.
                </p>
                <button
                  className="font-label-md text-label-md text-primary hover:underline"
                  onClick={() => navigate('/connection')}
                >
                  Run Schema Discovery
                </button>
              </div>
            ) : (
              <LineageGraph
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onNodeClick={handleNodeClick}
                onPaneClick={() => {}}
                reactFlowInstanceRef={reactFlowInstanceRef}
              />
            )}

            {/* ── Floating Topology Legend (Bottom Left) ────────────────── */}
            <div className="absolute bottom-space-md left-space-md z-30 bg-surface-container-lowest/95 backdrop-blur-md p-space-sm rounded-lg shadow-md flex flex-col gap-space-2xs max-w-sm border border-surface-container-high/40">
              <div className="font-label-sm text-label-sm text-tertiary uppercase tracking-wider font-semibold">
                Topology Legend
              </div>
              <div className="grid grid-cols-2 gap-x-space-md gap-y-space-2xs text-xs font-code-sm text-code-sm">
                <div className="flex items-center gap-space-xs">
                  <span className="w-4 h-0.5 bg-primary rounded" />
                  <span className="text-on-surface truncate">Foreign Key ({summaryMetrics.fkCount})</span>
                </div>
                <div className="flex items-center gap-space-xs">
                  <span className="w-4 h-0.5 border-t-2 border-dashed border-secondary" />
                  <span className="text-on-surface truncate">SQL View Select ({summaryMetrics.viewCount})</span>
                </div>
                <div className="flex items-center gap-space-xs">
                  <span className="w-2.5 h-2.5 rounded-sm bg-surface-container-high" />
                  <span className="text-on-surface truncate">Base Table ({summaryMetrics.tableCount})</span>
                </div>
                <div className="flex items-center gap-space-xs">
                  <span className="w-2.5 h-2.5 rounded-sm bg-secondary" />
                  <span className="text-on-surface truncate">SQL View ({summaryMetrics.viewAssetCount})</span>
                </div>
                <div className="flex items-center gap-space-xs">
                  <span className="px-1 bg-amber-100 text-amber-800 rounded text-[9px] font-bold">PK</span>
                  <span className="text-on-surface truncate">Primary Key</span>
                </div>
                <div className="flex items-center gap-space-xs">
                  <span className="w-2 h-2 rounded-full border border-primary border-t-transparent animate-spin" />
                  <span className="text-on-surface truncate">Self Ref ({summaryMetrics.selfRefs})</span>
                </div>
              </div>
            </div>
          </div>

          {/* ── Floating Side Inspector Panel (Right side, width 340px) ── */}
          {showInspector && (
            <aside className="w-84 sm:w-96 shrink-0 bg-surface-container-lowest border-l border-surface-container-high flex flex-col justify-between transition-all duration-300 z-30 overflow-y-auto shadow-xl">
              <div className="flex flex-col">
                {/* Inspector Header */}
                <div className="p-space-md bg-surface-container-low flex items-center justify-between border-b border-surface-container-high/50">
                  <div className="flex items-center gap-space-xs">
                    <span className="material-symbols-outlined text-primary text-[20px]">policy</span>
                    <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                      Asset Inspector
                    </span>
                  </div>
                  <button
                    className="w-7 h-7 rounded hover:bg-surface-container text-tertiary flex items-center justify-center transition-colors"
                    onClick={() => setShowInspector(false)}
                    title="Close Inspector"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>

                {!selectedNodeId ? (
                  <div className="p-space-xl text-center flex flex-col items-center gap-space-sm text-tertiary">
                    <span className="material-symbols-outlined text-[36px] text-tertiary">touch_app</span>
                    <p className="font-body-md text-body-md text-on-surface-variant">
                      Click any table or view in the graph to inspect its dependencies and blast radius.
                    </p>
                  </div>
                ) : inspectorLoading ? (
                  <div className="p-space-md flex flex-col gap-space-md animate-pulse">
                    <div className="h-6 w-3/4 bg-surface-container rounded" />
                    <div className="grid grid-cols-2 gap-space-xs">
                      <div className="h-12 bg-surface-container-low rounded" />
                      <div className="h-12 bg-surface-container-low rounded" />
                    </div>
                    <div className="h-20 bg-surface-container-low rounded-lg" />
                    <div className="h-28 bg-surface-container-low rounded-lg" />
                  </div>
                ) : inspectorError ? (
                  <div className="p-space-md bg-error-container/20 text-error flex flex-col gap-space-xs">
                    <span className="font-semibold text-body-md">Failed to load lineage</span>
                    <span className="text-body-sm">{inspectorError}</span>
                  </div>
                ) : (
                  <>
                    {/* Node Profile Summary */}
                    <div className="p-space-md flex flex-col gap-space-sm border-b border-surface-container-high/40">
                      <div className="flex items-center justify-between gap-space-xs">
                        <span className="font-code-md text-code-md font-bold text-on-surface bg-primary/10 px-space-xs py-0.5 rounded text-primary truncate">
                          {inspectorData?.asset?.schema_name || 'public'}.{inspectorData?.asset?.asset_name || selectedNode?.data?.name}
                        </span>
                        <span className="px-space-xs py-0.5 bg-secondary-container/30 text-secondary font-code-sm text-code-sm rounded font-semibold shrink-0">
                          {inspectorData?.asset?.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-space-xs">
                        <div className="bg-surface-container-low p-space-xs rounded flex flex-col">
                          <span className="font-label-sm text-label-sm text-tertiary uppercase">Type</span>
                          <span className="font-body-md text-body-md font-semibold text-on-surface">
                            {inspectorData?.asset?.asset_type === 'VIEW' ? 'SQL View' : 'Base Table'}
                          </span>
                        </div>
                        <div className="bg-surface-container-low p-space-xs rounded flex flex-col">
                          <span className="font-label-sm text-label-sm text-tertiary uppercase">Criticality</span>
                          <span className="font-code-md text-code-md font-semibold text-on-surface">
                            {inspectorData?.asset?.criticality || selectedNode?.data?.criticality || 'MEDIUM'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Direct Downstream Dependencies Indicator */}
                    <div className="px-space-md py-space-sm flex flex-col gap-space-xs border-b border-surface-container-high/40">
                      {(() => {
                        const downCount = inspectorData?.downstream?.length || 0;
                        const total = summaryMetrics.totalAssets || 8;

                        return (
                          <div className="bg-primary/5 border border-primary/20 p-space-sm rounded-lg flex flex-col gap-space-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-label-sm text-label-sm text-primary font-semibold uppercase tracking-wider flex items-center gap-space-2xs">
                                <span className="material-symbols-outlined text-[16px]">call_split</span>
                                <span>Direct Outgoing Links</span>
                              </span>
                              <span className="font-code-sm text-code-sm font-bold text-primary">
                                {downCount} / {total} Assets
                              </span>
                            </div>
                            <p className="font-body-sm text-body-sm text-on-surface-variant">
                              {downCount === 0
                                ? 'Root/leaf entity with no direct downstream dependents.'
                                : `${downCount} database object${downCount === 1 ? '' : 's'} directly reference this asset.`}
                            </p>
                            <span className="text-[11px] text-tertiary">
                              For full multi-hop transitive blast radius, run a Schema Change Simulation.
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Ingress (Upstream Dependencies) */}
                    <div className="p-space-md flex flex-col gap-space-md">
                      <div className="flex flex-col gap-space-2xs">
                        <div className="flex items-center justify-between font-label-sm text-label-sm">
                          <span className="text-tertiary uppercase tracking-wider font-semibold">
                            Ingress (Upstream Dependencies)
                          </span>
                          <span className="font-code-sm text-code-sm px-space-xs rounded bg-surface-container text-tertiary font-bold">
                            {inspectorData?.upstream?.length || 0}
                          </span>
                        </div>

                        {!inspectorData?.upstream || inspectorData.upstream.length === 0 ? (
                          <div className="p-space-xs rounded bg-surface-container-low font-body-sm text-body-sm text-tertiary italic">
                            Root entity. No upstream database dependencies.
                          </div>
                        ) : (
                          <div className="flex flex-col gap-space-2xs">
                            {inspectorData.upstream.map((dep, idx) => {
                              const isViewDep = dep.dependency_type === 'VIEW_REFERENCE';
                              return (
                                <div
                                  key={dep.dependency_id || idx}
                                  className="p-space-xs rounded bg-surface-container-low flex flex-col gap-0.5 cursor-pointer hover:bg-surface-container transition-colors"
                                  onClick={() => setSelectedNodeId(String(dep.asset_id))}
                                >
                                  <div className="flex items-center justify-between font-code-sm text-code-sm">
                                    <span className="font-semibold text-on-surface">{dep.asset_name}</span>
                                    <span className={`px-1 rounded text-[9px] font-bold ${isViewDep ? 'bg-secondary-fixed text-on-secondary-fixed' : 'bg-primary-fixed text-primary'}`}>
                                      {isViewDep ? 'View SQL' : 'FK Constraint'}
                                    </span>
                                  </div>
                                  {dep.constraint_name && (
                                    <span className="font-code-sm text-code-sm text-tertiary truncate">
                                      {dep.constraint_name}
                                    </span>
                                  )}
                                  {dep.column_mappings && dep.column_mappings.length > 0 && (
                                    <div className="font-code-sm text-code-sm text-primary flex flex-wrap gap-1">
                                      {dep.column_mappings.map((cm, cidx) => (
                                        <span key={cidx} className="bg-primary/8 px-1 rounded text-[10px]">
                                          {cm.upstream_column} → {cm.downstream_column}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Egress (Downstream Dependencies) */}
                      <div className="flex flex-col gap-space-2xs">
                        <div className="flex items-center justify-between font-label-sm text-label-sm">
                          <span className="text-tertiary uppercase tracking-wider font-semibold">
                            Egress (Downstream Dependencies)
                          </span>
                          <span className="font-code-sm text-code-sm px-space-xs rounded bg-primary-fixed text-primary font-bold">
                            {inspectorData?.downstream?.length || 0}
                          </span>
                        </div>

                        {!inspectorData?.downstream || inspectorData.downstream.length === 0 ? (
                          <div className="p-space-xs rounded bg-surface-container-low font-body-sm text-body-sm text-tertiary italic">
                            Terminal entity. No downstream dependents.
                          </div>
                        ) : (
                          <div className="flex flex-col gap-space-2xs">
                            {inspectorData.downstream.map((dep, idx) => {
                              const isViewDep = dep.dependency_type === 'VIEW_REFERENCE';
                              return (
                                <div
                                  key={dep.dependency_id || idx}
                                  className="p-space-xs rounded bg-surface-container-low flex flex-col gap-0.5 cursor-pointer hover:bg-surface-container transition-colors"
                                  onClick={() => setSelectedNodeId(String(dep.asset_id))}
                                >
                                  <div className="flex items-center justify-between font-code-sm text-code-sm">
                                    <span className="font-semibold text-on-surface">{dep.asset_name}</span>
                                    <span className={`px-1 rounded text-[9px] font-bold ${isViewDep ? 'bg-secondary-fixed text-on-secondary-fixed' : 'bg-primary-fixed text-primary'}`}>
                                      {isViewDep ? 'View SQL' : 'FK Constraint'}
                                    </span>
                                  </div>
                                  {dep.constraint_name && (
                                    <span className="font-code-sm text-code-sm text-tertiary truncate">
                                      {dep.constraint_name}
                                    </span>
                                  )}
                                  {dep.column_mappings && dep.column_mappings.length > 0 && (
                                    <div className="font-code-sm text-code-sm text-primary flex flex-wrap gap-1">
                                      {dep.column_mappings.map((cm, cidx) => (
                                        <span key={cidx} className="bg-primary/8 px-1 rounded text-[10px]">
                                          {cm.upstream_column} → {cm.downstream_column}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Action Footer */}
              {selectedNodeId && (
                <div className="p-space-md bg-surface-container-low flex flex-col gap-space-xs border-t border-surface-container-high/50">
                  <button
                    className="w-full py-space-xs px-space-sm bg-primary hover:bg-primary-container text-on-primary rounded font-label-md text-label-md font-semibold flex items-center justify-center gap-space-xs shadow-md transition-all"
                    onClick={() => navigate(`/simulator?assetId=${selectedNodeId}`)}
                  >
                    <span className="material-symbols-outlined text-[18px]">bolt</span>
                    <span>Simulate Change on {selectedNode?.data?.name || 'Asset'}</span>
                  </button>
                  <button
                    className="w-full py-space-xs px-space-sm bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md rounded flex items-center justify-center gap-space-xs transition-colors"
                    onClick={() => navigate('/assets')}
                  >
                    <span className="material-symbols-outlined text-[18px]">data_object</span>
                    <span>Inspect DDL in Catalog</span>
                  </button>
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
