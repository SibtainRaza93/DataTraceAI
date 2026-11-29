import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import RiskBadge from '../components/RiskBadge';
import { getReports, getReportById, getDashboard } from '../services/api';

// ─── Utility Helpers ──────────────────────────────────────────────────────────

function formatDate(isoStr) {
  if (!isoStr) return '—';
  try {
    const d = new Date(isoStr);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (isToday) return `Today, ${timeStr}`;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + `, ${timeStr}`;
  } catch {
    return isoStr;
  }
}

function getOperationBadge(type) {
  switch ((type || '').toUpperCase()) {
    case 'DELETE_COLUMN':
      return { label: 'DELETE', bg: 'bg-error-container text-on-error-container', border: 'border-error/20' };
    case 'ADD_COLUMN':
      return { label: 'ADD', bg: 'bg-secondary/15 text-secondary', border: 'border-secondary/20' };
    case 'RENAME_COLUMN':
      return { label: 'RENAME', bg: 'bg-primary-fixed text-primary', border: 'border-primary/20' };
    case 'MODIFY_TYPE':
      return { label: 'MODIFY', bg: 'bg-surface-container-high text-tertiary', border: 'border-surface-container-high' };
    default:
      return { label: type || 'CHANGE', bg: 'bg-surface-container text-tertiary', border: 'border-surface-container' };
  }
}

const PAGE_SIZE = 10;

// ─── Skeletons ────────────────────────────────────────────────────────────────

function TableSkeleton() {
  return (
    <div className="flex flex-col divide-y divide-surface-container-high/40 animate-pulse">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="py-3 px-4 flex items-center justify-between gap-4">
          <div className="h-4 w-16 bg-surface-container rounded" />
          <div className="h-4 w-32 bg-surface-container-low rounded" />
          <div className="h-4 w-20 bg-surface-container rounded" />
          <div className="h-4 w-12 bg-surface-container-low rounded" />
          <div className="h-4 w-16 bg-surface-container rounded" />
          <div className="h-4 w-24 bg-surface-container-low rounded" />
        </div>
      ))}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-space-md animate-pulse p-space-lg">
      <div className="h-6 w-36 bg-surface-container rounded" />
      <div className="h-20 bg-surface-container-low rounded-lg" />
      <div className="h-24 bg-surface-container-low rounded-lg" />
      <div className="h-32 bg-surface-container-low rounded-lg" />
    </div>
  );
}

// ─── Main Reports Page Component ──────────────────────────────────────────────

