import type {
  AssetType,
  ChangeType,
  DependencyType,
  ImpactScope,
  ImpactStatus,
  RiskLevel,
} from './api';

export interface ProposedDetails {
  new_name?: string | null;
  new_data_type?: string | null;
  new_column_name?: string | null;
}

export interface ImpactAnalysisRequest {
  target_asset_id?: number;
  target_asset_name: string;
  target_column_id?: number | null;
  target_column_name?: string | null;
  change_type: ChangeType;
  proposed_details: ProposedDetails;
}

export interface ImpactedAssetDetail {
  impacted_asset_id?: number;
  impacted_asset_name: string;
  impacted_asset_type: AssetType;
  impact_scope: ImpactScope;
  hop_depth: number;
  dependency_type: DependencyType;
  impact_status: ImpactStatus;
  dependency_path: string;
  reason: string;
}

export interface ScoreBreakdown {
  base_score: number;
  primary_key_penalty: number;
  direct_impact_score: number;
  indirect_impact_score: number;
  raw_total: number;
  capped_score: number;
}

export interface ImpactAnalysisCounts {
  direct: number;
  indirect: number;
  total: number;
  confirmed_failures: number;
  potential_impacts: number;
}

export interface ImpactAnalysisResult {
  run_id: number;
  target_asset: {
    asset_id?: number;
    schema_name: string;
    asset_name: string;
    asset_type: AssetType;
  };
  target_column: {
    column_id?: number;
    column_name: string;
    is_primary_key: boolean;
  } | null;
  change_type: ChangeType;
  proposed_details: ProposedDetails;
  risk_score: number;
  risk_level: RiskLevel;
  score_breakdown: ScoreBreakdown;
  counts: ImpactAnalysisCounts;
  summary: string;
  direct_impacts: ImpactedAssetDetail[];
  indirect_impacts: ImpactedAssetDetail[];
  all_impacts: ImpactedAssetDetail[];
  precautions: string[];
  generated_sql: string;
  created_at: string;
}

export interface PresetScenario {
  id: string;
  title: string;
  description: string;
  target_asset_name: string;
  target_column_name?: string;
  change_type: ChangeType;
  proposed_details: ProposedDetails;
  expectedRisk: RiskLevel;
}
