import type { LucideIcon } from 'lucide-react';

export interface KpiCardProps {
  label: string;
  value: number;
  detail: string;
  icon: LucideIcon;
  accent?: 'indigo' | 'violet' | 'emerald';
}

const ACCENT_CLASSES: Record<
  NonNullable<KpiCardProps['accent']>,
  string
> = {
  indigo: 'border-brand-border bg-brand-soft text-brand',
  violet: 'border-border-default bg-surface-subtle text-ink',
  emerald: 'border-risk-low-border bg-risk-low-bg text-risk-low',
};

/**
 * Metric summary card for dashboard inventory and analysis totals.
 */
export default function KpiCard({
  label,
  value,
  detail,
  icon: Icon,
  accent = 'indigo',
}: KpiCardProps) {
  return (
    <article className="rounded-lg border border-border-default bg-surface p-4 shadow-xs transition-colors hover:border-brand-border">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-ink-muted uppercase">
            {label}
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {value.toLocaleString()}
          </p>
        </div>
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${ACCENT_CLASSES[accent]}`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2.5 text-xs text-ink-muted">{detail}</p>
    </article>
  );
}
