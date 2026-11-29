import type { ConnectionStatusData, DashboardData } from '../types/api';
import {
  AVAILABLE_DEMO_SCHEMAS,
  MOCK_DEMO_COMPANY_SCHEMA,
} from './mockCatalogData';

/**
 * Simulated PostgreSQL connection metadata matching GET /api/connection/status.
 * Uses fictional demo username and never stores or exposes real credentials.
 */
export const MOCK_CONNECTION_STATUS: ConnectionStatusData = {
  connected: true,
  database: 'datatrace_db',
  username: 'demo_analyst',
  postgres_version: 'PostgreSQL 18.x (Simulated)',
  server_time: '2026-11-29T13:05:00.000Z',
  available_schemas: [...AVAILABLE_DEMO_SCHEMAS],
  metadata_schema_ready: true,
};

const totalTableColumns = MOCK_DEMO_COMPANY_SCHEMA.tables.reduce(
  (sum, table) => sum + table.column_count,
  0,
);
const totalViewColumns = MOCK_DEMO_COMPANY_SCHEMA.views.reduce(
  (sum, view) => sum + view.column_count,
  0,
);
const totalColumns = totalTableColumns + totalViewColumns;
const fkCount = MOCK_DEMO_COMPANY_SCHEMA.foreign_keys.length;
const viewDepCount = MOCK_DEMO_COMPANY_SCHEMA.view_dependencies.length;

/**
 * Internally consistent dashboard dataset derived directly from MOCK_DEMO_COMPANY_SCHEMA:
 * - 5 tables + 2 views = 7 assets, 45 columns
 * - 4 foreign keys + 5 view dependencies = 9 dependencies
 * - 12 analysis runs (LOW: 4, MEDIUM: 5, HIGH: 3), with 5 latest runs listed
 */
export const MOCK_DASHBOARD_DATA: DashboardData = {
  asset_stats: {
    total_assets:
      MOCK_DEMO_COMPANY_SCHEMA.tables.length +
      MOCK_DEMO_COMPANY_SCHEMA.views.length,
    tables: MOCK_DEMO_COMPANY_SCHEMA.tables.length,
    views: MOCK_DEMO_COMPANY_SCHEMA.views.length,
    total_columns: totalColumns,
  },
  dependency_stats: {
    total_dependencies: fkCount + viewDepCount,
    foreign_keys: fkCount,
    view_dependencies: viewDepCount,
  },
  analysis_stats: {
    total_runs: 12,
    risk_distribution: {
      LOW: 4,
      MEDIUM: 5,
      HIGH: 3,
    },
  },
  top_critical_assets: [
    {
      asset_id: 3,
      asset_name: 'orders',
      asset_type: 'TABLE',
      downstream_count: 3,
    },
    {
      asset_id: 1,
      asset_name: 'customers',
      asset_type: 'TABLE',
      downstream_count: 2,
    },
    {
      asset_id: 2,
      asset_name: 'products',
      asset_type: 'TABLE',
      downstream_count: 1,
    },
    {
      asset_id: 4,
      asset_name: 'order_items',
      asset_type: 'TABLE',
      downstream_count: 1,
    },
    {
      asset_id: 6,
      asset_name: 'order_summary',
      asset_type: 'VIEW',
      downstream_count: 1,
    },
  ],
  recent_runs: [
    {
      run_id: 12,
      target_asset_name: 'demo_company.customers',
      target_column_name: 'customer_id',
      change_type: 'DROP_COLUMN',
      risk_score: 90,
      risk_level: 'HIGH',
      direct_impact_count: 2,
      indirect_impact_count: 1,
      total_impact_count: 3,
      created_at: '2026-11-29T12:42:00.000Z',
    },
    {
      run_id: 11,
      target_asset_name: 'demo_company.orders',
      target_column_name: 'order_status',
      change_type: 'DROP_COLUMN',
      risk_score: 55,
      risk_level: 'MEDIUM',
      direct_impact_count: 1,
      indirect_impact_count: 1,
      total_impact_count: 2,
      created_at: '2026-11-29T11:18:00.000Z',
    },
    {
      run_id: 10,
      target_asset_name: 'demo_company.payments',
      target_column_name: null,
      change_type: 'DROP_TABLE',
      risk_score: 90,
      risk_level: 'HIGH',
      direct_impact_count: 1,
      indirect_impact_count: 1,
      total_impact_count: 2,
      created_at: '2026-11-29T09:50:00.000Z',
    },
    {
      run_id: 9,
      target_asset_name: 'demo_company.orders',
      target_column_name: 'total_amount',
      change_type: 'CHANGE_COLUMN_TYPE',
      risk_score: 45,
      risk_level: 'MEDIUM',
      direct_impact_count: 1,
      indirect_impact_count: 1,
      total_impact_count: 2,
      created_at: '2026-11-28T18:15:00.000Z',
    },
    {
      run_id: 8,
      target_asset_name: 'demo_company.products',
      target_column_name: 'sku',
      change_type: 'RENAME_COLUMN',
      risk_score: 25,
      risk_level: 'LOW',
      direct_impact_count: 0,
      indirect_impact_count: 0,
      total_impact_count: 0,
      created_at: '2026-11-28T15:05:00.000Z',
    },
  ],
};

export const EMPTY_DASHBOARD_DATA: DashboardData = {
  asset_stats: {
    total_assets: 0,
    tables: 0,
    views: 0,
    total_columns: 0,
  },
  dependency_stats: {
    total_dependencies: 0,
    foreign_keys: 0,
    view_dependencies: 0,
  },
  analysis_stats: {
    total_runs: 0,
    risk_distribution: {
      LOW: 0,
      MEDIUM: 0,
      HIGH: 0,
    },
  },
  top_critical_assets: [],
  recent_runs: [],
};
