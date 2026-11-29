import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock, History } from 'lucide-react';
import type { AnalysisRunSummary, ChangeType } from '../../types/api';
import RiskBadge from '../RiskBadge';

export interface RecentRunsTableProps {
  runs: AnalysisRunSummary[];
}

const CHANGE_TYPE_LABELS: Record<ChangeType, string> = {
  ADD_COLUMN: 'Add Column',
  DROP_COLUMN: 'Drop Column',
  RENAME_COLUMN: 'Rename Column',
  CHANGE_COLUMN_TYPE: 'Change Column Type',
  DROP_TABLE: 'Drop Table',
  RENAME_TABLE: 'Rename Table',
};

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Responsive recent schema change analysis table with mobile card layout.
 */
export default function RecentRunsTable({ runs }: RecentRunsTableProps) {
  return (
    <section
      aria-labelledby="recent-runs-heading"
      className="rounded-lg border border-border-default bg-surface p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3
            id="recent-runs-heading"
            className="text-sm font-semibold text-ink"
          >
            Recent Analysis Runs
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            Latest non-destructive schema impact simulations
          </p>
        </div>

        <Link
          to="/reports"
          className="inline-flex items-center gap-1 rounded-md border border-border-default bg-surface px-2.5 py-1.5 text-xs font-medium text-brand transition-colors hover:bg-surface-subtle hover:text-brand-hover"
        >
          <span>View All Reports</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {runs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <History className="h-7 w-7 text-ink-muted" />
          <p className="mt-2 text-sm font-medium text-ink">
            No analysis runs yet
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Launch the Simulator to evaluate a proposed DDL change.
          </p>
        </div>
      ) : (
        <>
          <ul className="mt-4 space-y-2.5 sm:hidden">
            {runs.map((run) => (
              <li
                key={run.run_id}
                className="rounded-md border border-border-default bg-canvas p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block rounded-md border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
                      {CHANGE_TYPE_LABELS[run.change_type]}
                    </span>
                    <p className="mt-2 font-mono text-xs font-medium text-ink">
                      {run.target_asset_name}
                      {run.target_column_name ? `.${run.target_column_name}` : ''}
                    </p>
                  </div>
                  <RiskBadge level={run.risk_level} />
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-border-default pt-2 text-xs text-ink-muted">
                  <span className="font-medium text-ink tabular-nums">
                    Score: {run.risk_score}/100
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-ink-muted" />
                    {formatTimestamp(run.created_at)}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-default bg-canvas text-xs font-semibold tracking-wider text-ink-muted uppercase">
                  <th className="px-3 py-2.5">Change Type</th>
                  <th className="px-3 py-2.5">Target Asset</th>
                  <th className="px-3 py-2.5">Risk Score</th>
                  <th className="px-3 py-2.5">Risk Level</th>
                  <th className="px-3 py-2.5 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {runs.map((run) => (
                  <tr
                    key={run.run_id}
                    className="transition-colors hover:bg-canvas"
                  >
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-md border border-brand-border bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">
                        {CHANGE_TYPE_LABELS[run.change_type]}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono text-xs font-medium text-ink">
                        {run.target_asset_name}
                      </div>
                      {run.target_column_name && (
                        <div className="mt-0.5 font-mono text-[11px] text-ink-muted">
                          column: {run.target_column_name}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-ink tabular-nums">
                          {run.risk_score}
                        </span>
                        <span className="text-xs text-ink-muted">/ 100</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <RiskBadge level={run.risk_level} />
                    </td>
                    <td className="px-3 py-3 text-right text-xs whitespace-nowrap text-ink-muted tabular-nums">
                      {formatTimestamp(run.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
