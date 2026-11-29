import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  RotateCcw,
  Search,
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
import ReportDetailsModal from '../components/reports/ReportDetailsModal';
import { useAnalysisHistory } from '../context/AnalysisHistoryContext';
import type { ChangeType, RiskLevel } from '../types/api';
import type { StoredAnalysisReport } from '../types/reports';
import {
  downloadReportAsPdf,
  exportReportsToCsv,
} from '../utils/reportExport';

type SortField =
  | 'run_id'
  | 'target_asset_name'
  | 'risk_score'
  | 'total_impact_count'
  | 'created_at';
type SortDirection = 'asc' | 'desc';

const CHANGE_TYPE_LABELS: Record<ChangeType, string> = {
  ADD_COLUMN: 'Add Column',
  DROP_COLUMN: 'Drop Column',
  RENAME_COLUMN: 'Rename Column',
  CHANGE_COLUMN_TYPE: 'Change Column Type',
  DROP_TABLE: 'Drop Table',
  RENAME_TABLE: 'Rename Table',
};

const OPERATION_FILTER_OPTIONS: Array<{ value: 'ALL' | ChangeType; label: string }> = [
  { value: 'ALL', label: 'All Operations' },
  { value: 'DROP_COLUMN', label: 'Drop Column' },
  { value: 'ADD_COLUMN', label: 'Add Column' },
  { value: 'RENAME_COLUMN', label: 'Rename Column' },
  { value: 'CHANGE_COLUMN_TYPE', label: 'Change Column Type' },
  { value: 'DROP_TABLE', label: 'Drop Table' },
  { value: 'RENAME_TABLE', label: 'Rename Table' },
];

const RISK_FILTER_OPTIONS: Array<{ value: 'ALL' | RiskLevel; label: string }> = [
  { value: 'ALL', label: 'All Risk Levels' },
  { value: 'HIGH', label: 'High Risk' },
  { value: 'MEDIUM', label: 'Medium Risk' },
  { value: 'LOW', label: 'Low Risk' },
];

const PAGE_SIZE_OPTIONS = [5, 10, 20] as const;

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Reports & Analysis History page backed by the shared AnalysisHistoryContext.
 */
