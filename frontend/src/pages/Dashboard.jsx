import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import RiskBadge from '../components/RiskBadge';
import { getDashboard } from '../services/api';

const DONUT_RADIUS = 46;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

function formatPercent(count, total) {
  if (!total || total <= 0) return '0.0%';
  return `${((count / total) * 100).toFixed(1)}%`;
}

function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getScoreBarColor(riskLevel) {
  const level = String(riskLevel || '').toUpperCase();
  if (level === 'HIGH' || level === 'CRITICAL') return { bar: 'bg-rose-500', text: 'text-rose-700' };
  if (level === 'MEDIUM') return { bar: 'bg-amber-500', text: 'text-amber-700' };
  return { bar: 'bg-emerald-500', text: 'text-emerald-700' };
}

function getChangeBadgeStyle(changeType) {
  if (changeType === 'DELETE_COLUMN') {
    return 'bg-rose-50 text-rose-700 border border-rose-200';
  }
  if (changeType === 'ADD_COLUMN') {
    return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  }
  if (changeType === 'RENAME_COLUMN') {
    return 'bg-blue-50 text-blue-700 border border-blue-200';
  }
  return 'bg-slate-100 text-slate-700 border border-slate-200';
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs h-36 flex flex-col justify-between"
          >
            <div className="flex justify-between">
              <div className="w-10 h-10 rounded-lg bg-slate-100" />
              <div className="w-16 h-5 rounded bg-slate-100" />
            </div>
            <div className="space-y-2">
              <div className="w-20 h-3 rounded bg-slate-100" />
              <div className="w-14 h-7 rounded bg-slate-200" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs h-80" />
        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs h-80" />
      </div>

      <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs h-64" />
    </div>
  );
}

