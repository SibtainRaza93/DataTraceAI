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
  if (level === 'HIGH') return { bar: 'bg-error', text: 'text-error' };
  if (level === 'MEDIUM') return { bar: 'bg-amber-500', text: 'text-amber-700' };
  return { bar: 'bg-secondary', text: 'text-secondary' };
}

function getChangeBadgeStyle(changeType) {
  if (changeType === 'DELETE_COLUMN') {
    return 'bg-error-container text-on-error-container';
  }
  return 'bg-surface-container-highest text-on-surface';
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-space-xl animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm h-40 flex flex-col justify-between"
          >
            <div className="flex justify-between">
              <div className="w-10 h-10 rounded-lg bg-surface-container" />
              <div className="w-20 h-5 rounded bg-surface-container" />
            </div>
            <div className="space-y-2">
              <div className="w-24 h-3 rounded bg-surface-container" />
              <div className="w-16 h-7 rounded bg-surface-container-high" />
              <div className="w-32 h-3 rounded bg-surface-container" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
        <div className="lg:col-span-7 bg-surface-container-lowest rounded-xl p-space-xl shadow-sm h-80" />
        <div className="lg:col-span-5 bg-surface-container-lowest rounded-xl p-space-xl shadow-sm h-80" />
      </div>

      <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm h-64" />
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
  const avgCols = totalAssets > 0 ? (totalColumns / totalAssets).toFixed(2) : '0.00';

  const totalDependencies = Number(depStats.total_dependencies || 0);
  const fkCount = Number(depStats.foreign_keys || 0);
  const viewRefCount = Number(depStats.view_references || 0);
  const manualDepsCount = Number(depStats.manual || 0);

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
    health?.databases?.target?.database || health?.database || 'target database';

  return (
    <div className="flex flex-col w-full">
      {/* Top Context Header & Action Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-space-lg mb-space-xl">
        <div className="flex flex-col min-w-0">
          <div className="flex flex-wrap items-center gap-space-sm mb-space-2xs">
            <span className="font-code-sm text-code-sm uppercase tracking-wider text-primary font-semibold">
              Postgres Intelligence Workspace
            </span>
          </div>
          <h1 className="font-headline-xl text-headline-xl text-on-surface tracking-tight">
            Database Intelligence Overview
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-3xl mt-space-2xs">
            Comprehensive view of database health, dependency coverage, and schema change risk analytics for{' '}
            <code className="font-code-md text-code-md px-space-xs py-0.5 rounded bg-surface-container text-primary font-semibold">
              {targetDbName}
            </code>
            .
          </p>
        </div>

        {/* Quick CTAs & Refresh */}
        <div className="flex flex-wrap items-center gap-space-sm shrink-0">
          <button
            type="button"
            onClick={() => fetchDashboard({ isRefresh: true })}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-surface-container-lowest text-on-surface shadow-sm hover:bg-surface-container transition-all font-label-md text-label-md disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[18px] text-tertiary ${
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
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-surface-container-lowest text-on-surface shadow-sm hover:bg-surface-container transition-all font-label-md text-label-md"
          >
            <span className="material-symbols-outlined text-[18px] text-tertiary">
              account_tree
            </span>
            <span>View Lineage</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/simulator')}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-primary text-on-primary shadow-sm hover:bg-primary-container transition-all font-label-md text-label-md font-semibold"
          >
            <span className="material-symbols-outlined text-[18px]">bolt</span>
            <span>New Simulation</span>
          </button>
        </div>
      </div>

      {/* Loading State */}
      {loading && <DashboardSkeleton />}

      {/* Error State */}
      {!loading && error && (
        <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm border border-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
          <div className="flex items-start gap-space-sm">
            <span className="material-symbols-outlined text-error text-[24px] mt-0.5">
              error
            </span>
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Unable to Load Dashboard Metrics
              </h2>
              <p className="font-body-md text-body-md text-on-surface-variant mt-space-2xs">
                {error}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchDashboard()}
            className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded bg-primary text-on-primary font-label-md text-label-md font-semibold hover:bg-primary-container transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Loaded Dashboard */}
      {!loading && !error && dashboard && (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md mb-space-xl">
            {/* KPI 1: Total Assets */}
            <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between relative overflow-hidden hover:shadow-md transition-shadow">
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-primary/5 rounded-full blur-2xl pointer-events-none" />
              <div className="flex items-start justify-between">
                <div className="w-10 h-10 rounded-lg bg-surface-container-low flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-[22px]">database</span>
                </div>
                <span className="inline-flex items-center gap-space-2xs px-space-xs py-space-2xs rounded bg-surface-container-high text-secondary font-code-sm text-code-sm font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                  Synced
                </span>
              </div>
              <div className="mt-space-md">
                <div className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-medium">
                  Total Assets
                </div>
                <div className="flex items-baseline gap-space-xs mt-space-2xs">
                  <span className="font-headline-xl text-headline-xl text-on-surface font-bold leading-none">
                    {totalAssets}
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    ({tablesCount} Tables, {viewsCount} Views)
                  </span>
                </div>
                <div className="font-body-sm text-body-sm text-on-surface-variant mt-space-2xs flex items-center gap-space-2xs">
                  <span className="material-symbols-outlined text-[14px] text-tertiary">
                    check_circle
                  </span>
                  <span>Active monitored database objects</span>
                </div>
              </div>
            </div>

            {/* KPI 2: Total Columns */}
            <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between relative overflow-hidden hover:shadow-md transition-shadow">
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-secondary/5 rounded-full blur-2xl pointer-events-none" />
              <div className="flex items-start justify-between">
                <div className="w-10 h-10 rounded-lg bg-surface-container-low flex items-center justify-center text-secondary">
                  <span className="material-symbols-outlined text-[22px]">view_column</span>
                </div>
                <span className="inline-flex items-center px-space-xs py-space-2xs rounded bg-secondary-fixed/30 text-on-secondary-fixed-variant font-code-sm text-code-sm font-semibold">
                  Cataloged
                </span>
              </div>
              <div className="mt-space-md">
                <div className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-medium">
                  Total Columns
                </div>
                <div className="flex items-baseline gap-space-xs mt-space-2xs">
                  <span className="font-headline-xl text-headline-xl text-on-surface font-bold leading-none">
                    {totalColumns}
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    across catalog
                  </span>
                </div>
                <div className="font-body-sm text-body-sm text-on-surface-variant mt-space-2xs flex items-center gap-space-2xs">
                  <span className="material-symbols-outlined text-[14px] text-tertiary">
                    calculate
                  </span>
                  <span>Avg {avgCols} cols/asset</span>
                </div>
              </div>
            </div>

            {/* KPI 3: Total Dependencies */}
            <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between relative overflow-hidden hover:shadow-md transition-shadow">
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-tertiary-fixed/40 rounded-full blur-2xl pointer-events-none" />
              <div className="flex items-start justify-between">
                <div className="w-10 h-10 rounded-lg bg-surface-container-low flex items-center justify-center text-tertiary">
                  <span className="material-symbols-outlined text-[22px]">share</span>
                </div>
                <span className="inline-flex items-center px-space-xs py-space-2xs rounded bg-tertiary-fixed text-on-tertiary-fixed font-code-sm text-code-sm font-semibold">
                  {manualDepsCount} manual
                </span>
              </div>
              <div className="mt-space-md">
                <div className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-medium">
                  Total Dependencies
                </div>
                <div className="flex items-baseline gap-space-xs mt-space-2xs">
                  <span className="font-headline-xl text-headline-xl text-on-surface font-bold leading-none">
                    {totalDependencies}
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    ({fkCount} FK, {viewRefCount} View)
                  </span>
                </div>
                <div className="font-body-sm text-body-sm text-on-surface-variant mt-space-2xs flex items-center gap-space-2xs">
                  <span className="material-symbols-outlined text-[14px] text-tertiary">
                    route
                  </span>
                  <span>Directed lineage edges</span>
                </div>
              </div>
            </div>

            {/* KPI 4: Total Simulations */}
            <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between relative overflow-hidden hover:shadow-md transition-shadow">
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-error/5 rounded-full blur-2xl pointer-events-none" />
              <div className="flex items-start justify-between">
                <div className="w-10 h-10 rounded-lg bg-error-container/40 flex items-center justify-center text-error">
                  <span className="material-symbols-outlined text-[22px]">science</span>
                </div>
                <span className="inline-flex items-center px-space-xs py-space-2xs rounded bg-error-container text-on-error-container font-code-sm text-code-sm font-semibold">
                  {highCount} High Risk
                </span>
              </div>
              <div className="mt-space-md">
                <div className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-medium">
                  Total Simulations
                </div>
                <div className="flex items-baseline gap-space-xs mt-space-2xs">
                  <span className="font-headline-xl text-headline-xl text-on-surface font-bold leading-none">
                    {totalSimulations}
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    risk evaluations
                  </span>
                </div>
                <div className="font-body-sm text-body-sm text-on-surface-variant mt-space-2xs flex items-center gap-space-2xs">
                  <span className="material-symbols-outlined text-[14px] text-tertiary">
                    assessment
                  </span>
                  <span>{lowCount} Low, {mediumCount} Medium</span>
                </div>
              </div>
            </div>
          </div>

          {/* Main Analysis Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg mb-space-xl">
            {/* Left Column (7 cols) */}
            <div className="lg:col-span-7 flex flex-col gap-space-lg">
              {/* Card 1: Risk Distribution Donut */}
              <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm">
                <div className="flex items-center justify-between pb-space-md">
                  <div className="flex flex-col">
                    <span className="font-headline-sm text-headline-sm text-on-surface">
                      Risk Distribution by Historical Simulations
                    </span>
                    <span className="font-body-sm text-body-sm text-on-surface-variant">
                      Calculated blast-radius severity across simulated schema changes
                    </span>
                  </div>
                  <span className="material-symbols-outlined text-outline-variant text-[20px]">
                    donut_small
                  </span>
                </div>

                {riskTotal === 0 ? (
                  <div className="py-space-xl text-center text-on-surface-variant font-body-md text-body-md bg-surface-container-low/50 rounded-lg">
                    No simulations recorded yet. Run your first impact simulation to view risk distribution.
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center gap-space-xl pt-space-sm">
                    {/* SVG Donut Chart */}
                    <div className="relative w-48 h-48 shrink-0 flex items-center justify-center">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 120 120">
                        <circle
                          className="text-surface-container-low"
                          cx="60"
                          cy="60"
                          fill="none"
                          r={DONUT_RADIUS}
                          stroke="currentColor"
                          strokeWidth="12"
                        />
                        {highLen > 0 && (
                          <circle
                            className="text-error"
                            cx="60"
                            cy="60"
                            fill="none"
                            r={DONUT_RADIUS}
                            stroke="currentColor"
                            strokeDasharray={`${highLen} ${DONUT_CIRCUMFERENCE}`}
                            strokeDashoffset={0}
                            strokeWidth="12"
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
                            strokeWidth="12"
                          />
                        )}
                        {lowLen > 0 && (
                          <circle
                            className="text-secondary"
                            cx="60"
                            cy="60"
                            fill="none"
                            r={DONUT_RADIUS}
                            stroke="currentColor"
                            strokeDasharray={`${lowLen} ${DONUT_CIRCUMFERENCE}`}
                            strokeDashoffset={-(highLen + mediumLen)}
                            strokeWidth="12"
                          />
                        )}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="font-headline-lg text-headline-lg text-on-surface font-bold leading-none">
                          {riskTotal}
                        </span>
                        <span className="font-code-sm text-code-sm text-on-surface-variant uppercase mt-1">
                          Total Audits
                        </span>
                      </div>
                    </div>

                    {/* Legend */}
                    <div className="flex flex-col gap-space-sm w-full">
                      <div className="flex items-center justify-between p-space-sm rounded-lg bg-surface-container-low">
                        <div className="flex items-center gap-space-sm">
                          <span className="w-3 h-3 rounded-full bg-error shrink-0" />
                          <div className="flex flex-col">
                            <span className="font-label-md text-label-md font-semibold text-on-surface">
                              HIGH SEVERITY
                            </span>
                            <span className="font-body-sm text-body-sm text-on-surface-variant">
                              Breaking views, FK violations, high blast radius
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-code-md text-code-md font-bold text-on-surface">
                            {highCount}
                          </span>
                          <span className="font-code-sm text-code-sm text-on-surface-variant block">
                            {formatPercent(highCount, riskTotal)}
                          </span>
                        </div>
                      </div>

                      <div
                        className={`flex items-center justify-between p-space-sm rounded-lg bg-surface-container-low ${
                          mediumCount === 0 ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-center gap-space-sm">
                          <span className="w-3 h-3 rounded-full bg-amber-500 shrink-0" />
                          <div className="flex flex-col">
                            <span className="font-label-md text-label-md font-semibold text-on-surface">
                              MEDIUM SEVERITY
                            </span>
                            <span className="font-body-sm text-body-sm text-on-surface-variant">
                              Moderate downstream dependency impact
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-code-md text-code-md font-bold text-on-surface">
                            {mediumCount}
                          </span>
                          <span className="font-code-sm text-code-sm text-on-surface-variant block">
                            {formatPercent(mediumCount, riskTotal)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-space-sm rounded-lg bg-surface-container-low">
                        <div className="flex items-center gap-space-sm">
                          <span className="w-3 h-3 rounded-full bg-secondary shrink-0" />
                          <div className="flex flex-col">
                            <span className="font-label-md text-label-md font-semibold text-on-surface">
                              LOW SEVERITY
                            </span>
                            <span className="font-body-sm text-body-sm text-on-surface-variant">
                              Safe additions or minimal downstream impact
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-code-md text-code-md font-bold text-on-surface">
                            {lowCount}
                          </span>
                          <span className="font-code-sm text-code-sm text-on-surface-variant block">
                            {formatPercent(lowCount, riskTotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Card 2: Table vs View Distribution */}
              <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm">
                <div className="flex items-center justify-between mb-space-md">
                  <div className="flex flex-col">
                    <span className="font-headline-sm text-headline-sm text-on-surface">
                      Table vs View Distribution
                    </span>
                    <span className="font-body-sm text-body-sm text-on-surface-variant">
                      Active cataloged objects grouped by PostgreSQL asset type
                    </span>
                  </div>
                  <span className="px-space-xs py-space-2xs rounded bg-surface-container-high text-on-surface-variant font-code-sm text-code-sm font-medium">
                    {totalAssets} total
                  </span>
                </div>

                {totalAssets === 0 ? (
                  <div className="py-space-lg text-center text-on-surface-variant font-body-sm text-body-sm bg-surface-container-low/50 rounded-lg">
                    No assets synchronized yet. Visit Connection to sync metadata.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                    <div className="p-space-md rounded-lg bg-primary-fixed/20 flex flex-col gap-space-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-code-sm text-code-sm text-primary font-semibold uppercase flex items-center gap-1">
                          <span className="material-symbols-outlined text-[16px]">table_chart</span>
                          Tables
                        </span>
                        <span className="font-code-sm text-code-sm text-on-surface-variant">
                          {formatPercent(tablesCount, totalAssets)}
                        </span>
                      </div>
                      <div className="font-headline-lg text-headline-lg text-on-surface font-bold">
                        {tablesCount}
                      </div>
                      <div className="w-full h-2 bg-surface-container-low rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full transition-all duration-500"
                          style={{ width: formatPercent(tablesCount, totalAssets) }}
                        />
                      </div>
                    </div>

                    <div className="p-space-md rounded-lg bg-secondary-fixed/20 flex flex-col gap-space-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-code-sm text-code-sm text-secondary font-semibold uppercase flex items-center gap-1">
                          <span className="material-symbols-outlined text-[16px]">visibility</span>
                          Views
                        </span>
                        <span className="font-code-sm text-code-sm text-on-surface-variant">
                          {formatPercent(viewsCount, totalAssets)}
                        </span>
                      </div>
                      <div className="font-headline-lg text-headline-lg text-on-surface font-bold">
                        {viewsCount}
                      </div>
                      <div className="w-full h-2 bg-surface-container-low rounded-full overflow-hidden">
                        <div
                          className="h-full bg-secondary rounded-full transition-all duration-500"
                          style={{ width: formatPercent(viewsCount, totalAssets) }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column (5 cols): Most Connected Assets */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm h-full flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-space-md">
                    <div className="flex flex-col">
                      <span className="font-headline-sm text-headline-sm text-on-surface">
                        Most Connected Assets
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface-variant">
                        Top assets ranked by downstream dependency count
                      </span>
                    </div>
                    <span className="material-symbols-outlined text-outline-variant text-[20px]">
                      hub
                    </span>
                  </div>

                  {topAssets.length === 0 ? (
                    <div className="py-space-xl text-center text-on-surface-variant font-body-sm text-body-sm bg-surface-container-low/50 rounded-lg">
                      No connected assets available yet.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-space-md mt-space-sm">
                      {topAssets.map((asset, idx) => {
                        const count = Number(asset.downstream_count || 0);
                        const widthPct =
                          maxDownstream > 0 ? Math.round((count / maxDownstream) * 100) : 0;
                        const isView = String(asset.asset_type || '').toUpperCase() === 'VIEW';
                        const barColor =
                          idx === 0
                            ? 'bg-primary'
                            : idx === 1
                              ? 'bg-primary-container'
                              : isView
                                ? 'bg-secondary'
                                : 'bg-tertiary';

                        return (
                          <div key={asset.asset_id || asset.asset_name} className="flex flex-col gap-1">
                            <div className="flex justify-between items-center font-code-sm text-code-sm gap-space-sm">
                              <span className="font-semibold text-on-surface flex items-center gap-space-2xs truncate">
                                <span
                                  className={`material-symbols-outlined text-[14px] ${
                                    isView ? 'text-secondary' : 'text-primary'
                                  }`}
                                >
                                  {isView ? 'visibility' : 'table_chart'}
                                </span>
                                <span className="truncate">{asset.asset_name}</span>
                              </span>
                              <span className="text-on-surface-variant font-medium shrink-0">
                                {count} downstream
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-surface-container-low rounded-full overflow-hidden">
                              <div
                                className={`h-full ${barColor} rounded-full transition-all duration-500`}
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="mt-space-lg pt-space-sm flex items-center justify-between text-on-surface-variant font-body-sm text-body-sm">
                  <span>
                    Top Asset:{' '}
                    <strong className="text-on-surface font-semibold font-code-sm">
                      {topAssets[0]?.asset_name || '—'}
                    </strong>
                  </span>
                  <Link
                    to="/lineage"
                    className="text-primary hover:underline font-label-md text-label-md flex items-center gap-space-2xs"
                  >
                    Open Topology Graph
                    <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Full-Width Section: Recent Schema Change Simulations */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
            <div className="p-space-xl flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm bg-surface-container-lowest">
              <div>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Recent Schema Change Simulations
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Latest impact assessments evaluated through the DataTrace engine
                </p>
              </div>
              <Link
                to="/reports"
                className="px-space-sm py-space-xs rounded bg-surface-container-low text-primary font-label-md text-label-md hover:bg-surface-container transition-colors inline-flex items-center gap-space-2xs self-start sm:self-auto"
              >
                <span>View All Reports</span>
                <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </Link>
            </div>

            {recentAssessments.length === 0 ? (
              <div className="px-space-xl pb-space-xl">
                <div className="py-space-xl text-center text-on-surface-variant font-body-md text-body-md bg-surface-container-low/50 rounded-lg">
                  No recent simulations found. Start a new simulation to see results here.
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                      <th className="py-space-sm px-space-lg font-medium">Target Asset</th>
                      <th className="py-space-sm px-space-md font-medium">Change Type</th>
                      <th className="py-space-sm px-space-md font-medium">Risk Score</th>
                      <th className="py-space-sm px-space-md font-medium">Risk Level</th>
                      <th className="py-space-sm px-space-md font-medium">Blast Radius</th>
                      <th className="py-space-sm px-space-lg font-medium">Assessment Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container font-body-md text-body-md text-on-surface">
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
                          className="hover:bg-surface-container-low/60 transition-colors"
                        >
                          <td className="py-space-md px-space-lg">
                            <div className="flex items-center gap-space-xs font-code-md text-code-md">
                              <span className="material-symbols-outlined text-[16px] text-outline">
                                table_chart
                              </span>
                              <span className="font-semibold text-on-surface">{targetLabel}</span>
                            </div>
                          </td>
                          <td className="py-space-md px-space-md">
                            <span
                              className={`px-space-xs py-space-2xs rounded font-code-sm text-code-sm font-semibold uppercase ${getChangeBadgeStyle(
                                item.change_type
                              )}`}
                            >
                              {item.change_type}
                            </span>
                          </td>
                          <td className="py-space-md px-space-md">
                            <div className="flex items-center gap-space-xs">
                              <div className="w-16 h-2 bg-surface-container-high rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${scoreStyle.bar} rounded-full`}
                                  style={{ width: `${clampedScore}%` }}
                                />
                              </div>
                              <span className={`font-code-md text-code-md font-bold ${scoreStyle.text}`}>
                                {score}/100
                              </span>
                            </div>
                          </td>
                          <td className="py-space-md px-space-md">
                            <RiskBadge level={item.risk_level} />
                          </td>
                          <td className="py-space-md px-space-md font-code-sm text-code-sm text-on-surface-variant">
                            <strong className="text-on-surface">
                              {item.direct_impact_count ?? 0} direct
                            </strong>{' '}
                            / {item.indirect_impact_count ?? 0} indirect
                          </td>
                          <td className="py-space-md px-space-lg font-body-sm text-body-sm text-on-surface-variant">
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
