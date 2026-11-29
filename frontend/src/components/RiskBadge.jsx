const RISK_STYLES = {
  HIGH: {
    container: 'bg-error-container text-on-error-container',
    dot: 'bg-error',
    label: 'HIGH',
  },
  MEDIUM: {
    container: 'bg-amber-100 text-amber-800',
    dot: 'bg-amber-500',
    label: 'MEDIUM',
  },
  LOW: {
    container: 'bg-emerald-50 text-emerald-700',
    dot: 'bg-emerald-500',
    label: 'LOW',
  },
};

export default function RiskBadge({ level = 'LOW', className = '' }) {
  const normalized = String(level || 'LOW').toUpperCase();
  const style = RISK_STYLES[normalized] || RISK_STYLES.LOW;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-space-xs py-0.5 rounded-full font-code-sm font-semibold uppercase ${style.container} ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}