export default function Reports() {
  const { reports, summaryCounts } = useAnalysisHistory();

  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<'ALL' | RiskLevel>('ALL');
  const [operationFilter, setOperationFilter] = useState<'ALL' | ChangeType>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortField, setSortField] = useState<SortField>('run_id');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedReport, setSelectedReport] = useState<StoredAnalysisReport | null>(
    null,
  );

  const filteredReports = useMemo(() => {
    const query = searchQuery.trim().toLowerCase().replace(/^#/, '');
    const fromTime = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toTime = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

    return reports.filter((report) => {
      if (riskFilter !== 'ALL' && report.risk_level !== riskFilter) {
        return false;
      }
      if (operationFilter !== 'ALL' && report.change_type !== operationFilter) {
        return false;
      }
      if (fromTime !== null || toTime !== null) {
        const createdTime = new Date(report.created_at).getTime();
        if (!Number.isNaN(createdTime)) {
          if (fromTime !== null && createdTime < fromTime) return false;
          if (toTime !== null && createdTime > toTime) return false;
        }
      }
      if (query.length > 0) {
        const assetText = `${report.target_asset_name}${
          report.target_column_name ? `.${report.target_column_name}` : ''
        }`.toLowerCase();
        const runIdText = String(report.run_id);
        return assetText.includes(query) || runIdText.includes(query);
      }
      return true;
    });
  }, [reports, searchQuery, riskFilter, operationFilter, fromDate, toDate]);

  const sortedReports = useMemo(() => {
    const copy = [...filteredReports];
    copy.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'run_id':
          cmp = a.run_id - b.run_id;
          break;
        case 'risk_score':
          cmp = a.risk_score - b.risk_score;
          break;
        case 'total_impact_count':
          cmp = a.total_impact_count - b.total_impact_count;
          break;
        case 'target_asset_name': {
          const aName = `${a.target_asset_name}${a.target_column_name ?? ''}`;
          const bName = `${b.target_asset_name}${b.target_column_name ?? ''}`;
          cmp = aName.localeCompare(bName);
          break;
        }
        case 'created_at':
          cmp =
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          break;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filteredReports, sortField, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(sortedReports.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, riskFilter, operationFilter, fromDate, toDate, pageSize]);

  const paginatedReports = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedReports.slice(start, start + pageSize);
  }, [sortedReports, safePage, pageSize]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    riskFilter !== 'ALL' ||
    operationFilter !== 'ALL' ||
    fromDate.length > 0 ||
    toDate.length > 0;

  const handleClearFilters = () => {
    setSearchQuery('');
    setRiskFilter('ALL');
    setOperationFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'target_asset_name' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-blue-600" />
    ) : (
      <ArrowDown className="h-3 w-3 text-blue-600" />
    );
  };

  const startIndex = sortedReports.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIndex = Math.min(safePage * pageSize, sortedReports.length);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-500">
            <Link to="/" className="hover:text-blue-600 transition-colors">
              Home
            </Link>
            <span>/</span>
            <span className="font-semibold text-slate-800">Reports</span>
          </div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold text-slate-900">
            <FileText className="h-6 w-6 text-blue-600" />
            Reports &amp; Analysis History
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Audit historical and newly saved schema impact simulations, export CSV/PDF reports, and inspect affected downstream dependencies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => exportReportsToCsv(sortedReports)}
            disabled={sortedReports.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span>Export CSV</span>
          </button>
          <Link
            to="/simulator"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            <FlaskConical className="h-4 w-4" />
            <span>New Simulation</span>
          </Link>
        </div>
      </div>

      {/* Report Summary Cards */}
      <section
        aria-label="Report summary metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Analysis Runs
            </span>
            <span className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-slate-900">
            {summaryCounts.total}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Saved &amp; historical simulations
          </p>
        </div>

        <div className="rounded-xl border border-red-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-red-700">
              High-Risk Analyses
            </span>
            <span className="rounded-lg bg-red-50 p-2 text-red-600">
              <AlertCircle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-red-600">
            {summaryCounts.HIGH}
          </p>
          <p className="mt-1 text-xs text-slate-500">Score 60–100</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              Medium-Risk Analyses
            </span>
            <span className="rounded-lg bg-amber-50 p-2 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-amber-600">
            {summaryCounts.MEDIUM}
          </p>
          <p className="mt-1 text-xs text-slate-500">Score 30–59</p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Low-Risk Analyses
            </span>
            <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold text-emerald-600">
            {summaryCounts.LOW}
          </p>
          <p className="mt-1 text-xs text-slate-500">Score 0–29</p>
        </div>
      </section>

      {/* Search, Date Range, and Filtering Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Search Input */}
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Search by asset name or run ID"
              placeholder="Search by asset name or run ID (e.g. customers, #12)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          {/* Risk Level Filter */}
          <div className="md:col-span-3">
            <select
              aria-label="Filter by risk level"
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value as 'ALL' | RiskLevel)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              {RISK_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Operation Type Filter */}
          <div className="md:col-span-3">
            <select
              aria-label="Filter by operation type"
              value={operationFilter}
              onChange={(e) =>
                setOperationFilter(e.target.value as 'ALL' | ChangeType)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              {OPERATION_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Clear Filters */}
          <div className="flex items-center md:col-span-1 md:justify-end">
            <button
              type="button"
              onClick={handleClearFilters}
              disabled={!hasActiveFilters}
              title="Reset filters"
              className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 transition-colors md:w-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="md:sr-only">Reset</span>
            </button>
          </div>
        </div>

        {/* Date Range Row */}
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
          <span className="text-xs font-medium text-slate-500">Date Range:</span>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <span>From</span>
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <span>To</span>
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Analysis History Table / Mobile Cards */}
      <section
        aria-labelledby="reports-history-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <h2
            id="reports-history-heading"
            className="text-sm font-semibold text-slate-900"
          >
            Analysis History ({sortedReports.length}
            {hasActiveFilters ? ` of ${reports.length}` : ''})
          </h2>

          <label className="flex items-center gap-2 text-xs text-slate-600">
            <span>Rows per page:</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        </div>

        {paginatedReports.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-800">
              No matching analysis reports
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try adjusting your search query, date range, or clearing active filters.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <ul className="divide-y divide-slate-200 md:hidden">
              {paginatedReports.map((run) => (
                <li key={run.run_id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-700">
                          #{run.run_id}
                        </span>
                        <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                          {CHANGE_TYPE_LABELS[run.change_type]}
                        </span>
                      </div>
                      <p className="mt-1.5 font-mono text-xs font-semibold text-slate-900">
                        {run.target_asset_name}
                        {run.target_column_name ? `.${run.target_column_name}` : ''}
                      </p>
                    </div>
                    <RiskBadge level={run.risk_level} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="font-mono font-semibold text-slate-900">
                      Score: {run.risk_score}/100
                    </span>
                    <span>
                      Impacted: {run.total_impact_count} ({run.direct_impact_count}d /{' '}
                      {run.indirect_impact_count}i)
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDateTime(run.created_at)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => downloadReportAsPdf(run)}
                        aria-label={`Download PDF for Run #${run.run_id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedReport(run)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View Details</span>
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('run_id')}
                        className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
                      >
                        <span>Run ID</span>
                        {renderSortIcon('run_id')}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('target_asset_name')}
                        className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
                      >
                        <span>Target Asset</span>
                        {renderSortIcon('target_asset_name')}
                      </button>
                    </th>
                    <th className="px-4 py-3">Change Operation</th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('risk_score')}
                        className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
                      >
                        <span>Risk Score</span>
                        {renderSortIcon('risk_score')}
                      </button>
                    </th>
                    <th className="px-4 py-3">Risk Level</th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('total_impact_count')}
                        className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
                      >
                        <span>Impacted Assets</span>
                        {renderSortIcon('total_impact_count')}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('created_at')}
                        className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
                      >
                        <span>Date &amp; Time</span>
                        {renderSortIcon('created_at')}
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {paginatedReports.map((run) => (
                    <tr
                      key={run.run_id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700">
                        #{run.run_id}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-slate-900">
                        {run.target_asset_name}
                        {run.target_column_name ? (
                          <span className="text-slate-500">
                            .{run.target_column_name}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-block rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-medium text-blue-700">
                          {CHANGE_TYPE_LABELS[run.change_type]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums">
                        {run.risk_score}/100
                      </td>
                      <td className="px-4 py-3">
                        <RiskBadge level={run.risk_level} />
                      </td>
                      <td className="px-4 py-3 text-slate-700 tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {run.total_impact_count}
                        </span>{' '}
                        <span className="text-slate-500">
                          ({run.direct_impact_count} direct /{' '}
                          {run.indirect_impact_count} indirect)
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                        {formatDateTime(run.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => downloadReportAsPdf(run)}
                            title={`Download PDF for Run #${run.run_id}`}
                            aria-label={`Download PDF for Run #${run.run_id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedReport(run)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-600 transition-colors hover:border-blue-200 hover:bg-blue-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View Details</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-600">
              <span>
                Showing <span className="font-semibold text-slate-900">{startIndex}</span>–
                <span className="font-semibold text-slate-900">{endIndex}</span> of{' '}
                <span className="font-semibold text-slate-900">{sortedReports.length}</span>{' '}
                reports
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Previous</span>
                </button>
                <span className="px-2 font-medium text-slate-800">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Report Details Modal */}
      <ReportDetailsModal
        report={selectedReport}
        onClose={() => setSelectedReport(null)}
      />
    </div>
  );
}
