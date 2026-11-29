import type { AnalysisRunSummary } from './api';
import type {
  ImpactedAssetDetail,
  ProposedDetails,
  ScoreBreakdown,
} from './simulator';

/**
 * Full persisted analysis report record aligned with API_CONTRACT.md Section 7.2
 * and compatible with AnalysisRunSummary for Dashboard & Reports tables.
 */
export interface StoredAnalysisReport extends AnalysisRunSummary {
  schema_name: string;
  proposed_details: ProposedDetails;
  summary: string;
  score_breakdown: ScoreBreakdown;
  impacts: ImpactedAssetDetail[];
  precautions: string[];
  generated_sql: string;
  /** Deterministic signature used to prevent saving duplicate simulation runs */
  simulation_signature?: string;
}

export interface RiskSummaryCounts {
  total: number;
  HIGH: number;
  MEDIUM: number;
  LOW: number;
}
