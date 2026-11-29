/**
 * TypeScript interfaces derived from API_CONTRACT.md (Proposed Specification).
 * Preserves exact snake_case payload field names for seamless future backend integration.
 */

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorDetail;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export type AssetType = 'TABLE' | 'VIEW';

export type DependencyType = 'FOREIGN_KEY' | 'VIEW_DEPENDENCY';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type ChangeType =
  | 'ADD_COLUMN'
  | 'DROP_COLUMN'
  | 'RENAME_COLUMN'
  | 'CHANGE_COLUMN_TYPE'
  | 'DROP_TABLE'
  | 'RENAME_TABLE';

export type ImpactScope = 'DIRECT' | 'INDIRECT';

export type ImpactStatus = 'CONFIRMED_FAILURE' | 'POTENTIAL_IMPACT';

export interface ConnectionStatusData {
  connected: boolean;
  database: string;
  username: string;
  postgres_version: string;
  server_time: string;
  available_schemas: string[];
  metadata_schema_ready: boolean;
}

export interface ColumnMetadata {
  column_id?: number;
  column_name: string;
  data_type: string;
  is_nullable: boolean;
  is_primary_key: boolean;
  is_foreign_key: boolean;
  ordinal_position: number;
}

export interface SchemaAssetItem {
  asset_name: string;
  asset_type: AssetType;
  column_count: number;
  columns: ColumnMetadata[];
}

export interface ForeignKeyRelationship {
  constraint_name: string;
  source_table: string;
  source_column: string;
  target_table: string;
  target_column: string;
}

export interface ViewDependencyEdge {
  source_asset: string;
  target_view: string;
}

export interface SchemaInspectionData {
  schema_name: string;
  tables: SchemaAssetItem[];
  views: SchemaAssetItem[];
  foreign_keys: ForeignKeyRelationship[];
  view_dependencies: ViewDependencyEdge[];
}

export interface AssetSummary {
  asset_id: number;
  schema_name: string;
  asset_name: string;
  asset_type: AssetType;
  is_active: boolean;
  column_count: number;
  upstream_count: number;
  downstream_count: number;
  updated_at: string;
}

export interface AssetsListData {
  total: number;
  assets: AssetSummary[];
}

export interface LineageNode {
  id: number;
  schema_name: string;
  name: string;
  type: AssetType;
}

export interface LineageEdge {
  dependency_id: number;
  source: number;
  target: number;
  source_column: string | null;
  target_column: string | null;
  dependency_type: DependencyType;
  constraint_name: string | null;
}

export interface LineageGraphData {
  nodes: LineageNode[];
  edges: LineageEdge[];
}

export interface AnalysisRunSummary {
  run_id: number;
  target_asset_name: string;
  target_column_name: string | null;
  change_type: ChangeType;
  risk_score: number;
  risk_level: RiskLevel;
  direct_impact_count: number;
  indirect_impact_count: number;
  total_impact_count: number;
  created_at: string;
}

export interface ReportsListData {
  total: number;
  limit: number;
  offset: number;
  reports: AnalysisRunSummary[];
}

export interface AssetStats {
  total_assets: number;
  tables: number;
  views: number;
  total_columns: number;
}

export interface DependencyStats {
  total_dependencies: number;
  foreign_keys: number;
  view_dependencies: number;
}

export interface RiskDistribution {
  LOW: number;
  MEDIUM: number;
  HIGH: number;
}

export interface AnalysisStats {
  total_runs: number;
  risk_distribution: RiskDistribution;
}

export interface CriticalAssetSummary {
  asset_id: number;
  asset_name: string;
  asset_type: AssetType;
  downstream_count: number;
}

export interface DashboardData {
  asset_stats: AssetStats;
  dependency_stats: DependencyStats;
  analysis_stats: AnalysisStats;
  top_critical_assets: CriticalAssetSummary[];
  recent_runs: AnalysisRunSummary[];
}
