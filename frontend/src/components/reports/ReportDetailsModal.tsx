import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Layers,
  ShieldAlert,
  X,
} from 'lucide-react';
import RiskBadge from '../RiskBadge';
import type { StoredAnalysisReport } from '../../types/reports';
import {
  downloadReportAsPdf,
  formatReportSummaryText,
} from '../../utils/reportExport';

interface ReportDetailsModalProps {
  report: StoredAnalysisReport | null;
  onClose: () => void;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function ReportDetailsModal({
  report,
  onClose,
}: ReportDetailsModalProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    setCopiedSummary(false);
  }, [report?.run_id]);

  useEffect(() => {
    if (!report) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [report, onClose]);

  if (!report) return null;

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(formatReportSummaryText(report));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard fallback
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-800">
                Run #{report.run_id}
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {formatDateTime(report.created_at)}
              </span>
            </div>
            <h2
              id="report-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              {report.target_asset_name}
              {report.target_column_name ? `.${report.target_column_name}` : ''}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-right">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Score
              </span>
              <span className="font-mono text-base font-bold text-slate-900">
                {report.risk_score}/100
              </span>
            </div>
            <RiskBadge
              level={report.risk_level}
              label={`${report.risk_level} Risk`}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report details"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Operation & Summary */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-blue-700">
                {report.change_type}
              </span>
              <span className="text-xs text-slate-600">
                {report.total_impact_count} total impacted (
                {report.direct_impact_count} direct,{' '}
                {report.indirect_impact_count} indirect)
              </span>
            </div>
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-800">
              {report.summary}
            </p>
          </div>

          {/* Score Breakdown */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              Deterministic Score Breakdown
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="text-[11px] text-slate-500">Base Score</span>
                <p className="mt-0.5 font-mono text-base font-bold text-slate-900">
                  +{report.score_breakdown.base_score}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="text-[11px] text-slate-500">PK Penalty</span>
                <p className="mt-0.5 font-mono text-base font-bold text-amber-600">
                  {report.score_breakdown.primary_key_penalty > 0
                    ? `+${report.score_breakdown.primary_key_penalty}`
                    : '0'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="text-[11px] text-slate-500">Direct Weight</span>
                <p className="mt-0.5 font-mono text-base font-bold text-blue-600">
                  +{report.score_breakdown.direct_impact_score}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="text-[11px] text-slate-500">Indirect Weight</span>
                <p className="mt-0.5 font-mono text-base font-bold text-purple-600">
                  +{report.score_breakdown.indirect_impact_score}
                </p>
              </div>
            </div>
          </div>

          {/* Simulated DDL Preview */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              Simulated DDL (Not Executed)
            </h3>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900 p-3.5 font-mono text-xs text-slate-100">
              {report.generated_sql}
            </pre>
          </div>

          {/* Impacted Assets */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              Impacted Assets ({report.impacts.length})
            </h3>
            {report.impacts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                No downstream assets were impacted by this change.
              </div>
            ) : (
              <div className="space-y-2.5">
                {report.impacts.map((imp) => {
                  const isConfirmed = imp.impact_status === 'CONFIRMED_FAILURE';
                  return (
                    <div
                      key={`${imp.impacted_asset_name}-${imp.hop_depth}`}
                      className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900">
                            {imp.impacted_asset_name}
                          </span>
                          <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            {imp.impacted_asset_type}
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <Layers className="h-3 w-3" />
                            {imp.impact_scope} (Hop {imp.hop_depth})
                          </span>
                        </div>
                        {isConfirmed ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                            <AlertCircle className="h-3 w-3" />
                            CONFIRMED FAILURE
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                            <AlertTriangle className="h-3 w-3" />
                            POTENTIAL IMPACT
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-slate-700">{imp.reason}</p>
                      <p className="mt-1.5 rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-500">
                        Path: {imp.dependency_path}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Precautions */}
          {report.precautions.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <ShieldAlert className="h-4 w-4 text-blue-600" />
                Recommended Precautions
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {report.precautions.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              {copiedSummary ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Summary Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Summary</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => downloadReportAsPdf(report)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
