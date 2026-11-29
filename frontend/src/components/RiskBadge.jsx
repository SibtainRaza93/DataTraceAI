const RISK_STYLES = {
  CRITICAL: {
    container: 'bg-rose-50 text-rose-700 border border-rose-200',
    dot: 'bg-rose-500',
    label: 'CRITICAL',
  },
  HIGH: {
    container: 'bg-rose-50 text-rose-700 border border-rose-200',
    dot: 'bg-rose-500',
    label: 'HIGH',
  },
  MEDIUM: {
    container: 'bg-amber-50 text-amber-700 border border-amber-200',
    dot: 'bg-amber-500',
    label: 'MEDIUM',
  },
  LOW: {
    container: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    dot: 'bg-emerald-500',
    label: 'LOW',
  },
};

export default function RiskBadge({ level = 'LOW', className = '' }) {
  const normalized = String(level || 'LOW').toUpperCase();
  const style = RISK_STYLES[normalized] || RISK_STYLES.LOW;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-medium tracking-wide ${style.container} ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}
