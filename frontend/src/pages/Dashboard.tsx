import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Columns3,
  Eye,
  FlaskConical,
  GitFork,
  Layers,
  RefreshCw,
  Table2,
} from 'lucide-react';
import ConnectionStatusCard from '../components/dashboard/ConnectionStatusCard';
import CriticalAssetsCard from '../components/dashboard/CriticalAssetsCard';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardSkeleton,
} from '../components/dashboard/DashboardStates';
import KpiCard from '../components/dashboard/KpiCard';
import QuickActionsCard from '../components/dashboard/QuickActionsCard';
import RecentRunsTable from '../components/dashboard/RecentRunsTable';
import RiskDistributionChart from '../components/dashboard/RiskDistributionChart';
import { useAnalysisHistory } from '../context/AnalysisHistoryContext';
import { useConnection } from '../context/ConnectionContext';
import {
  fetchDashboardOverview,
  type DashboardMockScenario,
  type DashboardSnapshot,
} from '../services/dashboardService';

const SCENARIO_OPTIONS: readonly {
  id: DashboardMockScenario;
  label: string;
}[] = [
  { id: 'default', label: 'Mock Data' },
  { id: 'empty', label: 'Empty' },
  { id: 'error', label: 'Error' },
];

/**
 * Enterprise analytics dashboard backed by the centralized mock service layer.
 */
export default function Dashboard() {
  const { connectionPhase, connectionStatus, config } = useConnection();
  const { reports, summaryCounts } = useAnalysisHistory();
  const [scenario, setScenario] = useState<DashboardMockScenario>('default');
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (targetScenario: DashboardMockScenario, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);

      try {
        const result = await fetchDashboardOverview(targetScenario, signal);
        setSnapshot(result);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unexpected error loading dashboard metrics.';
        setError(message);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDashboard(scenario, controller.signal);
    return () => controller.abort();
  }, [scenario, loadDashboard]);

  const handleRefresh = () => {
    void loadDashboard(scenario);
  };

  const handleRestoreDemo = () => {
    setScenario('default');
  };

  const isEmpty =
    snapshot !== null &&
    snapshot.dashboard.asset_stats.total_assets === 0 &&
    snapshot.dashboard.analysis_stats.total_runs === 0;

  const effectiveAnalysisStats =
    scenario === 'default'
      ? {
          total_runs: summaryCounts.total,
          risk_distribution: {
            LOW: summaryCounts.LOW,
            MEDIUM: summaryCounts.MEDIUM,
            HIGH: summaryCounts.HIGH,
          },
        }
      : snapshot?.dashboard.analysis_stats;

  const effectiveRecentRuns =
    scenario === 'default'
      ? reports.slice(0, 5)
      : (snapshot?.dashboard.recent_runs ?? []);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col gap-3.5 border-b border-border-default pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-ink">
            Schema Lineage &amp; Impact Overview
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Simulated PostgreSQL catalog metrics, dependency blast-radius
            rankings, and risk posture for{' '}
            <span className="font-mono font-medium text-ink">
              {config.schema}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Simulated dashboard state"
            className="inline-flex rounded-md border border-border-default bg-surface p-0.5"
          >
            {SCENARIO_OPTIONS.map((option) => {
              const active = scenario === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setScenario(option.id)}
                  aria-pressed={active}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-brand text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-border-default bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>

          <Link
            to="/simulator"
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>Simulate Change</span>
          </Link>
        </div>
      </div>

      {loading && <DashboardSkeleton />}

      {!loading && error && (
        <DashboardErrorState
          message={error}
          onRetry={handleRefresh}
          onRestoreDemo={handleRestoreDemo}
        />
      )}

      {!loading && !error && isEmpty && (
        <DashboardEmptyState onRestoreDemo={handleRestoreDemo} />
      )}

      {!loading && !error && snapshot && !isEmpty && (
        <>
          <section
            aria-label="Key performance indicators"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
          >
            <KpiCard
              label="Total Assets"
              value={snapshot.dashboard.asset_stats.total_assets}
              detail={`${snapshot.dashboard.asset_stats.tables} tables · ${snapshot.dashboard.asset_stats.views} views`}
              icon={Layers}
              accent="indigo"
            />
            <KpiCard
              label="Tables"
              value={snapshot.dashboard.asset_stats.tables}
              detail={`Base tables in ${config.schema}`}
              icon={Table2}
              accent="indigo"
            />
            <KpiCard
              label="Views"
              value={snapshot.dashboard.asset_stats.views}
              detail="Dependent reporting views"
              icon={Eye}
              accent="violet"
            />
            <KpiCard
              label="Columns"
              value={snapshot.dashboard.asset_stats.total_columns}
              detail="Cataloged attributes"
              icon={Columns3}
              accent="violet"
            />
            <KpiCard
              label="Dependencies"
              value={snapshot.dashboard.dependency_stats.total_dependencies}
              detail={`${snapshot.dashboard.dependency_stats.foreign_keys} FK · ${snapshot.dashboard.dependency_stats.view_dependencies} view`}
              icon={GitFork}
              accent="emerald"
            />
            <KpiCard
              label="Analysis Runs"
              value={effectiveAnalysisStats?.total_runs ?? 0}
              detail={`${effectiveAnalysisStats?.risk_distribution.HIGH ?? 0} high-risk runs`}
              icon={Activity}
              accent="indigo"
            />
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <RiskDistributionChart
              distribution={
                effectiveAnalysisStats?.risk_distribution ?? {
                  LOW: 0,
                  MEDIUM: 0,
                  HIGH: 0,
                }
              }
              totalRuns={effectiveAnalysisStats?.total_runs ?? 0}
            />
            <CriticalAssetsCard
              assets={snapshot.dashboard.top_critical_assets}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <QuickActionsCard />
            </div>
            <ConnectionStatusCard
              connection={connectionStatus}
              phase={connectionPhase}
              targetSchema={config.schema}
            />
          </div>

          <RecentRunsTable runs={effectiveRecentRuns} />
        </>
      )}
    </div>
  );
}
