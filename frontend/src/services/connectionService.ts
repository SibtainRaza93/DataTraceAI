import type { ConnectionStatusData, SchemaInspectionData } from '../types/api';
import {
  AVAILABLE_DEMO_SCHEMAS,
  MOCK_DEMO_COMPANY_SCHEMA,
  MOCK_PUBLIC_EMPTY_SCHEMA,
} from './mockCatalogData';

export type ConnectionPhase =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export type DiscoveryPhase =
  | 'idle'
  | 'discovering'
  | 'discovered'
  | 'error';

export interface ConnectionFormConfig {
  connectionName: string;
  host: string;
  port: string;
  database: string;
  username: string;
  schema: string;
}

export const DEFAULT_CONNECTION_CONFIG: ConnectionFormConfig = {
  connectionName: 'Local Demo PostgreSQL',
  host: 'localhost',
  port: '5432',
  database: 'datatrace_db',
  username: 'demo_analyst',
  schema: 'demo_company',
};

export interface SimulatedConnectionResult {
  status: ConnectionStatusData;
  message: string;
}

export interface SimulatedDiscoveryResult {
  schemaData: SchemaInspectionData;
  discoveredSchemas: string[];
  totalColumns: number;
  totalDependencies: number;
  discoveredAt: string;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Simulates GET /api/connection/status against fictional demo credentials.
 * Password input is validated in UI state only and never logged or stored.
 */
export async function simulateConnectionTest(
  config: ConnectionFormConfig,
  forceFailure = false,
): Promise<SimulatedConnectionResult> {
  await wait(320);

  const normalizedHost = config.host.trim().toLowerCase();
  const normalizedDb = config.database.trim().toLowerCase();

  if (
    forceFailure ||
    normalizedHost.includes('fail') ||
    normalizedHost.includes('invalid') ||
    normalizedDb === 'unknown_db'
  ) {
    throw new Error(
      `Simulated DB_CONNECTION_ERROR: Unable to reach PostgreSQL at ${config.host.trim()}:${config.port.trim()} for database "${config.database.trim()}".`,
    );
  }

  const schemas = AVAILABLE_DEMO_SCHEMAS.includes(
    config.schema as (typeof AVAILABLE_DEMO_SCHEMAS)[number],
  )
    ? [...AVAILABLE_DEMO_SCHEMAS]
    : [config.schema.trim(), ...AVAILABLE_DEMO_SCHEMAS];

  return {
    status: {
      connected: true,
      database: config.database.trim(),
      username: config.username.trim(),
      postgres_version: 'PostgreSQL 18.x (Simulated)',
      server_time: new Date().toISOString(),
      available_schemas: schemas,
      metadata_schema_ready: true,
    },
    message: `Simulated connection established to ${config.database.trim()} on ${config.host.trim()}:${config.port.trim()}.`,
  };
}

/**
 * Simulates GET /api/connection/schema + metadata discovery summary.
 * Reuses MOCK_DEMO_COMPANY_SCHEMA so Connection counts match Dashboard counts.
 */
export async function simulateSchemaDiscovery(
  targetSchema: string,
  forceFailure = false,
): Promise<SimulatedDiscoveryResult> {
  await wait(300);

  if (forceFailure) {
    throw new Error(
      `Simulated SCHEMA_DISCOVERY_ERROR: Catalog inspection timed out while reading schema "${targetSchema}".`,
    );
  }

  let schemaData: SchemaInspectionData;
  if (targetSchema === 'demo_company') {
    schemaData = structuredClone(MOCK_DEMO_COMPANY_SCHEMA);
  } else if (targetSchema === 'public') {
    schemaData = structuredClone(MOCK_PUBLIC_EMPTY_SCHEMA);
  } else {
    throw new Error(
      `Simulated SCHEMA_NOT_FOUND: Target schema "${targetSchema}" does not exist in simulated database.`,
    );
  }

  const totalColumns =
    schemaData.tables.reduce((sum, table) => sum + table.column_count, 0) +
    schemaData.views.reduce((sum, view) => sum + view.column_count, 0);

  const totalDependencies =
    schemaData.foreign_keys.length + schemaData.view_dependencies.length;

  return {
    schemaData,
    discoveredSchemas: [...AVAILABLE_DEMO_SCHEMAS],
    totalColumns,
    totalDependencies,
    discoveredAt: new Date().toISOString(),
  };
}
