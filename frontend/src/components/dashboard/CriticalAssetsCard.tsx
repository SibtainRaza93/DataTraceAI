import { Link } from 'react-router-dom';
import { ArrowUpRight, Eye, GitBranch, Table2 } from 'lucide-react';
import type { CriticalAssetSummary } from '../../types/api';

export interface CriticalAssetsCardProps {
  assets: CriticalAssetSummary[];
}

/**
 * Displays top database assets ranked by downstream dependency fan-out.
 */
export default function CriticalAssetsCard({
  assets,
}: CriticalAssetsCardProps) {
  const maxDownstream = assets.reduce(
    (max, asset) => Math.max(max, asset.downstream_count),
    1,
  );

  return (
    <section
      aria-labelledby="critical-assets-heading"
      className="flex flex-col rounded-lg border border-border-default bg-surface p-5 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3
            id="critical-assets-heading"
            className="text-sm font-semibold text-ink"
          >
            Most Critical Assets
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            Ranked by downstream dependency count
          </p>
        </div>

        <Link
          to="/lineage"
          className="inline-flex items-center gap-1 rounded-md border border-border-default bg-surface px-2.5 py-1 text-xs font-medium text-brand transition-colors hover:bg-surface-subtle hover:text-brand-hover"
        >
          <span>Lineage</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {assets.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <GitBranch className="h-7 w-7 text-ink-muted" />
          <p className="mt-2 text-sm font-medium text-ink">
            No dependency data available
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Synchronize schema metadata to rank high-impact tables and views.
          </p>
        </div>
      ) : (
        <ul className="mt-3.5 space-y-2.5">
          {assets.map((asset, index) => {
            const widthPct = Math.max(
              12,
              Math.round((asset.downstream_count / maxDownstream) * 100),
            );
            const isTable = asset.asset_type === 'TABLE';

            return (
              <li key={asset.asset_id}>
                <Link
                  to="/assets"
                  className="block rounded-md border border-border-default bg-canvas p-2.5 transition-colors hover:border-brand-border hover:bg-brand-soft/40"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border-default bg-surface text-xs font-semibold text-ink-muted tabular-nums">
                        {index + 1}
                      </span>
                      <span className="truncate font-mono text-xs font-medium text-ink sm:text-sm">
                        demo_company.{asset.asset_name}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          isTable
                            ? 'border-brand-border bg-brand-soft text-brand'
                            : 'border-border-default bg-surface text-ink-muted'
                        }`}
                      >
                        {isTable ? (
                          <Table2 className="h-3 w-3" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                        {asset.asset_type}
                      </span>

                      <span className="min-w-[4.5rem] text-right text-xs font-semibold text-ink tabular-nums">
                        {asset.downstream_count}{' '}
                        {asset.downstream_count === 1 ? 'dep' : 'deps'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
