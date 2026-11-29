import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Info,
  Loader2,
  PlugZap,
  RotateCcw,
  Unplug,
} from 'lucide-react';
import {
  DEFAULT_CONNECTION_CONFIG,
  type ConnectionFormConfig,
  type ConnectionPhase,
} from '../../services/connectionService';
import { AVAILABLE_DEMO_SCHEMAS } from '../../services/mockCatalogData';

export interface ConnectionFormCardProps {
  initialConfig: ConnectionFormConfig;
  connectionPhase: ConnectionPhase;
  connectionMessage: string | null;
  connectionError: string | null;
  onTestConnection: (
    config: ConnectionFormConfig,
    options?: { forceFailure?: boolean },
  ) => Promise<boolean>;
  onDisconnect: () => void;
  onResetState: () => void;
  onSchemaChange?: (schema: string) => void;
}

type FieldErrors = Partial<
  Record<keyof ConnectionFormConfig | 'password', string>
>;

function validateForm(
  values: ConnectionFormConfig,
  password: string,
): FieldErrors {
  const errors: FieldErrors = {};

  if (values.connectionName.trim().length < 2) {
    errors.connectionName =
      'Connection name must be at least 2 characters.';
  }

  const host = values.host.trim();
  if (!host) {
    errors.host = 'Database host is required.';
  } else if (/\s/.test(host)) {
    errors.host = 'Database host cannot contain spaces.';
  }

  const portStr = values.port.trim();
  const portNum = Number(portStr);
  if (!/^\d+$/.test(portStr) || portNum < 1 || portNum > 65535) {
    errors.port = 'Port must be a valid number between 1 and 65535.';
  }

  const database = values.database.trim();
  if (!database) {
    errors.database = 'Database name is required.';
  } else if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(database)) {
    errors.database =
      'Database name must start with a letter or underscore with no spaces.';
  }

  const username = values.username.trim();
  if (!username) {
    errors.username = 'Username is required.';
  } else if (/\s/.test(username)) {
    errors.username = 'Username cannot contain spaces.';
  }

  if (password.length < 4) {
    errors.password =
      'Enter a demo password (at least 4 characters, kept in memory only).';
  }

  if (!values.schema.trim()) {
    errors.schema = 'Target schema selection is required.';
  }

  return errors;
}

/**
 * Simulated PostgreSQL connection configuration form with validation and ephemeral password handling.
 * Styled with light enterprise theme.
 */
