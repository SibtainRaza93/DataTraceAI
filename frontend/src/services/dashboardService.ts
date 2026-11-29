import type { ConnectionStatusData, DashboardData } from '../types/api';
import {
  EMPTY_DASHBOARD_DATA,
  MOCK_CONNECTION_STATUS,
  MOCK_DASHBOARD_DATA,
} from './mockDashboardData';

export type DashboardMockScenario = 'default' | 'empty' | 'error';

export interface DashboardSnapshot {
  dashboard: DashboardData;
  connection: ConnectionStatusData;
  isSimulated: true;
  syncedSchema: string;
}

const SIMULATED_LATENCY_MS = 220;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Centralized mock service mimicking GET /api/dashboard and GET /api/connection/status.
 * No real HTTP or PostgreSQL calls are performed.
 */
export async function fetchDashboardOverview(
  scenario: DashboardMockScenario = 'default',
  signal?: AbortSignal,
): Promise<DashboardSnapshot> {
  await wait(SIMULATED_LATENCY_MS);

  if (signal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }

  if (scenario === 'error') {
    throw new Error(
      'Simulated API error (DB_CONNECTION_ERROR): Unable to retrieve metadata snapshot from mock PostgreSQL service.',
    );
  }

  if (scenario === 'empty') {
    return {
      dashboard: structuredClone(EMPTY_DASHBOARD_DATA),
      connection: {
        ...MOCK_CONNECTION_STATUS,
        available_schemas: [],
        metadata_schema_ready: false,
      },
      isSimulated: true,
      syncedSchema: 'demo_company',
    };
  }

  return {
    dashboard: structuredClone(MOCK_DASHBOARD_DATA),
    connection: {
      ...MOCK_CONNECTION_STATUS,
      server_time: new Date().toISOString(),
    },
    isSimulated: true,
    syncedSchema: 'demo_company',
  };
}

/**
 * Returns the simulated PostgreSQL connection status for global header display.
 */
export function getSimulatedConnectionStatus(): ConnectionStatusData {
  return { ...MOCK_CONNECTION_STATUS };
}
