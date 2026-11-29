import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import RiskBadge from '../components/RiskBadge';
import { getReports, getReportById, getDashboard } from '../services/api';
import { exportReportsToCsv } from '../utils/csvExport';
import { exportReportToPdf } from '../utils/pdfExport';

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
      return { label: 'DELETE', bg: 'bg-rose-50 text-rose-700 border-rose-200' };
    case 'ADD_COLUMN':
      return { label: 'ADD', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'RENAME_COLUMN':
      return { label: 'RENAME', bg: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'MODIFY_TYPE':
      return { label: 'MODIFY', bg: 'bg-amber-50 text-amber-700 border-amber-200' };
    default:
      return { label: type || 'CHANGE', bg: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}

const PAGE_SIZE = 10;

// ─── Skeletons ────────────────────────────────────────────────────────────────

function TableSkeleton() {
  return (
    <div className="flex flex-col divide-y divide-slate-100 animate-pulse">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="py-3.5 px-4 flex items-center justify-between gap-4">
          <div className="h-4 w-12 bg-slate-200 rounded" />
          <div className="h-4 w-32 bg-slate-100 rounded" />
          <div className="h-4 w-16 bg-slate-100 rounded" />
          <div className="h-4 w-14 bg-slate-200 rounded" />
          <div className="h-4 w-16 bg-slate-100 rounded" />
          <div className="h-4 w-24 bg-slate-100 rounded" />
          <div className="h-4 w-16 bg-slate-200 rounded" />
        </div>
      ))}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-4 animate-pulse">
      <div className="h-6 w-36 bg-slate-200 rounded" />
      <div className="h-20 bg-slate-100 rounded-lg" />
      <div className="h-24 bg-slate-100 rounded-lg" />
      <div className="h-32 bg-slate-100 rounded-lg" />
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

  // Export states
  const [exportingCsv, setExportingCsv]         = useState(false);
  const [downloadingPdfId, setDownloadingPdfId] = useState(null);
  const [exportNotice, setExportNotice]         = useState(null);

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

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const res = await exportReportsToCsv({ riskFilter, typeFilter, searchQuery });
      setExportNotice({
        type: 'success',
        message: `Successfully exported ${res.totalExported} reports to ${res.filename}`,
      });
      setTimeout(() => setExportNotice(null), 5000);
    } catch (err) {
      setExportNotice({
        type: 'error',
        message: `Failed to export CSV: ${err.message}`,
      });
    } finally {
      setExportingCsv(false);
    }
  };

  const handleDownloadPdf = async (e, reportId) => {
    if (e) e.stopPropagation();
    setDownloadingPdfId(reportId);
    try {
      const isCurrentSelected = reportId === selectedReportId;
      const filename = await exportReportToPdf(
        reportId,
        isCurrentSelected && reportDetail ? reportDetail : null
      );
      setExportNotice({
        type: 'success',
        message: `Assessment report downloaded as ${filename}`,
      });
      setTimeout(() => setExportNotice(null), 5000);
    } catch (err) {
      setExportNotice({
        type: 'error',
        message: `Failed to generate PDF: ${err.message}`,
      });
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const assessment = reportDetail?.assessment;
  const impactedAssets = reportDetail?.impacted_assets || [];

  return (
    <div className="flex flex-col w-full gap-6">

      {/* ── 1. Page Header ───────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Simulation Reports &amp; History
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Audit log of schema change assessments, historical risk scores, impacted dependencies, and migration recommendations.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Refresh button */}
          <button
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium border border-slate-200/80 shadow-xs transition-colors"
            onClick={() => {
              fetchStats();
              fetchReportList();
            }}
            title="Refresh reports list"
          >
            <span className={`material-symbols-outlined text-[16px] text-slate-500 ${loading ? 'animate-spin' : ''}`}>
              refresh
            </span>
            <span>Refresh</span>
          </button>

          {/* Export CSV button */}
          <button
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium border border-slate-200/80 shadow-xs transition-colors disabled:opacity-50"
            onClick={handleExportCsv}
            disabled={exportingCsv || totalCount === 0}
            title="Export all matching reports to sanitized CSV"
          >
            <span className={`material-symbols-outlined text-[16px] text-blue-600 ${exportingCsv ? 'animate-spin' : ''}`}>
              {exportingCsv ? 'progress_activity' : 'download'}
            </span>
            <span>{exportingCsv ? 'Exporting...' : 'Export CSV'}</span>
          </button>

          {/* New Simulation button */}
          <button
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shadow-xs transition-colors"
            onClick={() => navigate('/simulator')}
          >
            <span className="material-symbols-outlined text-[16px]">add_chart</span>
            <span>Launch Simulation</span>
          </button>
        </div>
      </div>

      {/* ── Export / Action Notice Toast ─────────────────────────────── */}
      {exportNotice && (
        <div
          className={`flex items-center justify-between px-4 py-2.5 rounded-lg border text-xs font-medium ${
            exportNotice.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">
              {exportNotice.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{exportNotice.message}</span>
          </div>
          <button
            className="text-slate-400 hover:text-slate-600 text-sm ml-4"
            onClick={() => setExportNotice(null)}
          >
            ✕
          </button>
        </div>
      )}

      {/* ── 2. Compact KPI Summary Cards ─────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Simulations */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Simulations
            </span>
            <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
              <span className="material-symbols-outlined text-[18px]">query_stats</span>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-900">
                {stats.total}
              </span>
              <span className="text-xs text-slate-500">Assessments</span>
            </div>
            <span className="text-[11px] text-slate-400 mt-1 block">Persisted in datatrace_db</span>
          </div>
        </div>

        {/* High Risk Detected */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-rose-600">
              High Risk Detected
            </span>
            <div className="w-8 h-8 rounded-lg bg-rose-50 flex items-center justify-center text-rose-600">
              <span className="material-symbols-outlined text-[18px]">crisis_alert</span>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-rose-700">
                {stats.high}
              </span>
              <span className="text-xs font-mono font-medium text-rose-600">
                {stats.total > 0 ? `${Math.round((stats.high / stats.total) * 100)}%` : '0%'}
              </span>
            </div>
            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
              <div
                className="bg-rose-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${stats.total > 0 ? (stats.high / stats.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        </div>

        {/* Medium Risk */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-600">
              Medium Risk
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600">
              <span className="material-symbols-outlined text-[18px]">warning</span>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-amber-700">
                {stats.medium}
              </span>
              <span className="text-xs font-mono font-medium text-amber-600">
                {stats.total > 0 ? `${Math.round((stats.medium / stats.total) * 100)}%` : '0%'}
              </span>
            </div>
            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
              <div
                className="bg-amber-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${stats.total > 0 ? (stats.medium / stats.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        </div>

        {/* Low Risk */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Low Risk
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
              <span className="material-symbols-outlined text-[18px]">verified_user</span>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-emerald-700">
                {stats.low}
              </span>
              <span className="text-xs font-mono font-medium text-emerald-600">
                {stats.total > 0 ? `${Math.round((stats.low / stats.total) * 100)}%` : '0%'}
              </span>
            </div>
            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${stats.total > 0 ? (stats.low / stats.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ── 3. Filters Toolbar ────────────────────────────────────────── */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Search box */}
        <div className="flex-1 flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
          <span className="material-symbols-outlined text-slate-400 text-[18px]">search</span>
          <input
            type="text"
            className="w-full bg-transparent text-slate-800 text-xs focus:outline-none placeholder:text-slate-400"
            placeholder="Search within page by ID, target table, column, or operation…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="text-slate-400 hover:text-slate-600 text-xs"
              title="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        {/* Filter dropdowns */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Risk filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs">
            <span className="material-symbols-outlined text-slate-500 text-[16px]">signal_cellular_alt</span>
            <select
              className="bg-transparent text-slate-700 font-medium focus:outline-none cursor-pointer"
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
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs">
            <span className="material-symbols-outlined text-slate-500 text-[16px]">category</span>
            <select
              className="bg-transparent text-slate-700 font-medium focus:outline-none cursor-pointer"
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
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-medium transition-colors border border-slate-200"
              onClick={handleClearFilters}
              title="Reset all filters"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* ── Error Banner ─────────────────────────────────────────────── */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between text-rose-800 text-sm">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px]">error</span>
            <span>{error}</span>
          </div>
          <button
            className="px-3 py-1 rounded bg-white text-rose-700 text-xs font-medium border border-rose-200 hover:bg-rose-50"
            onClick={fetchReportList}
          >
            Retry
          </button>
        </div>
      )}

      {/* ── 4. Main Two-Column Master-Detail Layout ──────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

        {/* ── Left Column: Simulation History Table (7 cols) ─────────── */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider border-b border-slate-200">
                    <th className="py-3 px-3.5">ID</th>
                    <th className="py-3 px-3">Target Object</th>
                    <th className="py-3 px-3">Operation</th>
                    <th className="py-3 px-3 text-center">Score</th>
                    <th className="py-3 px-3">Impacted</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="p-0">
                        <TableSkeleton />
                      </td>
                    </tr>
                  ) : filteredReports.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center text-slate-500">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <span className="material-symbols-outlined text-[36px] text-slate-300">search_off</span>
                          <span className="font-medium text-sm text-slate-800">No simulation reports found</span>
                          <span className="text-xs text-slate-500 max-w-sm">
                            {totalCount === 0
                              ? 'No simulations have been performed yet. Run one from the Simulator!'
                              : 'No reports match your current search and filter criteria.'}
                          </span>
                          {totalCount === 0 ? (
                            <button
                              className="mt-2 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-medium text-xs hover:bg-blue-700"
                              onClick={() => navigate('/simulator')}
                            >
                              Launch First Simulation
                            </button>
                          ) : (
                            <button
                              className="mt-2 text-blue-600 font-medium text-xs hover:underline"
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
                      const isDownloadingThis = downloadingPdfId === r.assessment_id;

                      return (
                        <tr
                          key={r.assessment_id}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50/70 hover:bg-blue-50'
                              : 'hover:bg-slate-50/80'
                          }`}
                          onClick={() => handleSelectReport(r.assessment_id)}
                        >
                          {/* Assessment ID */}
                          <td className="py-3 px-3.5 font-mono font-medium text-blue-600 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-blue-600' : 'bg-transparent'}`} />
                              <span>#{r.assessment_id}</span>
                            </div>
                          </td>

                          {/* Target Table & Column */}
                          <td className="py-3 px-3">
                            <div className="font-mono text-xs font-semibold text-slate-900 truncate max-w-[120px]" title={r.target_asset_name}>
                              {r.target_asset_name}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 truncate max-w-[120px]" title={r.target_column_name || '—'}>
                              {r.target_column_name || '—'}
                            </div>
                          </td>

                          {/* Operation Badge */}
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${badge.bg}`}>
                              {badge.label}
                            </span>
                          </td>

                          {/* Risk Score & Badge */}
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="font-mono text-xs font-bold text-slate-900">
                                {r.risk_score}
                                <span className="text-[10px] text-slate-400 font-normal">/100</span>
                              </span>
                              <RiskBadge level={r.risk_level} className="!text-[9px] !py-0 !px-1.5" />
                            </div>
                          </td>

                          {/* Impacted Count */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="font-semibold text-slate-900">{r.total_impact_count}</span>
                            <span className="text-slate-400 text-[11px] ml-1">
                              ({r.direct_impact_count}d / {r.indirect_impact_count}i)
                            </span>
                          </td>

                          {/* Date */}
                          <td className="py-3 px-3 text-[11px] text-slate-500 whitespace-nowrap">
                            {formatDate(r.assessed_at)}
                          </td>

                          {/* Actions: Download PDF + Inspect */}
                          <td className="py-3 px-3.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <button
                                className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-white transition-colors"
                                onClick={(e) => handleDownloadPdf(e, r.assessment_id)}
                                title="Download Assessment PDF"
                                disabled={isDownloadingThis}
                              >
                                <span className={`material-symbols-outlined text-[16px] ${isDownloadingThis ? 'animate-spin text-blue-600' : ''}`}>
                                  {isDownloadingThis ? 'progress_activity' : 'file_download'}
                                </span>
                              </button>
                              <button
                                className={`text-xs font-medium px-2 py-0.5 rounded transition-colors ${
                                  isSelected
                                    ? 'bg-blue-600 text-white'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                                onClick={() => handleSelectReport(r.assessment_id)}
                              >
                                {isSelected ? 'Viewing' : 'Inspect'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Pagination Footer */}
            <div className="px-4 py-3 bg-slate-50/70 flex items-center justify-between text-xs text-slate-500 border-t border-slate-200">
              <span>
                Showing {filteredReports.length > 0 ? (page - 1) * PAGE_SIZE + 1 : 0}–
                {Math.min(page * PAGE_SIZE, totalCount)} of {totalCount} reports
              </span>

              <div className="flex items-center gap-1">
                <button
                  className={`p-1 rounded bg-white hover:bg-slate-100 border border-slate-200 transition-colors ${page <= 1 ? 'opacity-40 cursor-not-allowed' : ''}`}
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  title="Previous page"
                >
                  <span className="material-symbols-outlined text-[16px]">chevron_left</span>
                </button>
                <span className="px-2 font-medium text-slate-700">
                  Page {page} of {totalPages}
                </span>
                <button
                  className={`p-1 rounded bg-white hover:bg-slate-100 border border-slate-200 transition-colors ${page >= totalPages ? 'opacity-40 cursor-not-allowed' : ''}`}
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  title="Next page"
                >
                  <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                </button>
              </div>
            </div>
          </div>

          {/* Audit Trail Note */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 flex items-start gap-2.5">
            <span className="material-symbols-outlined text-blue-600 text-[18px] shrink-0 mt-0.5">verified</span>
            <p className="text-xs text-slate-600 leading-relaxed">
              Assessments are permanently recorded in <code className="font-mono text-blue-600 font-medium">audit_logs</code> and <code className="font-mono text-blue-600 font-medium">risk_assessments</code>. Results represent rule-based dependency analysis executed against persisted replica metadata without altering target databases.
            </p>
          </div>
        </div>

        {/* ── Right Column: Selected Report Details Panel (5 cols) ───── */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden flex flex-col gap-4 p-5">

            {!selectedReportId ? (
              <div className="py-16 px-4 text-center flex flex-col items-center justify-center gap-2 text-slate-400">
                <span className="material-symbols-outlined text-[40px] text-slate-300">description</span>
                <span className="font-medium text-sm text-slate-700">Select a Report</span>
                <p className="text-xs text-slate-500 max-w-xs">
                  Click any simulation row on the left to inspect its schema change details, dependency cascade, and recommendations.
                </p>
              </div>
            ) : detailLoading ? (
              <DetailSkeleton />
            ) : detailError ? (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex flex-col gap-1">
                <span className="font-semibold text-sm">Failed to load report</span>
                <span className="text-xs">{detailError}</span>
                <button
                  className="mt-2 text-xs font-semibold text-blue-600 underline self-start"
                  onClick={() => setSelectedReportId(selectedReportId)}
                >
                  Retry
                </button>
              </div>
            ) : assessment ? (
              <>
                {/* A. Report Header Banner */}
                <div className="flex flex-col gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-blue-600 text-white">
                        ASSESSMENT #{assessment.assessment_id}
                      </span>
                      <RiskBadge level={assessment.risk_level} />
                    </div>
                    {/* PDF Export button right at the top */}
                    <button
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium border border-slate-200 shadow-xs transition-colors disabled:opacity-50"
                      onClick={(e) => handleDownloadPdf(e, assessment.assessment_id)}
                      disabled={downloadingPdfId === assessment.assessment_id}
                      title="Download PDF report"
                    >
                      <span className={`material-symbols-outlined text-[15px] text-blue-600 ${downloadingPdfId === assessment.assessment_id ? 'animate-spin' : ''}`}>
                        {downloadingPdfId === assessment.assessment_id ? 'progress_activity' : 'file_download'}
                      </span>
                      <span>PDF</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[14px]">person</span>
                      <span>Proposed by <strong className="text-slate-700 font-medium">{assessment.proposed_by || 'system'}</strong></span>
                      <span>•</span>
                      <span>Change ID: #{assessment.change_id}</span>
                    </div>
                    <span>{formatDate(assessment.assessed_at)}</span>
                  </div>
                </div>

                {/* B. Proposed Change Target Card */}
                <div className="bg-slate-50 p-3.5 rounded-lg flex flex-col gap-2 border border-slate-200/80">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Target &amp; Operation
                  </span>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Target Table:</span>
                      <span className="font-mono text-xs font-semibold text-blue-600">
                        {assessment.target_schema_name}.{assessment.target_asset_name}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Target Column:</span>
                      <span className="font-mono text-xs font-semibold text-slate-800">
                        {assessment.target_column_name || '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60">
                    <span className="text-xs text-slate-500">Operation:</span>
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white text-slate-800 border border-slate-200">
                      {assessment.change_type}
                    </span>
                  </div>

                  {assessment.rationale && (
                    <div className="mt-1 p-2 rounded bg-white border border-slate-200/60 text-xs text-slate-600 italic">
                      <strong className="text-slate-400 block not-italic text-[10px] uppercase font-sans">Rationale:</strong>
                      "{assessment.rationale}"
                    </div>
                  )}
                </div>

                {/* C. Risk Score & Breakdown */}
                <div className="bg-slate-50 p-3.5 rounded-lg flex flex-col gap-2 border border-slate-200/80">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Calculated Risk Score
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      Max Depth: <strong>{assessment.max_traversal_depth} hops</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold font-mono text-slate-900 leading-none">
                      {assessment.risk_score}
                      <span className="text-xs text-slate-400 font-normal ml-0.5">/100</span>
                    </span>
                    <div className="flex-1 flex flex-col gap-1">
                      <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            assessment.risk_level === 'HIGH' || assessment.risk_level === 'CRITICAL'
                              ? 'bg-rose-500'
                              : assessment.risk_level === 'MEDIUM'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, assessment.risk_score || 0)}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-slate-500 line-clamp-2">
                        {assessment.summary}
                      </span>
                    </div>
                  </div>

                  {/* Formula weights */}
                  {assessment.score_breakdown && (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 text-[11px] text-center">
                      <div className="p-1.5 rounded bg-white border border-slate-200/60">
                        <span className="text-slate-400 block text-[10px]">Severity</span>
                        <span className="font-bold font-mono text-slate-800">
                          {assessment.score_breakdown.severity || 0}
                        </span>
                      </div>
                      <div className="p-1.5 rounded bg-white border border-slate-200/60">
                        <span className="text-slate-400 block text-[10px]">Criticality</span>
                        <span className="font-bold font-mono text-slate-800">
                          {assessment.score_breakdown.max_criticality_score || 0}
                        </span>
                      </div>
                      <div className="p-1.5 rounded bg-white border border-slate-200/60">
                        <span className="text-slate-400 block text-[10px]">Breadth</span>
                        <span className="font-bold font-mono text-slate-800">
                          {assessment.score_breakdown.impact_breadth_score || 0}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* D. Impact Summary (Direct vs Indirect) */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                    <span className="text-slate-500 block font-semibold uppercase text-[10px]">Direct Impacts</span>
                    <span className="text-lg font-bold text-blue-600 font-mono">
                      {assessment.direct_impact_count}
                    </span>
                    <span className="text-slate-400 text-[11px] block">1 hop dependents</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                    <span className="text-slate-500 block font-semibold uppercase text-[10px]">Indirect Cascades</span>
                    <span className="text-lg font-bold text-slate-800 font-mono">
                      {assessment.indirect_impact_count}
                    </span>
                    <span className="text-slate-400 text-[11px] block">2+ hop downstream</span>
                  </div>
                </div>

                {/* E. Impacted Entities & Propagation Paths */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Impacted Entities ({impactedAssets.length})
                    </span>
                    <span className="text-[11px] text-slate-400">Transitive Cascade</span>
                  </div>

                  {impactedAssets.length === 0 ? (
                    <span className="text-xs text-slate-400 italic p-3 rounded bg-slate-50 border border-slate-200/80">
                      No downstream entities affected.
                    </span>
                  ) : (
                    <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
                      {impactedAssets.map((item, idx) => (
                        <div
                          key={item.impact_id || idx}
                          className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 flex flex-col gap-1 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-blue-600">
                              {item.asset_schema_name}.{item.asset_name}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                  item.impact_type === 'DIRECT'
                                    ? 'bg-blue-100 text-blue-700'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {item.impact_type}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {item.hop_distance}h
                              </span>
                            </div>
                          </div>

                          {item.dependency_path && Array.isArray(item.dependency_path) && (
                            <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1 flex-wrap">
                              {item.dependency_path.join(' → ')}
                            </div>
                          )}

                          {item.impact_reason && (
                            <div className="text-[11px] text-slate-600 font-sans">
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
                  <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200/80 flex flex-col gap-1.5 text-xs">
                    <span className="font-semibold text-blue-800 uppercase text-[10px] tracking-wider flex items-center gap-1">
                      <span className="material-symbols-outlined text-[15px]">assignment_turned_in</span>
                      Migration Advice
                    </span>
                    <ul className="flex flex-col gap-1 text-slate-700">
                      {assessment.recommendations.map((rec, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-blue-600 font-bold">•</span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* G. Action Footer */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs border border-slate-200 shadow-xs transition-colors disabled:opacity-50"
                    onClick={(e) => handleDownloadPdf(e, assessment.assessment_id)}
                    disabled={downloadingPdfId === assessment.assessment_id}
                  >
                    <span className={`material-symbols-outlined text-[16px] text-blue-600 ${downloadingPdfId === assessment.assessment_id ? 'animate-spin' : ''}`}>
                      {downloadingPdfId === assessment.assessment_id ? 'progress_activity' : 'file_download'}
                    </span>
                    <span>Download PDF</span>
                  </button>

                  <button
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs transition-colors shadow-xs"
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
  );
}
