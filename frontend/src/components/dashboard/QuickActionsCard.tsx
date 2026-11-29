import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Database,
  FlaskConical,
  GitBranch,
  Layers,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface QuickActionItem {
  to: string;
  title: string;
  description: string;
  icon: LucideIcon;
  badgeClass: string;
}

const QUICK_ACTIONS: readonly QuickActionItem[] = [
  {
    to: '/connection',
    title: 'Connection',
    description: 'Inspect database status and schema discovery settings.',
    icon: Database,
    badgeClass: 'border-risk-low-border bg-risk-low-bg text-risk-low',
  },
  {
    to: '/assets',
    title: 'Assets',
    description: 'Browse cataloged tables, views, and column metadata.',
    icon: Layers,
    badgeClass: 'border-brand-border bg-brand-soft text-brand',
  },
  {
    to: '/lineage',
    title: 'Lineage',
    description: 'Explore upstream and downstream dependency graphs.',
    icon: GitBranch,
    badgeClass: 'border-border-default bg-surface-subtle text-ink',
  },
  {
    to: '/simulator',
    title: 'Simulator',
    description: 'Preview blast radius before applying schema changes.',
    icon: FlaskConical,
    badgeClass: 'border-risk-medium-border bg-risk-medium-bg text-risk-medium',
  },
];

/**
 * Quick action navigation panel linking directly to core workflow modules.
 */
export default function QuickActionsCard() {
  return (
    <section
      aria-labelledby="quick-actions-heading"
      className="rounded-lg border border-border-default bg-surface p-5 shadow-xs"
    >
      <div>
        <h3
          id="quick-actions-heading"
          className="text-sm font-semibold text-ink"
        >
          Quick Actions
        </h3>
        <p className="mt-0.5 text-xs text-ink-muted">
          Jump to schema inspection, lineage visualization, or impact simulation
        </p>
      </div>

      <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.to}
              to={action.to}
              className="group flex items-start justify-between gap-3 rounded-md border border-border-default bg-canvas p-3 transition-colors hover:border-brand-border hover:bg-brand-soft/40"
            >
              <div className="flex items-start gap-2.5">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${action.badgeClass}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium text-ink">
                    {action.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                    {action.description}
                  </p>
                </div>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-ink-muted transition-colors group-hover:text-brand" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
