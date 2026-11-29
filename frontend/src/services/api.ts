import {
  simulateConnectionTest,
  simulateSchemaDiscovery,
} from './connectionService';
import {
  fetchDashboardOverview,
  getSimulatedConnectionStatus,
} from './dashboardService';

/**
 * Frontend API service facade.
 * Currently backed exclusively by centralized mock service layers (Demo Mode).
 */
export interface ApiConfig {
  baseUrl: string;
  demoMode: boolean;
}

export const apiConfig: ApiConfig = {
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000',
  demoMode: true,
};

export {
  fetchDashboardOverview,
  getSimulatedConnectionStatus,
  simulateConnectionTest,
  simulateSchemaDiscovery,
};

export default apiConfig;