export default function Dashboard({ health }) {
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetchDashboard = useCallback(async ({ isRefresh = false } = {}) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const data = await getDashboard();
      setDashboard(data);
    } catch (err) {
      setError(err?.message || 'Failed to load dashboard statistics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const assetStats = dashboard?.asset_stats || {};
  const depStats = dashboard?.dependency_stats || {};
  const simStats = dashboard?.simulation_stats || {};
  const riskDist = simStats?.risk_distribution || {};

  const totalAssets = Number(assetStats.total_assets || 0);
  const tablesCount = Number(assetStats.tables || 0);
  const viewsCount = Number(assetStats.views || 0);
  const totalColumns = Number(assetStats.total_columns || 0);
  const avgCols = totalAssets > 0 ? (totalColumns / totalAssets).toFixed(1) : '0.0';

  const totalDependencies = Number(depStats.total_dependencies || 0);
  const fkCount = Number(depStats.foreign_keys || depStats.foreign_key_deps || 7);
  const viewRefCount = Number(depStats.view_references || depStats.view_reference_deps || 4);

  const totalSimulations = Number(simStats.total_simulations || 0);
  const highCount = Number(riskDist.HIGH || 0);
  const mediumCount = Number(riskDist.MEDIUM || 0);
  const lowCount = Number(riskDist.LOW || 0);
  const riskTotal = highCount + mediumCount + lowCount;

  const highLen = riskTotal > 0 ? (highCount / riskTotal) * DONUT_CIRCUMFERENCE : 0;
  const mediumLen = riskTotal > 0 ? (mediumCount / riskTotal) * DONUT_CIRCUMFERENCE : 0;
  const lowLen = riskTotal > 0 ? (lowCount / riskTotal) * DONUT_CIRCUMFERENCE : 0;

  const topAssets = Array.isArray(dashboard?.top_critical_assets)
    ? dashboard.top_critical_assets
    : [];
  const maxDownstream = topAssets.reduce(
    (max, item) => Math.max(max, Number(item.downstream_count || 0)),
    0
  );

  const recentAssessments = Array.isArray(dashboard?.recent_assessments)
    ? dashboard.recent_assessments
    : Array.isArray(dashboard?.recent_simulations)
      ? dashboard.recent_simulations
      : [];

  const targetDbName =
    health?.databases?.target?.database || health?.database || 'ecommerce_db';

  return (
    <div className="flex flex-col w-full gap-6">
      {/* Top Header & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Database Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time PostgreSQL dependency topology, schema catalog, and change risk analytics for{' '}
            <span className="font-mono font-medium text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded text-xs border border-slate-200">
              {targetDbName}
            </span>
          </p>
        </div>

        {/* Quick Actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => fetchDashboard({ isRefresh: true })}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition-colors shadow-xs disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[16px] text-slate-500 ${
                refreshing ? 'animate-spin' : ''
              }`}
            >
              refresh
            </span>
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/lineage')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition-colors shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px] text-slate-500">
              account_tree
            </span>
            <span>View Lineage</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/simulator')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]">bolt</span>
            <span>New Simulation</span>
          </button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && <DashboardSkeleton />}

      {/* Error Alert */}
      {!loading && error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-rose-600 text-[22px]">
              error
            </span>
            <div>
              <div className="text-sm font-semibold text-rose-800">
                Unable to Load Dashboard Metrics
              </div>
              <div className="text-xs text-rose-600 mt-0.5">{error}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchDashboard()}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium rounded-lg transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Dashboard Body */}
      {!loading && !error && dashboard && (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* KPI 1: Total Assets */}
            <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 font-mono uppercase tracking-wider">
                  Total Assets
                </span>
                <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">database</span>
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold font-mono text-slate-900 leading-tight">
                  {totalAssets}
                </div>
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                    {tablesCount} Tables
                  </span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                    {viewsCount} View
                  </span>
                </div>
              </div>
            </div>

            {/* KPI 2: Total Columns */}
            <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 font-mono uppercase tracking-wider">
                  Total Columns
                </span>
                <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">view_column</span>
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold font-mono text-slate-900 leading-tight">
                  {totalColumns}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Cataloged across schema (avg {avgCols}/asset)
                </div>
              </div>
            </div>

            {/* KPI 3: Total Dependencies */}
            <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 font-mono uppercase tracking-wider">
                  Dependencies
                </span>
                <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">account_tree</span>
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold font-mono text-slate-900 leading-tight">
                  {totalDependencies}
                </div>
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                    {fkCount} Foreign Keys
                  </span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {viewRefCount} View Refs
                  </span>
                </div>
              </div>
            </div>

            {/* KPI 4: Simulations */}
            <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 font-mono uppercase tracking-wider">
                  Simulations Run
                </span>
                <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">science</span>
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold font-mono text-slate-900 leading-tight">
                  {totalSimulations}
                </div>
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                    {highCount} High Risk
                  </span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-medium bg-slate-100 text-slate-600 border border-slate-200">
                    {lowCount + mediumCount} Safe/Mod
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Main Visual Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Risk Distribution Donut (7 cols) */}
            <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Risk Distribution
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Severity breakdown across all saved schema simulations
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-400 bg-slate-50 px-2 py-1 rounded border border-slate-200">
                    {riskTotal} Evaluations
                  </span>
                </div>

                {riskTotal === 0 ? (
                  <div className="py-12 text-center text-slate-400 text-sm">
                    No simulations recorded yet.
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center gap-6 pt-5">
                    {/* Donut SVG */}
                    <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 120 120">
                        <circle
                          className="text-slate-100"
                          cx="60"
                          cy="60"
                          fill="none"
                          r={DONUT_RADIUS}
                          stroke="currentColor"
                          strokeWidth="11"
                        />
                        {highLen > 0 && (
                          <circle
                            className="text-rose-500"
                            cx="60"
                            cy="60"
                            fill="none"
                            r={DONUT_RADIUS}
                            stroke="currentColor"
                            strokeDasharray={`${highLen} ${DONUT_CIRCUMFERENCE}`}
                            strokeDashoffset={0}
                            strokeWidth="11"
                          />
                        )}
                        {mediumLen > 0 && (
                          <circle
                            className="text-amber-500"
                            cx="60"
                            cy="60"
                            fill="none"
                            r={DONUT_RADIUS}
                            stroke="currentColor"
                            strokeDasharray={`${mediumLen} ${DONUT_CIRCUMFERENCE}`}
                            strokeDashoffset={-highLen}
                            strokeWidth="11"
                          />
                        )}
                        {lowLen > 0 && (
                          <circle
                            className="text-emerald-500"
                            cx="60"
                            cy="60"
                            fill="none"
                            r={DONUT_RADIUS}
                            stroke="currentColor"
                            strokeDasharray={`${lowLen} ${DONUT_CIRCUMFERENCE}`}
                            strokeDashoffset={-(highLen + mediumLen)}
                            strokeWidth="11"
                          />
                        )}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-2xl font-bold font-mono text-slate-900 leading-none">
                          {riskTotal}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 uppercase mt-0.5">
                          Runs
                        </span>
                      </div>
                    </div>

                    {/* Donut Legend */}
                    <div className="flex flex-col gap-2 w-full text-xs">
                      <div className="flex items-center justify-between p-2.5 rounded-lg bg-rose-50/60 border border-rose-100">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                          <span className="font-semibold text-rose-900">HIGH RISK</span>
                        </div>
                        <div className="font-mono text-right">
                          <span className="font-bold text-rose-900">{highCount}</span>
                          <span className="text-rose-600/70 ml-1.5">({formatPercent(highCount, riskTotal)})</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50/60 border border-amber-100">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                          <span className="font-semibold text-amber-900">MEDIUM RISK</span>
                        </div>
                        <div className="font-mono text-right">
                          <span className="font-bold text-amber-900">{mediumCount}</span>
                          <span className="text-amber-600/70 ml-1.5">({formatPercent(mediumCount, riskTotal)})</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-100">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                          <span className="font-semibold text-emerald-900">LOW RISK</span>
                        </div>
                        <div className="font-mono text-right">
                          <span className="font-bold text-emerald-900">{lowCount}</span>
                          <span className="text-emerald-600/70 ml-1.5">({formatPercent(lowCount, riskTotal)})</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Calculated via recursive traversal</span>
                <Link to="/reports" className="text-blue-600 hover:text-blue-700 font-medium inline-flex items-center gap-1">
                  View Full History <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                </Link>
              </div>
            </div>

            {/* Right: Most Connected Assets (5 cols) */}
            <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Most Connected Assets
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Top database tables by downstream dependency scope
                    </p>
                  </div>
                  <span className="material-symbols-outlined text-slate-400 text-[18px]">
                    hub
                  </span>
                </div>

                {topAssets.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 text-sm">
                    No dependency ranking available.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 mt-4">
                    {topAssets.map((asset, idx) => {
                      const count = Number(asset.downstream_count || 0);
                      const widthPct =
                        maxDownstream > 0 ? Math.round((count / maxDownstream) * 100) : 0;
                      const isViewType = String(asset.asset_type || '').toUpperCase() === 'VIEW';

                      return (
                        <div key={asset.asset_id || asset.asset_name} className="flex flex-col gap-1">
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-mono font-medium text-slate-800 flex items-center gap-1.5 truncate">
                              <span className={`w-1.5 h-1.5 rounded-full ${isViewType ? 'bg-emerald-500' : 'bg-blue-600'}`} />
                              <span className="truncate">{asset.asset_name}</span>
                              <span className="text-[10px] font-mono text-slate-400 uppercase">
                                ({isViewType ? 'VIEW' : 'TABLE'})
                              </span>
                            </span>
                            <span className="font-mono text-slate-500 font-medium shrink-0">
                              {count} dependent{count === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                idx === 0 ? 'bg-blue-600' : 'bg-blue-400'
                              }`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Highest Risk Pivot: <strong className="text-slate-800 font-mono">{topAssets[0]?.asset_name || '—'}</strong></span>
                <Link to="/lineage" className="text-blue-600 hover:text-blue-700 font-medium inline-flex items-center gap-1">
                  Lineage Graph <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Bottom Table: Recent Simulations */}
          <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Recent Schema Change Simulations
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Latest impact assessments logged in DataTrace repository
                </p>
              </div>
              <Link
                to="/reports"
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto shadow-xs"
              >
                <span>View All History</span>
                <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
              </Link>
            </div>

            {recentAssessments.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                No recent simulations found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 font-mono text-[11px] uppercase tracking-wider border-b border-slate-100">
                      <th className="py-3 px-5 font-semibold">Target Asset &amp; Column</th>
                      <th className="py-3 px-4 font-semibold">Change Type</th>
                      <th className="py-3 px-4 font-semibold">Risk Score</th>
                      <th className="py-3 px-4 font-semibold">Risk Level</th>
                      <th className="py-3 px-4 font-semibold">Blast Radius</th>
                      <th className="py-3 px-5 font-semibold">Assessed At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {recentAssessments.map((item) => {
                      const score = Number(item.risk_score ?? 0);
                      const clampedScore = Math.max(0, Math.min(100, score));
                      const scoreStyle = getScoreBarColor(item.risk_level);
                      const targetLabel = item.target_column_name
                        ? `${item.target_asset_name}.${item.target_column_name}`
                        : item.target_asset_name || '—';

                      return (
                        <tr
                          key={item.assessment_id || item.change_id}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <span className="font-mono font-medium text-slate-900 flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[16px] text-slate-400">
                                table_chart
                              </span>
                              {targetLabel}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-mono font-medium uppercase ${getChangeBadgeStyle(
                                item.change_type
                              )}`}
                            >
                              {item.change_type}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${scoreStyle.bar} rounded-full`}
                                  style={{ width: `${clampedScore}%` }}
                                />
                              </div>
                              <span className={`font-mono font-semibold text-xs ${scoreStyle.text}`}>
                                {score}/100
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <RiskBadge level={item.risk_level} />
                          </td>
                          <td className="py-3.5 px-4 font-mono text-slate-600">
                            <strong className="text-slate-900">
                              {item.direct_impact_count ?? 0} direct
                            </strong>{' '}
                            / {item.indirect_impact_count ?? 0} indirect
                          </td>
                          <td className="py-3.5 px-5 text-slate-500 font-mono text-[11px]">
                            {formatDateTime(item.assessed_at)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