export default function Reports() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Summary statistics state
  const [stats, setStats] = useState({
    total: 0,
    high: 0,
    medium: 0,
    low: 0,
  });

  // Reports list state
  const [reports, setReports]           = useState([]);
  const [totalCount, setTotalCount]     = useState(0);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState(null);
  const [page, setPage]                 = useState(1);

  // Filters state
  const [riskFilter, setRiskFilter]     = useState('all'); // 'all' | 'HIGH' | 'MEDIUM' | 'LOW'
  const [typeFilter, setTypeFilter]     = useState('all'); // 'all' | 'ADD_COLUMN' | 'DELETE_COLUMN' | 'RENAME_COLUMN' | 'MODIFY_TYPE'
  const [searchQuery, setSearchQuery]   = useState('');

  // Selected report detail state
  const [selectedReportId, setSelectedReportId] = useState(null);
  const [reportDetail, setReportDetail]         = useState(null);
  const [detailLoading, setDetailLoading]       = useState(false);
  const [detailError, setDetailError]           = useState(null);
  const detailReqId = useRef(0);

  // ── 1. Fetch Global Statistics from Dashboard Endpoint ───────────────────────
  const fetchStats = useCallback(() => {
    getDashboard()
      .then((data) => {
        const simStats = data?.simulation_stats || {};
        const riskDist = simStats.risk_distribution || {};
        const total = simStats.total_simulations || 0;
        setStats({
          total,
          high: riskDist.HIGH || 0,
          medium: riskDist.MEDIUM || 0,
          low: riskDist.LOW || 0,
        });
      })
      .catch(() => {
        // Fallback silently if dashboard isn't available
      });
  }, []);

  // ── 2. Fetch Paginated Reports List ──────────────────────────────────────────
  const fetchReportList = useCallback(() => {
    setLoading(true);
    setError(null);

    const params = {
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    };
    if (riskFilter !== 'all') params.risk_level = riskFilter;
    if (typeFilter !== 'all') params.change_type = typeFilter;

    getReports(params)
      .then((data) => {
        const list = data?.reports || [];
        setReports(list);
        setTotalCount(data?.total || 0);

        // Check if URL specified an assessment ID
        const urlId = searchParams.get('id') || searchParams.get('assessmentId');
        if (urlId) {
          setSelectedReportId(Number(urlId));
        } else if (list.length > 0 && selectedReportId === null) {
          // Default to first report if none selected
          setSelectedReportId(list[0].assessment_id);
        }
      })
      .catch((err) => {
        setError(err.message || 'Failed to load simulation reports.');
      })
      .finally(() => {
        setLoading(false);
      });
  }, [page, riskFilter, typeFilter, searchParams, selectedReportId]);

  // Initial load
  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    fetchReportList();
  }, [fetchReportList]);

  // ── 3. Fetch Selected Report Details ─────────────────────────────────────────
  useEffect(() => {
    if (!selectedReportId) {
      setReportDetail(null);
      return;
    }

    const reqId = ++detailReqId.current;
    setDetailLoading(true);
    setDetailError(null);

    getReportById(selectedReportId)
      .then((data) => {
        if (reqId !== detailReqId.current) return; // stale response protection
        setReportDetail(data);
      })
      .catch((err) => {
        if (reqId !== detailReqId.current) return;
        setDetailError(err.message || 'Failed to load assessment report details.');
      })
      .finally(() => {
        if (reqId === detailReqId.current) setDetailLoading(false);
      });
  }, [selectedReportId]);

  // ── 4. Client Search Filter ──────────────────────────────────────────────────
  const filteredReports = reports.filter((r) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const idMatch = String(r.assessment_id).includes(q);
    const assetMatch = (r.target_asset_name || '').toLowerCase().includes(q);
    const colMatch = (r.target_column_name || '').toLowerCase().includes(q);
    const typeMatch = (r.change_type || '').toLowerCase().includes(q);
    return idMatch || assetMatch || colMatch || typeMatch;
  });

  // ── 5. Actions ───────────────────────────────────────────────────────────────
  const handleSelectReport = (id) => {
    setSelectedReportId(id);
    setSearchParams({ id });
  };

  const handleClearFilters = () => {
    setRiskFilter('all');
    setTypeFilter('all');
    setSearchQuery('');
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const assessment = reportDetail?.assessment;
  const impactedAssets = reportDetail?.impacted_assets || [];

  return (
    <div className="w-full px-space-xl py-space-2xl bg-background min-h-screen">
      <div className="flex flex-col w-full gap-space-xl max-w-7xl mx-auto">

        {/* ── 1. Page Header ───────────────────────────────────────────── */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-md border-b border-surface-container-high/60 pb-space-lg">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-space-xs mb-space-2xs">
              <span className="px-space-xs py-0.5 rounded bg-surface-container-high text-primary font-code-sm text-code-sm font-semibold uppercase tracking-wider">
                Audit &amp; Traceability
              </span>
              <span className="text-outline text-label-sm font-label-sm">•</span>
              <span className="text-tertiary font-code-sm text-code-sm">Schema Intelligence Engine</span>
            </div>
            <h1 className="font-headline-xl text-headline-xl text-on-surface font-bold tracking-tight">
              Simulation Reports &amp; History
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-space-2xs max-w-2xl">
              Audit log of all schema change assessments, historical risk scores, impacted asset counts, and migration recommendations.
            </p>
          </div>

          <div className="flex items-center gap-space-sm self-start md:self-auto shrink-0 flex-wrap">
            <button
              className="inline-flex items-center gap-space-xs px-space-md py-space-xs rounded bg-surface-container-low text-on-surface hover:bg-surface-container font-label-md text-label-md shadow-sm transition-colors border border-surface-container-high"
              onClick={() => {
                fetchStats();
                fetchReportList();
              }}
              title="Refresh reports list"
            >
              <span className={`material-symbols-outlined text-[18px] text-tertiary ${loading ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>Refresh</span>
            </button>
            <button
              className="inline-flex items-center gap-space-xs px-space-md py-space-xs rounded bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md shadow-sm transition-all"
              onClick={() => navigate('/simulator')}
            >
              <span className="material-symbols-outlined text-[18px]">add_chart</span>
              <span>Launch New Simulation</span>
            </button>
          </div>
        </div>

        {/* ── 2. Compact KPI Summary Cards ─────────────────────────────── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-space-md">
          {/* Card 1: Total */}
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm border border-surface-container-high/60 flex flex-col justify-between gap-space-sm">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-tertiary font-semibold">
                Total Simulations
              </span>
              <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[18px]">query_stats</span>
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-space-xs">
                <span className="font-headline-lg text-headline-lg font-bold text-on-surface">
                  {stats.total}
                </span>
                <span className="font-label-sm text-label-sm text-tertiary">Assessments</span>
              </div>
              <span className="text-[11px] text-tertiary mt-1 block">Persisted in datatrace_db</span>
            </div>
          </div>

          {/* Card 2: High Risk */}
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm border border-surface-container-high/60 flex flex-col justify-between gap-space-sm">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-error font-semibold">
                High Risk Detected
              </span>
              <div className="w-8 h-8 rounded-lg bg-error-container/60 flex items-center justify-center text-error">
                <span className="material-symbols-outlined text-[18px]">crisis_alert</span>
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-space-xs">
                <span className="font-headline-lg text-headline-lg font-bold text-error">
                  {stats.high}
                </span>
                <span className="font-code-sm text-code-sm text-error/80 font-bold ml-1">
                  {stats.total > 0 ? `${Math.round((stats.high / stats.total) * 100)}%` : '0%'}
                </span>
              </div>
              <div className="w-full bg-surface-container h-1.5 rounded-full overflow-hidden mt-1.5">
                <div
                  className="bg-error h-full rounded-full transition-all duration-500"
                  style={{ width: `${stats.total > 0 ? (stats.high / stats.total) * 100 : 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* Card 3: Medium Risk */}
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm border border-surface-container-high/60 flex flex-col justify-between gap-space-sm">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-amber-700 dark:text-amber-400 font-semibold">
                Medium Risk
              </span>
              <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950 flex items-center justify-center text-amber-700 dark:text-amber-400">
                <span className="material-symbols-outlined text-[18px]">warning</span>
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-space-xs">
                <span className="font-headline-lg text-headline-lg font-bold text-amber-700 dark:text-amber-400">
                  {stats.medium}
                </span>
                <span className="font-code-sm text-code-sm text-amber-600 font-bold ml-1">
                  {stats.total > 0 ? `${Math.round((stats.medium / stats.total) * 100)}%` : '0%'}
                </span>
              </div>
              <div className="w-full bg-surface-container h-1.5 rounded-full overflow-hidden mt-1.5">
                <div
                  className="bg-amber-500 h-full rounded-full transition-all duration-500"
                  style={{ width: `${stats.total > 0 ? (stats.medium / stats.total) * 100 : 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* Card 4: Low Risk */}
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm border border-surface-container-high/60 flex flex-col justify-between gap-space-sm">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">
                Low Risk
              </span>
              <div className="w-8 h-8 rounded-lg bg-secondary/15 flex items-center justify-center text-secondary">
                <span className="material-symbols-outlined text-[18px]">verified_user</span>
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-space-xs">
                <span className="font-headline-lg text-headline-lg font-bold text-secondary">
                  {stats.low}
                </span>
                <span className="font-code-sm text-code-sm text-secondary font-bold ml-1">
                  {stats.total > 0 ? `${Math.round((stats.low / stats.total) * 100)}%` : '0%'}
                </span>
              </div>
              <div className="w-full bg-surface-container h-1.5 rounded-full overflow-hidden mt-1.5">
                <div
                  className="bg-secondary h-full rounded-full transition-all duration-500"
                  style={{ width: `${stats.total > 0 ? (stats.low / stats.total) * 100 : 0}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* ── 3. Filters Toolbar ────────────────────────────────────────── */}
        <div className="flex flex-col gap-1.5">
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm border border-surface-container-high/60 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-space-md">
            {/* Search box */}
            <div className="flex-1 flex items-center gap-space-sm bg-surface-container-low px-3 py-2 rounded-lg border border-surface-container-high/50">
              <span className="material-symbols-outlined text-outline text-[20px]">search</span>
              <input
                type="text"
                className="w-full bg-transparent text-on-surface font-body-sm text-body-sm focus:outline-none placeholder:text-outline"
                placeholder="Search within page by ID, target table, column, or operation…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Filter dropdowns */}
            <div className="flex flex-wrap items-center gap-space-sm">
              {/* Risk filter */}
              <div className="flex items-center gap-1.5 bg-surface-container-low px-3 py-2 rounded-lg border border-surface-container-high/50">
                <span className="material-symbols-outlined text-tertiary text-[18px]">signal_cellular_alt</span>
                <select
                  className="bg-transparent font-label-md text-label-md text-on-surface focus:outline-none cursor-pointer"
                  value={riskFilter}
                  onChange={(e) => {
                    setRiskFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All Severities</option>
                  <option value="HIGH">High Risk</option>
                  <option value="MEDIUM">Medium Risk</option>
                  <option value="LOW">Low Risk</option>
                </select>
              </div>

              {/* Change type filter */}
              <div className="flex items-center gap-1.5 bg-surface-container-low px-3 py-2 rounded-lg border border-surface-container-high/50">
                <span className="material-symbols-outlined text-tertiary text-[18px]">category</span>
                <select
                  className="bg-transparent font-label-md text-label-md text-on-surface focus:outline-none cursor-pointer"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All Operations</option>
                  <option value="DELETE_COLUMN">DELETE_COLUMN</option>
                  <option value="MODIFY_TYPE">MODIFY_TYPE</option>
                  <option value="RENAME_COLUMN">RENAME_COLUMN</option>
                  <option value="ADD_COLUMN">ADD_COLUMN</option>
                </select>
              </div>

              {/* Clear filters button */}
              {(riskFilter !== 'all' || typeFilter !== 'all' || searchQuery.trim()) && (
                <button
                  className="p-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-tertiary hover:text-on-surface transition-colors border border-surface-container-high/50"
                  onClick={handleClearFilters}
                  title="Reset all filters"
                >
                  <span className="material-symbols-outlined text-[18px]">filter_alt_off</span>
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between px-1 text-[11px] text-tertiary">
            <span>* Text search filters currently loaded page results. Severity &amp; operation dropdowns query full database history.</span>
          </div>
        </div>

        {/* ── Error Banner ─────────────────────────────────────────────── */}
        {error && (
          <div className="bg-error-container rounded-xl p-space-md flex items-center justify-between text-on-error-container shadow-sm border border-error/20">
            <div className="flex items-center gap-space-sm">
              <span className="material-symbols-outlined text-[20px]">error</span>
              <span>{error}</span>
            </div>
            <button
              className="px-space-sm py-space-xs rounded bg-surface-container-lowest text-error font-label-md text-label-md hover:underline"
              onClick={fetchReportList}
            >
              Retry
            </button>
          </div>
        )}

        {/* ── 4. Main Two-Column Master-Detail Layout ──────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-xl items-start">

          {/* ── Left Column: Simulation History Table (7 cols) ─────────── */}
          <div className="lg:col-span-7 flex flex-col gap-space-sm">
            <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-surface-container-high/60 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left font-body-sm text-body-sm border-collapse">
                  <thead>
                    <tr className="bg-surface-container-low text-tertiary font-label-sm text-label-sm uppercase tracking-wider border-b border-surface-container-high/50">
                      <th className="py-3 px-4 font-semibold">ID</th>
                      <th className="py-3 px-3 font-semibold">Target Object</th>
                      <th className="py-3 px-3 font-semibold">Operation</th>
                      <th className="py-3 px-3 font-semibold text-center">Score</th>
                      <th className="py-3 px-3 font-semibold">Impacted</th>
                      <th className="py-3 px-3 font-semibold">Date</th>
                      <th className="py-3 px-4 font-semibold text-right">View</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container-high/30 text-on-surface">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="p-0">
                          <TableSkeleton />
                        </td>
                      </tr>
                    ) : filteredReports.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 px-4 text-center text-tertiary">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <span className="material-symbols-outlined text-[36px] text-outline">search_off</span>
                            <span className="font-medium text-body-md text-on-surface">No simulation reports found</span>
                            <span className="text-body-sm">
                              {totalCount === 0
                                ? 'No simulations have been performed yet. Run one from the Simulator!'
                                : 'No reports match your current search and filter criteria.'}
                            </span>
                            {totalCount === 0 ? (
                              <button
                                className="mt-2 px-3 py-1.5 rounded-lg bg-primary text-on-primary font-label-sm text-label-sm"
                                onClick={() => navigate('/simulator')}
                              >
                                Launch First Simulation
                              </button>
                            ) : (
                              <button
                                className="mt-2 text-primary font-label-sm text-label-sm hover:underline"
                                onClick={handleClearFilters}
                              >
                                Clear all filters
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredReports.map((r) => {
                        const isSelected = selectedReportId === r.assessment_id;
                        const badge = getOperationBadge(r.change_type);

                        return (
                          <tr
                            key={r.assessment_id}
                            className={`cursor-pointer transition-colors
                              ${isSelected
                                ? 'bg-primary/8 hover:bg-primary/12 font-medium'
                                : 'hover:bg-surface-container-low/60'
                              }
                            `}
                            onClick={() => handleSelectReport(r.assessment_id)}
                          >
                            {/* Assessment ID */}
                            <td className="py-3 px-4 font-code-md text-code-md font-semibold text-primary whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-primary' : 'bg-transparent'}`} />
                                <span>#{r.assessment_id}</span>
                              </div>
                            </td>

                            {/* Target Table & Column */}
                            <td className="py-3 px-3">
                              <div className="font-code-md text-code-md text-on-surface font-semibold truncate max-w-[130px]" title={r.target_asset_name}>
                                {r.target_asset_name}
                              </div>
                              <div className="font-code-sm text-code-sm text-tertiary truncate max-w-[130px]" title={r.target_column_name || '—'}>
                                {r.target_column_name || '—'}
                              </div>
                            </td>

                            {/* Operation Badge */}
                            <td className="py-3 px-3">
                              <span className={`px-2 py-0.5 rounded font-code-sm text-code-sm font-bold border ${badge.bg} ${badge.border}`}>
                                {badge.label}
                              </span>
                            </td>

                            {/* Risk Score & Badge */}
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              <div className="flex flex-col items-center gap-0.5">
                                <span className="font-code-md text-code-md font-bold text-on-surface">
                                  {r.risk_score}
                                  <span className="text-[10px] text-tertiary font-normal">/100</span>
                                </span>
                                <RiskBadge level={r.risk_level} className="!text-[9px] !py-0 !px-1.5" />
                              </div>
                            </td>

                            {/* Impacted Count */}
                            <td className="py-3 px-3 font-body-sm text-body-sm whitespace-nowrap">
                              <span className="font-semibold text-on-surface">{r.total_impact_count}</span>
                              <span className="text-tertiary text-xs ml-1">
                                ({r.direct_impact_count}d / {r.indirect_impact_count}i)
                              </span>
                            </td>

                            {/* Date */}
                            <td className="py-3 px-3 text-[11px] text-tertiary whitespace-nowrap">
                              {formatDate(r.assessed_at)}
                            </td>

                            {/* View Action */}
                            <td className="py-3 px-4 text-right">
                              <button
                                className={`font-label-md text-label-md font-semibold ${isSelected ? 'text-primary' : 'text-tertiary hover:text-on-surface'}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectReport(r.assessment_id);
                                }}
                              >
                                {isSelected ? 'Viewing' : 'Inspect'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Table Pagination Footer */}
              <div className="px-4 py-3 bg-surface-container-low/50 flex items-center justify-between font-label-sm text-label-sm text-tertiary border-t border-surface-container-high/40">
                <span>
                  Showing {filteredReports.length > 0 ? (page - 1) * PAGE_SIZE + 1 : 0}–
                  {Math.min(page * PAGE_SIZE, totalCount)} of {totalCount} reports
                </span>

                <div className="flex items-center gap-1">
                  <button
                    className={`p-1 rounded bg-surface-container hover:bg-surface-container-high transition-colors ${page <= 1 ? 'opacity-40 cursor-not-allowed' : ''}`}
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    title="Previous page"
                  >
                    <span className="material-symbols-outlined text-[16px]">chevron_left</span>
                  </button>
                  <span className="px-2 font-semibold text-on-surface">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    className={`p-1 rounded bg-surface-container hover:bg-surface-container-high transition-colors ${page >= totalPages ? 'opacity-40 cursor-not-allowed' : ''}`}
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    title="Next page"
                  >
                    <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Compact Informational Card */}
            <div className="p-3 bg-surface-container-low rounded-xl border border-surface-container-high/40 flex items-start gap-2.5">
              <span className="material-symbols-outlined text-primary text-[18px] shrink-0 mt-0.5">verified</span>
              <p className="font-body-sm text-body-sm text-on-surface-variant text-[12px]">
                Assessments are permanently recorded in <code className="font-mono text-primary font-semibold">audit_logs</code> and <code className="font-mono text-primary font-semibold">risk_assessments</code>. Results represent rule-based dependency analysis executed against persisted replica metadata.
              </p>
            </div>
          </div>

          {/* ── Right Column: Selected Report Details Panel (5 cols) ───── */}
          <div className="lg:col-span-5 flex flex-col gap-space-md">
            <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-surface-container-high/60 overflow-hidden flex flex-col gap-space-md p-space-lg">

              {!selectedReportId ? (
                <div className="py-16 px-4 text-center flex flex-col items-center justify-center gap-2 text-tertiary">
                  <span className="material-symbols-outlined text-[40px] text-outline">description</span>
                  <span className="font-medium text-body-md text-on-surface">Select a Report</span>
                  <p className="text-body-sm max-w-xs">
                    Click any simulation row on the left to inspect its schema change details, dependency cascade, and recommendations.
                  </p>
                </div>
              ) : detailLoading ? (
                <DetailSkeleton />
              ) : detailError ? (
                <div className="p-space-md bg-error-container/20 rounded-lg text-error flex flex-col gap-1">
                  <span className="font-semibold text-body-md">Failed to load report</span>
                  <span className="text-body-sm">{detailError}</span>
                  <button
                    className="mt-2 text-xs font-semibold text-primary underline self-start"
                    onClick={() => setSelectedReportId(selectedReportId)}
                  >
                    Retry
                  </button>
                </div>
              ) : assessment ? (
                <>
                  {/* A. Report Header Banner */}
                  <div className="flex flex-col gap-1 border-b border-surface-container-high/40 pb-space-sm">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded font-code-sm text-code-sm font-bold bg-primary text-on-primary">
                          ASSESSMENT #{assessment.assessment_id}
                        </span>
                        <RiskBadge level={assessment.risk_level} />
                      </div>
                      <span className="font-code-sm text-code-sm text-tertiary text-xs">
                        {formatDate(assessment.assessed_at)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-tertiary mt-1">
                      <span className="material-symbols-outlined text-[15px]">person</span>
                      <span>Proposed by <strong className="text-on-surface">{assessment.proposed_by || 'system'}</strong></span>
                      <span>•</span>
                      <span>Change ID: #{assessment.change_id}</span>
                    </div>
                  </div>

                  {/* B. Proposed Change Target Card */}
                  <div className="bg-surface-container-low p-space-md rounded-lg flex flex-col gap-2 border border-surface-container-high/40">
                    <span className="font-label-sm text-label-sm uppercase tracking-wider text-tertiary font-semibold">
                      Target &amp; Operation
                    </span>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-tertiary block">Target Table:</span>
                        <span className="font-code-md text-code-md font-semibold text-primary">
                          {assessment.target_schema_name}.{assessment.target_asset_name}
                        </span>
                      </div>
                      <div>
                        <span className="text-tertiary block">Target Column:</span>
                        <span className="font-code-md text-code-md font-semibold text-on-surface">
                          {assessment.target_column_name || '—'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-surface-container-high/40">
                      <span className="text-xs text-tertiary">Operation:</span>
                      <span className="font-code-sm text-code-sm font-bold px-2 py-0.5 rounded bg-surface-container text-on-surface">
                        {assessment.change_type}
                      </span>
                    </div>

                    {assessment.rationale && (
                      <div className="mt-1 p-2 rounded bg-surface-container-lowest/80 text-xs text-on-surface-variant font-code-sm">
                        <strong className="text-tertiary block font-sans text-[11px]">Rationale:</strong>
                        "{assessment.rationale}"
                      </div>
                    )}
                  </div>

                  {/* C. Risk Score & Breakdown */}
                  <div className="bg-surface-container-low p-space-md rounded-lg flex flex-col gap-2 border border-surface-container-high/40">
                    <div className="flex items-center justify-between">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider text-tertiary font-semibold">
                        Calculated Risk Score
                      </span>
                      <span className="font-code-sm text-code-sm text-tertiary">
                        Max Depth: <strong>{assessment.max_traversal_depth} hops</strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-headline-xl text-headline-xl font-bold text-on-surface leading-none">
                        {assessment.risk_score}
                        <span className="text-xs text-tertiary font-normal ml-0.5">/100</span>
                      </span>
                      <div className="flex-1 flex flex-col gap-1">
                        <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${assessment.risk_level === 'HIGH' ? 'bg-error' : assessment.risk_level === 'MEDIUM' ? 'bg-amber-500' : 'bg-secondary'}`}
                            style={{ width: `${Math.min(100, assessment.risk_score || 0)}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-tertiary">
                          {assessment.summary}
                        </span>
                      </div>
                    </div>

                    {/* Formula weights if present */}
                    {assessment.score_breakdown && (
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-surface-container-high/40 text-[11px] text-center">
                        <div className="p-1 rounded bg-surface-container-lowest">
                          <span className="text-tertiary block">Severity</span>
                          <span className="font-bold font-code-sm text-on-surface">
                            {assessment.score_breakdown.severity || 0}
                          </span>
                        </div>
                        <div className="p-1 rounded bg-surface-container-lowest">
                          <span className="text-tertiary block">Criticality</span>
                          <span className="font-bold font-code-sm text-on-surface">
                            {assessment.score_breakdown.max_criticality_score || 0}
                          </span>
                        </div>
                        <div className="p-1 rounded bg-surface-container-lowest">
                          <span className="text-tertiary block">Breadth</span>
                          <span className="font-bold font-code-sm text-on-surface">
                            {assessment.score_breakdown.impact_breadth_score || 0}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* D. Impact Summary (Direct vs Indirect) */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-surface-container-low border border-surface-container-high/40">
                      <span className="text-tertiary block font-semibold uppercase text-[10px]">Direct Impacts</span>
                      <span className="font-headline-sm font-bold text-primary">
                        {assessment.direct_impact_count}
                      </span>
                      <span className="text-tertiary text-[11px] block">1 hop dependents</span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-surface-container-low border border-surface-container-high/40">
                      <span className="text-tertiary block font-semibold uppercase text-[10px]">Indirect Cascades</span>
                      <span className="font-headline-sm font-bold text-on-surface">
                        {assessment.indirect_impact_count}
                      </span>
                      <span className="text-tertiary text-[11px] block">2+ hop downstream</span>
                    </div>
                  </div>

                  {/* E. Impacted Entities & Propagation Paths */}
                  <div className="flex flex-col gap-2">
                    <span className="font-label-sm text-label-sm uppercase tracking-wider text-tertiary font-semibold flex items-center justify-between">
                      <span>Impacted Entities ({impactedAssets.length})</span>
                      <span className="text-[11px] font-normal text-outline">Transitive Cascade</span>
                    </span>

                    {impactedAssets.length === 0 ? (
                      <span className="text-xs text-tertiary italic p-2 rounded bg-surface-container-low">
                        No downstream entities affected.
                      </span>
                    ) : (
                      <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
                        {impactedAssets.map((item, idx) => (
                          <div
                            key={item.impact_id || idx}
                            className="p-2 rounded-lg bg-surface-container-low border border-surface-container-high/40 flex flex-col gap-1 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-code-md font-semibold text-primary">
                                {item.asset_schema_name}.{item.asset_name}
                              </span>
                              <div className="flex items-center gap-1">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${item.impact_type === 'DIRECT' ? 'bg-primary-fixed text-primary' : 'bg-surface-container text-tertiary'}`}>
                                  {item.impact_type}
                                </span>
                                <span className="text-[10px] text-tertiary font-code-sm">
                                  {item.hop_distance}h
                                </span>
                              </div>
                            </div>

                            {item.dependency_path && Array.isArray(item.dependency_path) && (
                              <div className="text-[11px] text-tertiary font-code-sm flex items-center gap-1 flex-wrap">
                                {item.dependency_path.join(' → ')}
                              </div>
                            )}

                            {item.impact_reason && (
                              <div className="text-[11px] text-on-surface-variant font-sans">
                                {item.impact_reason}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* F. Migration Recommendations */}
                  {Array.isArray(assessment.recommendations) && assessment.recommendations.length > 0 && (
                    <div className="p-space-sm rounded-lg bg-primary/5 border border-primary/20 flex flex-col gap-1.5 text-xs">
                      <span className="font-semibold text-primary uppercase text-[10px] tracking-wider flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px]">assignment_turned_in</span>
                        Migration Advice
                      </span>
                      <ul className="flex flex-col gap-1 text-on-surface-variant">
                        {assessment.recommendations.map((rec, idx) => (
                          <li key={idx} className="flex items-start gap-1">
                            <span className="text-primary font-bold">•</span>
                            <span>{rec}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* G. Action Footer */}
                  <div className="pt-2 border-t border-surface-container-high/40 flex items-center justify-end gap-2">
                    <button
                      className="px-3 py-1.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md transition-all shadow-sm flex items-center gap-1"
                      onClick={() => navigate(`/simulator?assetId=${assessment.target_asset_id}`)}
                    >
                      <span className="material-symbols-outlined text-[16px]">bolt</span>
                      <span>Simulate on this Table</span>
                    </button>
                  </div>
                </>
              ) : null}

            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
