import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  ShieldAlert,
  Sliders,
  Table as TableIcon,
} from 'lucide-react';
import RiskBadge from '../RiskBadge';
import SimulatorImpactGraph from './SimulatorImpactGraph';
import type { SchemaInspectionData } from '../../types/api';
import type { ImpactAnalysisResult, ImpactedAssetDetail } from '../../types/simulator';

interface ImpactResultsPanelProps {
  result: ImpactAnalysisResult;
  schema: SchemaInspectionData;
  isSaved: boolean;
  savedRunId: number | null;
  onSaveReport: () => void;
}

type FilterTab = 'ALL' | 'CONFIRMED' | 'POTENTIAL';

export default function ImpactResultsPanel({
  result,
  schema,
  isSaved,
  savedRunId,
  onSaveReport,
}: ImpactResultsPanelProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [showFormulaDetails, setShowFormulaDetails] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  const {
    risk_score,
    risk_level,
    score_breakdown,
    counts,
    summary,
    all_impacts,
    precautions,
    created_at,
    change_type,
  } = result;

  // Filter impacts by tab and text search
  const filteredImpacts = all_impacts.filter((item) => {
    if (activeTab === 'CONFIRMED' && item.impact_status !== 'CONFIRMED_FAILURE') return false;
    if (activeTab === 'POTENTIAL' && item.impact_status !== 'POTENTIAL_IMPACT') return false;

    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase();
      return (
        item.impacted_asset_name.toLowerCase().includes(q) ||
        item.reason.toLowerCase().includes(q) ||
        item.dependency_type.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const getScoreColor = (score: number) => {
    if (score >= 60) return 'text-red-600 bg-red-50 border-red-200';
    if (score >= 30) return 'text-amber-600 bg-amber-50 border-amber-200';
    return 'text-emerald-600 bg-emerald-50 border-emerald-200';
  };

  const getProgressBarColor = (score: number) => {
    if (score >= 60) return 'bg-red-500';
    if (score >= 30) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
      {/* Header with Risk summary & timestamp */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Simulation Result
            </span>
            <span className="text-slate-300">•</span>
            <span className="text-xs font-mono text-slate-500">Run #{result.run_id}</span>
            <span className="text-slate-300">•</span>
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Clock className="w-3.5 h-3.5" />
              {new Date(created_at).toLocaleTimeString()}
            </span>
          </div>
          <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <span>Impact Analysis:</span>
            <span className="font-mono text-blue-700 bg-blue-50 px-2 py-0.5 rounded text-base border border-blue-200">
              {change_type}
            </span>
          </h3>
        </div>

        {/* Save Report Action & Risk Score Pill */}
        <div className="flex flex-wrap items-center gap-3">
          {isSaved ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                <BookmarkCheck className="h-4 w-4 text-emerald-600" />
                Saved (Run #{savedRunId})
              </span>
              <Link
                to="/reports"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-blue-600 hover:bg-slate-50 transition-colors"
              >
                <span>View in Reports</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSaveReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
            >
              <BookmarkPlus className="h-4 w-4" />
              <span>Save Analysis Report</span>
            </button>
          )}

          <div className={`flex flex-col items-end px-3.5 py-1.5 rounded-xl border ${getScoreColor(risk_score)}`}>
            <span className="text-xs uppercase font-semibold tracking-wider opacity-75">Risk Score</span>
            <span className="text-2xl font-black leading-tight font-mono">{risk_score}<span className="text-sm font-normal text-slate-500">/100</span></span>
          </div>
          <RiskBadge level={risk_level} label={`${risk_level} Risk`} />
        </div>
      </div>

      {/* Visual Risk Gauge Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs font-semibold text-slate-600">
          <span>Low (0–29)</span>
          <span>Medium (30–59)</span>
          <span>High (60–100)</span>
        </div>
        <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden p-0.5 border border-slate-200">
          <div
            className={`h-full rounded-full transition-all duration-700 ease-out ${getProgressBarColor(risk_score)}`}
            style={{ width: `${Math.max(risk_score, 4)}%` }}
          />
        </div>
      </div>

      {/* Summary Narrative Box */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm leading-relaxed">
        <p className="font-medium">{summary}</p>
      </div>

      {/* Interactive Blast-Radius React Flow Graph */}
      <SimulatorImpactGraph schema={schema} result={result} />

      {/* Metrics Counter Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3 rounded-lg bg-white border border-slate-200 text-center shadow-xs">
          <span className="text-xs font-medium text-slate-500">Total Impacted</span>
          <p className="text-xl font-bold text-slate-900 mt-0.5 font-mono">{counts.total}</p>
        </div>
        <div className="p-3 rounded-lg bg-white border border-slate-200 text-center shadow-xs">
          <span className="text-xs font-medium text-slate-500">Direct (Hop 1)</span>
          <p className="text-xl font-bold text-blue-600 mt-0.5 font-mono">{counts.direct}</p>
        </div>
        <div className="p-3 rounded-lg bg-white border border-slate-200 text-center shadow-xs">
          <span className="text-xs font-medium text-slate-500">Indirect (Hop &gt;1)</span>
          <p className="text-xl font-bold text-purple-600 mt-0.5 font-mono">{counts.indirect}</p>
        </div>
        <div className="p-3 rounded-lg bg-white border border-red-200 bg-red-50/40 text-center shadow-xs">
          <span className="text-xs font-medium text-red-700">Confirmed Failures</span>
          <p className="text-xl font-bold text-red-600 mt-0.5 font-mono">{counts.confirmed_failures}</p>
        </div>
        <div className="p-3 rounded-lg bg-white border border-amber-200 bg-amber-50/40 text-center shadow-xs col-span-2 sm:col-span-1">
          <span className="text-xs font-medium text-amber-700">Potential Impacts</span>
          <p className="text-xl font-bold text-amber-600 mt-0.5 font-mono">{counts.potential_impacts}</p>
        </div>
      </div>

      {/* Deterministic Score Breakdown Accordion */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowFormulaDetails(!showFormulaDetails)}
          className="w-full flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 transition-colors text-left"
        >
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-600" />
            <span className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
              Deterministic Scoring Formula &amp; Breakdown
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600">
            <span>{showFormulaDetails ? 'Hide Details' : 'View Formula Breakdown'}</span>
            {showFormulaDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {showFormulaDetails && (
          <div className="p-4 border-t border-slate-200 space-y-4 text-xs text-slate-700 bg-white">
            <div className="p-3 bg-blue-50/60 rounded-lg border border-blue-100 font-mono text-[11px] text-blue-900 leading-relaxed">
              Formula: min(100, Base({score_breakdown.base_score}) + PK({score_breakdown.primary_key_penalty}) + 10 × N_direct({score_breakdown.direct_impact_score / 10}) + 5 × N_indirect({score_breakdown.indirect_impact_score / 5})) = {score_breakdown.capped_score}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                <span className="text-slate-500 font-medium">Base Operation Score</span>
                <p className="text-base font-bold text-slate-900 font-mono mt-1">+{score_breakdown.base_score}</p>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                <span className="text-slate-500 font-medium">Primary Key Penalty</span>
                <p className="text-base font-bold text-amber-600 font-mono mt-1">
                  {score_breakdown.primary_key_penalty > 0 ? `+${score_breakdown.primary_key_penalty}` : '0'}
                </p>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                <span className="text-slate-500 font-medium">Direct Impact Weight</span>
                <p className="text-base font-bold text-blue-600 font-mono mt-1">+{score_breakdown.direct_impact_score}</p>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                <span className="text-slate-500 font-medium">Indirect Impact Weight</span>
                <p className="text-base font-bold text-purple-600 font-mono mt-1">+{score_breakdown.indirect_impact_score}</p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 italic">
              * Risk scoring is evaluated deterministically using API_CONTRACT.md Section 9 rules without external model dependencies.
            </p>
          </div>
        )}
      </div>

      {/* Impacted Assets List & Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveTab('ALL')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeTab === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Impacts ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('CONFIRMED')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeTab === 'CONFIRMED'
                  ? 'bg-white text-red-700 shadow-xs'
                  : 'text-slate-600 hover:text-red-700'
              }`}
            >
              Confirmed Failures ({counts.confirmed_failures})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('POTENTIAL')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeTab === 'POTENTIAL'
                  ? 'bg-white text-amber-700 shadow-xs'
                  : 'text-slate-600 hover:text-amber-700'
              }`}
            >
              Potential Impacts ({counts.potential_impacts})
            </button>
          </div>

          <div className="w-full sm:w-64">
            <input
              type="text"
              placeholder="Search impacted assets..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Assets Table */}
        {filteredImpacts.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-500 text-xs">
            No impacted assets found matching the selected criteria.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider">
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Impacted Asset</th>
                  <th className="px-4 py-3">Scope / Depth</th>
                  <th className="px-4 py-3">Dependency Type</th>
                  <th className="px-4 py-3">Failure Reason &amp; Lineage Path</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredImpacts.map((item: ImpactedAssetDetail) => {
                  const isConfirmed = item.impact_status === 'CONFIRMED_FAILURE';
                  return (
                    <tr key={item.impacted_asset_name} className="hover:bg-slate-50/80 transition-colors">
                      {/* Status */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {isConfirmed ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                            <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                            CONFIRMED FAILURE
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            POTENTIAL IMPACT
                          </span>
                        )}
                      </td>

                      {/* Asset Name & Type */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <TableIcon className="w-4 h-4 text-slate-400 flex-shrink-0" />
                          <span className="font-semibold text-slate-900 font-mono">{item.impacted_asset_name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wider ${
                              item.impacted_asset_type === 'VIEW'
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {item.impacted_asset_type}
                          </span>
                        </div>
                      </td>

                      {/* Scope & Depth */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <Layers className="w-3.5 h-3.5 text-slate-400" />
                          {item.impact_scope === 'DIRECT' ? 'Direct (Hop 1)' : `Indirect (Hop ${item.hop_depth})`}
                        </span>
                      </td>

                      {/* Dependency Type */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {item.dependency_type}
                        </span>
                      </td>

                      {/* Reason & Path */}
                      <td className="px-4 py-3.5 min-w-[300px]">
                        <p className="text-slate-800 font-medium text-xs mb-1">{item.reason}</p>
                        <div className="flex items-center gap-1 font-mono text-[10px] text-slate-500 bg-slate-50 px-2 py-1 rounded border border-slate-200">
                          <span className="font-semibold text-slate-600">Path:</span>
                          <span className="truncate">{item.dependency_path}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recommended Precautions Card */}
      <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
          <ShieldAlert className="w-4 h-4 text-blue-600" />
          <span>Recommended Pre-Deployment Precautions</span>
        </div>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-700">
          {precautions.map((precaution, idx) => (
            <li key={idx} className="flex items-start gap-2 bg-white p-2.5 rounded-lg border border-slate-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>{precaution}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
