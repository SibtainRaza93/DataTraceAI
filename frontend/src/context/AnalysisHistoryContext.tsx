import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { INITIAL_ANALYSIS_REPORTS } from '../services/mockReportsData';
import type { RiskSummaryCounts, StoredAnalysisReport } from '../types/reports';
import type { ImpactAnalysisResult } from '../types/simulator';

const STORAGE_KEY = 'datatrace_analysis_reports_v1';

export interface SaveReportOutcome {
  report: StoredAnalysisReport;
  alreadySaved: boolean;
}

export interface AnalysisHistoryContextValue {
  reports: StoredAnalysisReport[];
  summaryCounts: RiskSummaryCounts;
  saveSimulationReport: (result: ImpactAnalysisResult) => SaveReportOutcome;
  isSimulationSaved: (result: ImpactAnalysisResult | null) => boolean;
  getSavedRunId: (result: ImpactAnalysisResult | null) => number | null;
  resetHistory: () => void;
}

const AnalysisHistoryContext =
  createContext<AnalysisHistoryContextValue | null>(null);

/**
 * Generates a deterministic signature for a specific simulation scenario
 * so repeated clicks on "Save Analysis Report" never create duplicate records,
 * even across browser refreshes.
 */
export function buildSimulationSignature(result: ImpactAnalysisResult): string {
  return JSON.stringify({
    schema: result.target_asset.schema_name,
    asset: result.target_asset.asset_name,
    column: result.target_column?.column_name ?? null,
    changeType: result.change_type,
    proposedDetails: {
      new_name: result.proposed_details.new_name ?? null,
      new_data_type: result.proposed_details.new_data_type ?? null,
      new_column_name: result.proposed_details.new_column_name ?? null,
    },
    riskScore: result.risk_score,
    totalImpacts: result.counts.total,
  });
}

function loadInitialReports(): StoredAnalysisReport[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return INITIAL_ANALYSIS_REPORTS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as StoredAnalysisReport[];
    }
  } catch {
    // Fallback safely to seed data
  }
  return INITIAL_ANALYSIS_REPORTS;
}

/**
 * Provides a shared, deduplicated analysis history store across Simulator,
 * Reports, and Dashboard pages.
 */
export function AnalysisHistoryProvider({ children }: { children: ReactNode }) {
  const [reports, setReports] = useState<StoredAnalysisReport[]>(() =>
    loadInitialReports(),
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }, [reports]);

  const summaryCounts = useMemo<RiskSummaryCounts>(() => {
    const counts: RiskSummaryCounts = {
      total: reports.length,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };
    reports.forEach((report) => {
      if (report.risk_level === 'HIGH') counts.HIGH += 1;
      else if (report.risk_level === 'MEDIUM') counts.MEDIUM += 1;
      else counts.LOW += 1;
    });
    return counts;
  }, [reports]);

  const getSavedRunId = useCallback(
    (result: ImpactAnalysisResult | null): number | null => {
      if (!result) return null;
      const sig = buildSimulationSignature(result);
      const existing = reports.find((r) => r.simulation_signature === sig);
      return existing ? existing.run_id : null;
    },
    [reports],
  );

  const isSimulationSaved = useCallback(
    (result: ImpactAnalysisResult | null): boolean => {
      return getSavedRunId(result) !== null;
    },
    [getSavedRunId],
  );

  const saveSimulationReport = useCallback(
    (result: ImpactAnalysisResult): SaveReportOutcome => {
      const signature = buildSimulationSignature(result);
      const existing = reports.find((r) => r.simulation_signature === signature);
      if (existing) {
        return { report: existing, alreadySaved: true };
      }

      const maxRunId = reports.reduce(
        (max, r) => (r.run_id > max ? r.run_id : max),
        0,
      );
      const nextRunId = maxRunId + 1;

      const fullAssetName = result.target_asset.asset_name.includes('.')
        ? result.target_asset.asset_name
        : `${result.target_asset.schema_name}.${result.target_asset.asset_name}`;

      const newReport: StoredAnalysisReport = {
        run_id: nextRunId,
        schema_name: result.target_asset.schema_name,
        target_asset_name: fullAssetName,
        target_column_name: result.target_column?.column_name ?? null,
        change_type: result.change_type,
        proposed_details: { ...result.proposed_details },
        risk_score: result.risk_score,
        risk_level: result.risk_level,
        direct_impact_count: result.counts.direct,
        indirect_impact_count: result.counts.indirect,
        total_impact_count: result.counts.total,
        summary: result.summary,
        score_breakdown: { ...result.score_breakdown },
        impacts: result.all_impacts.map((imp) => ({ ...imp })),
        precautions: [...result.precautions],
        generated_sql: result.generated_sql,
        created_at: result.created_at,
        simulation_signature: signature,
      };

      setReports((prev) => {
        if (prev.some((r) => r.simulation_signature === signature)) {
          return prev;
        }
        return [newReport, ...prev];
      });

      return { report: newReport, alreadySaved: false };
    },
    [reports],
  );

  const resetHistory = useCallback(() => {
    setReports(INITIAL_ANALYSIS_REPORTS);
  }, []);

  const value = useMemo<AnalysisHistoryContextValue>(
    () => ({
      reports,
      summaryCounts,
      saveSimulationReport,
      isSimulationSaved,
      getSavedRunId,
      resetHistory,
    }),
    [
      reports,
      summaryCounts,
      saveSimulationReport,
      isSimulationSaved,
      getSavedRunId,
      resetHistory,
    ],
  );

  return (
    <AnalysisHistoryContext.Provider value={value}>
      {children}
    </AnalysisHistoryContext.Provider>
  );
}

/**
 * Hook for accessing shared schema impact analysis history across pages.
 */
export function useAnalysisHistory(): AnalysisHistoryContextValue {
  const ctx = useContext(AnalysisHistoryContext);
  if (!ctx) {
    throw new Error(
      'useAnalysisHistory must be used within an AnalysisHistoryProvider.',
    );
  }
  return ctx;
}
