import type { RiskLevel } from '../types/api';

export interface RiskBadgeProps {
  level?: RiskLevel;
  label?: string;
}

const RISK_CONFIG: Record<
  RiskLevel,
  { badgeClass: string; dotClass: string; defaultLabel: string }
> = {
  LOW: {
    badgeClass:
      'border-risk-low-border bg-risk-low-bg text-risk-low',
    dotClass: 'bg-risk-low',
    defaultLabel: 'Low',
  },
  MEDIUM: {
    badgeClass:
      'border-risk-medium-border bg-risk-medium-bg text-risk-medium',
    dotClass: 'bg-risk-medium',
    defaultLabel: 'Medium',
  },
  HIGH: {
    badgeClass:
      'border-risk-high-border bg-risk-high-bg text-risk-high',
    dotClass: 'bg-risk-high',
    defaultLabel: 'High',
  },
};

/**
 * Reusable risk tier badge aligned with API_CONTRACT.md (LOW, MEDIUM, HIGH).
 */
export default function RiskBadge({
  level = 'LOW',
  label,
}: RiskBadgeProps) {
  const config = RISK_CONFIG[level];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${config.badgeClass}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${config.dotClass}`}
        aria-hidden="true"
      />
      <span>{label ?? config.defaultLabel}</span>
    </span>
  );
}