export default function ConnectionFormCard({
  initialConfig,
  connectionPhase,
  connectionMessage,
  connectionError,
  onTestConnection,
  onDisconnect,
  onResetState,
  onSchemaChange,
}: ConnectionFormCardProps) {
  const [formValues, setFormValues] =
    useState<ConnectionFormConfig>(initialConfig);
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [simulateFailure, setSimulateFailure] = useState<boolean>(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  useEffect(() => {
    setFormValues(initialConfig);
  }, [initialConfig]);

  const isConnecting = connectionPhase === 'connecting';

  const updateField = (
    field: keyof ConnectionFormConfig,
    value: string,
  ) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
    if (field === 'schema') {
      onSchemaChange?.(value);
    }
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const runTest = async () => {
    const nextErrors = validateForm(formValues, password);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    await onTestConnection(formValues, { forceFailure: simulateFailure });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runTest();
  };

  const handleReset = () => {
    setFormValues(DEFAULT_CONNECTION_CONFIG);
    setPassword('');
    setShowPassword(false);
    setSimulateFailure(false);
    setErrors({});
    onResetState();
  };

  const handleDisconnect = () => {
    setPassword('');
    setErrors({});
    onDisconnect();
  };

  return (
    <section
      aria-labelledby="connection-form-heading"
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h3
              id="connection-form-heading"
              className="text-base font-semibold text-slate-900"
            >
              PostgreSQL Connection Configuration
            </h3>
            <p className="text-xs text-slate-500">
              Simulated connection workspace — fictional demo parameters only
            </p>
          </div>
        </div>

        <span className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
          Simulated Environment
        </span>
      </div>

      {connectionPhase === 'connected' && connectionMessage && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>Connected (Simulated):</strong> {connectionMessage}
            </span>
          </div>
          <button
            type="button"
            onClick={handleDisconnect}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100 hover:text-emerald-900"
          >
            <Unplug className="h-3.5 w-3.5" />
            <span>Disconnect</span>
          </button>
        </div>
      )}

      {connectionPhase === 'disconnected' && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700"
        >
          <Unplug className="h-4 w-4 shrink-0 text-slate-400" />
          <span>
            <strong>Disconnected (Simulated):</strong>{' '}
            {connectionMessage ??
              'Enter fictional demo credentials and click Test Connection.'}
          </span>
        </div>
      )}

      {connectionPhase === 'error' && connectionError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold">
                Connection Failed (Simulated)
              </p>
              <p className="mt-0.5 text-red-700">{connectionError}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void runTest()}
              disabled={isConnecting}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
            >
              <PlugZap className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="conn-name"
              className="block text-xs font-medium text-slate-700"
            >
              Connection Name
            </label>
            <input
              id="conn-name"
              name="connectionName"
              type="text"
              value={formValues.connectionName}
              onChange={(e) => updateField('connectionName', e.target.value)}
              aria-invalid={Boolean(errors.connectionName)}
              aria-describedby={
                errors.connectionName ? 'conn-name-error' : undefined
              }
              disabled={isConnecting}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none disabled:opacity-60"
              placeholder="e.g. Local Demo PostgreSQL"
            />
            {errors.connectionName && (
              <p
                id="conn-name-error"
                className="mt-1 text-xs text-red-600"
              >
                {errors.connectionName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="conn-schema"
              className="block text-xs font-medium text-slate-700"
            >
              Target Schema
            </label>
            <select
              id="conn-schema"
              name="schema"
              value={formValues.schema}
              onChange={(e) => updateField('schema', e.target.value)}
              aria-invalid={Boolean(errors.schema)}
              aria-describedby={
                errors.schema ? 'conn-schema-error' : undefined
              }
              disabled={isConnecting}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:opacity-60"
            >
              {AVAILABLE_DEMO_SCHEMAS.map((schemaName) => (
                <option key={schemaName} value={schemaName}>
                  {schemaName}
                  {schemaName === 'public' ? ' (empty mock schema)' : ''}
                </option>
              ))}
            </select>
            {errors.schema && (
              <p
                id="conn-schema-error"
                className="mt-1 text-xs text-red-600"
              >
                {errors.schema}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="conn-host"
              className="block text-xs font-medium text-slate-700"
            >
              Database Host
            </label>
            <input
              id="conn-host"
              name="host"
              type="text"
              value={formValues.host}
              onChange={(e) => updateField('host', e.target.value)}
              aria-invalid={Boolean(errors.host)}
              aria-describedby={errors.host ? 'conn-host-error' : undefined}
              disabled={isConnecting}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none disabled:opacity-60"
              placeholder="localhost"
            />
            {errors.host && (
              <p id="conn-host-error" className="mt-1 text-xs text-red-600">
                {errors.host}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="conn-port"
              className="block text-xs font-medium text-slate-700"
            >
              Port
            </label>
            <input
              id="conn-port"
              name="port"
              type="text"
              inputMode="numeric"
              value={formValues.port}
              onChange={(e) => updateField('port', e.target.value)}
              aria-invalid={Boolean(errors.port)}
              aria-describedby={errors.port ? 'conn-port-error' : undefined}
              disabled={isConnecting}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none disabled:opacity-60"
              placeholder="5432"
            />
            {errors.port && (
              <p id="conn-port-error" className="mt-1 text-xs text-red-600">
                {errors.port}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="conn-db"
              className="block text-xs font-medium text-slate-700"
            >
              Database Name
            </label>
            <input
              id="conn-db"
              name="database"
              type="text"
              value={formValues.database}
              onChange={(e) => updateField('database', e.target.value)}
              aria-invalid={Boolean(errors.database)}
              aria-describedby={
                errors.database ? 'conn-db-error' : undefined
              }
              disabled={isConnecting}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none disabled:opacity-60"
              placeholder="datatrace_db"
            />
            {errors.database && (
              <p id="conn-db-error" className="mt-1 text-xs text-red-600">
                {errors.database}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="conn-user"
              className="block text-xs font-medium text-slate-700"
            >
              Username
            </label>
            <input
              id="conn-user"
              name="username"
              type="text"
              autoComplete="off"
              value={formValues.username}
              onChange={(e) => updateField('username', e.target.value)}
              aria-invalid={Boolean(errors.username)}
              aria-describedby={
                errors.username ? 'conn-user-error' : undefined
              }
              disabled={isConnecting}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none disabled:opacity-60"
              placeholder="demo_analyst"
            />
            {errors.username && (
              <p id="conn-user-error" className="mt-1 text-xs text-red-600">
                {errors.username}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="conn-password"
            className="block text-xs font-medium text-slate-700"
          >
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="conn-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) {
                  setErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password
                  ? 'conn-password-error'
                  : 'conn-password-help'
              }
              disabled={isConnecting}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none disabled:opacity-60"
              placeholder="Enter fictional demo password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 transition hover:text-slate-700"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          {errors.password ? (
            <p id="conn-password-error" className="mt-1 text-xs text-red-600">
              {errors.password}
            </p>
          ) : (
            <p id="conn-password-help" className="mt-1 text-xs text-slate-500">
              Held strictly in React component state for validation; never
              stored in localStorage or sent to a server.
            </p>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-blue-100 bg-blue-50 px-3.5 py-2.5 text-xs text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <p>
            <span className="font-medium text-slate-900">
              SSL / Transport Configuration:
            </span>{' '}
            Not exposed by <span className="font-mono">API_CONTRACT.md</span>{' '}
            (managed server-side by <span className="font-mono">pg.Pool</span>{' '}
            in backend configuration).
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
              disabled={isConnecting}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Simulate connection failure</span>
          </label>

          <div className="flex flex-wrap items-center gap-2.5">
            {connectionPhase === 'connected' && (
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isConnecting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-red-400 hover:text-red-600 disabled:opacity-60"
              >
                <Unplug className="h-3.5 w-3.5" />
                <span>Disconnect</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleReset}
              disabled={isConnecting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-400 hover:text-slate-900 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>

            <button
              type="submit"
              disabled={isConnecting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isConnecting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Connecting...</span>
                </>
              ) : (
                <>
                  <PlugZap className="h-3.5 w-3.5" />
                  <span>Test Connection</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
