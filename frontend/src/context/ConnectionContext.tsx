import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_CONNECTION_CONFIG,
  simulateConnectionTest,
  simulateSchemaDiscovery,
  type ConnectionFormConfig,
  type ConnectionPhase,
  type DiscoveryPhase,
  type SimulatedDiscoveryResult,
} from '../services/connectionService';
import { MOCK_CONNECTION_STATUS } from '../services/mockDashboardData';
import type { ConnectionStatusData } from '../types/api';

export interface ConnectionContextValue {
  connectionPhase: ConnectionPhase;
  connectionStatus: ConnectionStatusData;
  config: ConnectionFormConfig;
  connectionMessage: string | null;
  connectionError: string | null;
  discoveryPhase: DiscoveryPhase;
  discoveryResult: SimulatedDiscoveryResult | null;
  discoveryError: string | null;
  testConnection: (
    nextConfig: ConnectionFormConfig,
    options?: { forceFailure?: boolean },
  ) => Promise<boolean>;
  disconnect: () => void;
  resetConnectionError: () => void;
  setTargetSchema: (schema: string) => void;
  discoverSchema: (
    targetSchema?: string,
    options?: { forceFailure?: boolean },
  ) => Promise<void>;
}

const ConnectionContext = createContext<ConnectionContextValue | null>(null);

/**
 * Provides synchronized simulated PostgreSQL connection and schema discovery state
 * across Navbar, Dashboard, and Connection pages.
 */
export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [connectionPhase, setConnectionPhase] =
    useState<ConnectionPhase>('connected');
  const [config, setConfig] = useState<ConnectionFormConfig>(
    DEFAULT_CONNECTION_CONFIG,
  );
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatusData>(MOCK_CONNECTION_STATUS);
  const [connectionMessage, setConnectionMessage] = useState<string | null>(
    'Simulated demo session active (demo_company).',
  );
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const [discoveryPhase, setDiscoveryPhase] = useState<DiscoveryPhase>('idle');
  const [discoveryResult, setDiscoveryResult] =
    useState<SimulatedDiscoveryResult | null>(null);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);

  const testConnection = useCallback(
    async (
      nextConfig: ConnectionFormConfig,
      options?: { forceFailure?: boolean },
    ): Promise<boolean> => {
      const sanitizedConfig: ConnectionFormConfig = {
        connectionName: nextConfig.connectionName.trim(),
        host: nextConfig.host.trim(),
        port: nextConfig.port.trim(),
        database: nextConfig.database.trim(),
        username: nextConfig.username.trim(),
        schema: nextConfig.schema.trim(),
      };

      setConfig(sanitizedConfig);
      setConnectionPhase('connecting');
      setConnectionError(null);
      setConnectionMessage(null);

      try {
        const result = await simulateConnectionTest(
          sanitizedConfig,
          options?.forceFailure ?? false,
        );
        setConnectionPhase('connected');
        setConnectionStatus(result.status);
        setConnectionMessage(result.message);
        setDiscoveryPhase('idle');
        setDiscoveryResult(null);
        setDiscoveryError(null);
        return true;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Simulated connection attempt failed.';
        setConnectionPhase('error');
        setConnectionStatus((prev) => ({
          ...prev,
          connected: false,
          database: sanitizedConfig.database,
          username: sanitizedConfig.username,
          available_schemas: [],
          metadata_schema_ready: false,
        }));
        setConnectionError(message);
        setDiscoveryPhase('idle');
        setDiscoveryResult(null);
        setDiscoveryError(null);
        return false;
      }
    },
    [],
  );

  const disconnect = useCallback(() => {
    setConnectionPhase('disconnected');
    setConnectionStatus((prev) => ({
      ...prev,
      connected: false,
      available_schemas: [],
      metadata_schema_ready: false,
    }));
    setConnectionError(null);
    setConnectionMessage('Simulated PostgreSQL session disconnected.');
    setDiscoveryPhase('idle');
    setDiscoveryResult(null);
    setDiscoveryError(null);
  }, []);

  const resetConnectionError = useCallback(() => {
    setConfig(DEFAULT_CONNECTION_CONFIG);
    setConnectionError(null);
    if (connectionPhase === 'error') {
      setConnectionPhase('disconnected');
      setConnectionMessage('Connection form reset to demo defaults.');
    }
  }, [connectionPhase]);

  const setTargetSchema = useCallback((schema: string) => {
    setConfig((prev) => ({ ...prev, schema }));
  }, []);

  const discoverSchema = useCallback(
    async (targetSchema?: string, options?: { forceFailure?: boolean }) => {
      if (connectionPhase !== 'connected') {
        setDiscoveryPhase('error');
        setDiscoveryError(
          'Establish a simulated connection before running schema discovery.',
        );
        return;
      }

      const schemaToInspect = (targetSchema ?? config.schema).trim();
      setConfig((prev) => ({ ...prev, schema: schemaToInspect }));
      setDiscoveryPhase('discovering');
      setDiscoveryError(null);

      try {
        const result = await simulateSchemaDiscovery(
          schemaToInspect,
          options?.forceFailure ?? false,
        );
        setDiscoveryPhase('discovered');
        setDiscoveryResult(result);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Simulated schema discovery failed.';
        setDiscoveryPhase('error');
        setDiscoveryResult(null);
        setDiscoveryError(message);
      }
    },
    [connectionPhase, config.schema],
  );

  const value = useMemo<ConnectionContextValue>(
    () => ({
      connectionPhase,
      connectionStatus,
      config,
      connectionMessage,
      connectionError,
      discoveryPhase,
      discoveryResult,
      discoveryError,
      testConnection,
      disconnect,
      resetConnectionError,
      setTargetSchema,
      discoverSchema,
    }),
    [
      connectionPhase,
      connectionStatus,
      config,
      connectionMessage,
      connectionError,
      discoveryPhase,
      discoveryResult,
      discoveryError,
      testConnection,
      disconnect,
      resetConnectionError,
      setTargetSchema,
      discoverSchema,
    ],
  );

  return (
    <ConnectionContext.Provider value={value}>
      {children}
    </ConnectionContext.Provider>
  );
}

export function useConnection(): ConnectionContextValue {
  const ctx = useContext(ConnectionContext);
  if (!ctx) {
    throw new Error('useConnection must be used within a ConnectionProvider');
  }
  return ctx;
}
