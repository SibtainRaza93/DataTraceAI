import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { PieChart as PieChartIcon } from 'lucide-react';
import type { RiskDistribution, RiskLevel } from '../../types/api';

export interface RiskDistributionChartProps {
  distribution: RiskDistribution;
  totalRuns: number;
}

interface ChartDatum {
  name: string;
  tier: RiskLevel;
  value: number;
  color: string;
}

const RISK_COLORS: Record<RiskLevel, string> = {
  LOW: 'var(--color-risk-low)',
  MEDIUM: 'var(--color-risk-medium)',
  HIGH: 'var(--color-risk-high)',
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    payload?: ChartDatum;
  }>;
  totalRuns: number;
}

function CustomTooltip({ active, payload, totalRuns }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const item = payload[0];
  const value = item?.value ?? 0;
  const pct = totalRuns > 0 ? Math.round((value / totalRuns) * 100) : 0;

  return (
    <div className="rounded-md border border-border-default bg-surface px-3 py-2 text-xs shadow-sm">
      <p className="font-semibold text-ink">{item?.name}</p>
      <p className="mt-0.5 text-ink-muted tabular-nums">
        {value} {value === 1 ? 'run' : 'runs'} ({pct}%)
      </p>
    </div>
  );
}

/**
 * Recharts donut chart summarizing historical analysis runs by risk tier.
 */
export default function RiskDistributionChart({
  distribution,
  totalRuns,
}: RiskDistributionChartProps) {
  const data: ChartDatum[] = [
    {
      name: 'Low Risk',
      tier: 'LOW',
      value: distribution.LOW,
      color: RISK_COLORS.LOW,
    },
    {
      name: 'Medium Risk',
      tier: 'MEDIUM',
      value: distribution.MEDIUM,
      color: RISK_COLORS.MEDIUM,
    },
    {
      name: 'High Risk',
      tier: 'HIGH',
      value: distribution.HIGH,
      color: RISK_COLORS.HIGH,
    },
  ];

  const hasData = totalRuns > 0;

  return (
    <section
      aria-labelledby="risk-distribution-heading"
      className="flex flex-col rounded-lg border border-border-default bg-surface p-5 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3
            id="risk-distribution-heading"
            className="text-sm font-semibold text-ink"
          >
            Risk Distribution
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            Breakdown of {totalRuns} simulated schema change runs
          </p>
        </div>
        <div className="flex h-8 w-8 items-center justify-center rounded-md border border-border-default bg-canvas text-brand">
          <PieChartIcon className="h-4 w-4" />
        </div>
      </div>

      {!hasData ? (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <p className="text-sm font-medium text-ink">
            No risk runs recorded
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Run a schema change simulation to populate risk distribution.
          </p>
        </div>
      ) : (
        <div className="relative mt-3 h-64 w-full">
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
            <span className="text-2xl font-semibold text-ink tabular-nums">
              {totalRuns}
            </span>
            <span className="text-[11px] font-medium text-ink-muted">
              Total Runs
            </span>
          </div>

          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="45%"
                innerRadius={56}
                outerRadius={82}
                paddingAngle={2}
                stroke="var(--color-surface)"
                strokeWidth={2}
              >
                {data.map((entry) => (
                  <Cell key={entry.tier} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip totalRuns={totalRuns} />} />
              <Legend
                verticalAlign="bottom"
                height={36}
                formatter={(value: string) => (
                  <span className="text-xs font-medium text-ink">{value}</span>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
