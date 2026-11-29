
import ConnectionFormCard from '../components/connection/ConnectionFormCard';
import SchemaDiscoveryPanel from '../components/connection/SchemaDiscoveryPanel';
import { useConnection } from '../context/ConnectionContext';

/**
 * Simulated PostgreSQL connection configuration and schema discovery page.
 */
export default function Connection() {
  const {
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
  } = useConnection();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
          Database Connection &amp; Schema Discovery
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Configure simulated PostgreSQL connection parameters and inspect
          cataloged tables, views, columns, and dependencies.
        </p>
      </div>

      <ConnectionFormCard
        initialConfig={config}
        connectionPhase={connectionPhase}
        connectionMessage={connectionMessage}
        connectionError={connectionError}
        onTestConnection={testConnection}
        onDisconnect={disconnect}
        onResetState={resetConnectionError}
        onSchemaChange={setTargetSchema}
      />

      <SchemaDiscoveryPanel
        connectionPhase={connectionPhase}
        connectionStatus={connectionStatus}
        selectedSchema={config.schema}
        discoveryPhase={discoveryPhase}
        discoveryResult={discoveryResult}
        discoveryError={discoveryError}
        onDiscover={discoverSchema}
      />
    </div>
  );
}
