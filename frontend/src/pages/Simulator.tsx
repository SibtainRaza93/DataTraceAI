import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Database,
  Play,
  ServerOff,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import SimulatorFormCard from '../components/simulator/SimulatorFormCard';
import ImpactResultsPanel from '../components/simulator/ImpactResultsPanel';
import { useAnalysisHistory } from '../context/AnalysisHistoryContext';
import { useConnection } from '../context/ConnectionContext';
import {
  MOCK_DEMO_COMPANY_SCHEMA,
  MOCK_PUBLIC_EMPTY_SCHEMA,
} from '../services/mockCatalogData';
import {
  simulateImpactAnalysis,
  validateImpactRequest,
} from '../services/simulatorService';
import type {
  ImpactAnalysisRequest,
  ImpactAnalysisResult,
} from '../types/simulator';

const DEFAULT_SIMULATOR_REQUEST: ImpactAnalysisRequest = {
  target_asset_name: 'customers',
  target_column_name: 'email',
  change_type: 'DROP_COLUMN',
  proposed_details: {},
};

export default function Simulator() {
  const { connectionPhase, config, setTargetSchema, testConnection } = useConnection();
  const { saveSimulationReport, isSimulationSaved, getSavedRunId } = useAnalysisHistory();

  // Active catalog schema based on connection context
  const schema = useMemo(() => {
    if (config.schema === 'public') {
      return MOCK_PUBLIC_EMPTY_SCHEMA;
    }
    return MOCK_DEMO_COMPANY_SCHEMA;
  }, [config.schema]);

  const [request, setRequest] = useState<ImpactAnalysisRequest>(DEFAULT_SIMULATOR_REQUEST);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<ImpactAnalysisResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [hasRunOnce, setHasRunOnce] = useState(false);

  // Initialize with default simulation on mount for demo_company
  useEffect(() => {
    let isMounted = true;
    if (schema.tables.length > 0 && !hasRunOnce) {
      simulateImpactAnalysis(DEFAULT_SIMULATOR_REQUEST, schema)
        .then((res) => {
          if (isMounted) {
            setAnalysisResult(res);
            setHasRunOnce(true);
          }
        })
        .catch(() => {
          // ignore mount error
        });
    }
    return () => {
      isMounted = false;
    };
  }, [schema, hasRunOnce]);

  const handleRunAnalysis = async () => {
    setValidationError(null);
    const validation = validateImpactRequest(request, schema);
    if (!validation.valid) {
      setValidationError(validation.error || 'Validation error');
      return;
    }

    setIsAnalyzing(true);
    try {
      const result = await simulateImpactAnalysis(request, schema);
      setAnalysisResult(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Simulation failed';
      setValidationError(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReset = () => {
    setRequest(DEFAULT_SIMULATOR_REQUEST);
    setValidationError(null);
    setAnalysisResult(null);
  };

  const handleReconnect = () => {
    testConnection({
      connectionName: 'Demo PostgreSQL (Mock)',
      host: 'localhost',
      port: '5432',
      database: 'datatrace_demo',
      username: 'demo_user',
      schema: 'demo_company',
    });
  };

  const isDisconnected = connectionPhase !== 'connected';
  const isEmptySchema = schema.tables.length === 0 && schema.views.length === 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium mb-1">
            <Link to="/" className="hover:text-blue-600 transition-colors">
              Home
            </Link>
            <span>/</span>
            <span className="text-slate-800 font-semibold">Change Simulator</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-blue-600" />
            Database Change Simulator &amp; Impact Analysis
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Simulate schema alterations in a safe, non-destructive sandbox. Traverse direct &amp; indirect dependencies, identify breaking changes, and compute deterministic heuristic risk scores.
          </p>
        </div>

        {/* Global Connection / Schema Badge */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs">
            <Database className="w-4 h-4 text-slate-500" />
            <span className="text-slate-600 font-medium">Schema:</span>
            <span className="font-mono font-semibold text-slate-900">{config.schema || 'demo_company'}</span>
          </div>
        </div>
      </div>

      {/* Prominent Simulation Only Safety Notice */}
      <div
        role="status"
        className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-emerald-950"
      >
        <ShieldCheck className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-600" />
        <div className="text-xs leading-relaxed">
          <span className="font-semibold text-emerald-900">
            Simulation Only — No Database Changes Executed.
          </span>{' '}
          All schema operations and DDL previews are evaluated strictly in a read-only dry-run sandbox against catalog metadata and are never executed on PostgreSQL.
        </div>
      </div>

      {/* Disconnected Notice */}
      {isDisconnected && (
        <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
          <div className="flex items-start gap-3">
            <ServerOff className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-amber-900">Database Session Disconnected</h4>
              <p className="text-xs text-amber-700 mt-0.5">
                The database connection is currently simulated as offline. Reconnect the demo session to access catalog schemas and run dependency simulations.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleReconnect}
            className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors flex-shrink-0"
          >
            Connect Demo Session
          </button>
        </div>
      )}

      {/* Empty Schema Notice (e.g. public schema) */}
      {!isDisconnected && isEmptySchema && (
        <div className="p-8 bg-white border border-slate-200 rounded-xl text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
            <Database className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="text-base font-semibold text-slate-900">
              No Assets in Schema &ldquo;{config.schema}&rdquo;
            </h3>
            <p className="text-xs text-slate-500">
              The currently selected schema contains no tables or views. Switch to the populated <code>demo_company</code> schema to simulate schema alterations and blast radius.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTargetSchema('demo_company')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            Switch to demo_company Schema
          </button>
        </div>
      )}

      {/* Main Workspace Grid */}
      {!isEmptySchema && (
        <div className="space-y-6">
          {/* Top Form: Proposed Change Configuration */}
          <SimulatorFormCard
            schema={schema}
            request={request}
            onChangeRequest={setRequest}
            onRunAnalysis={handleRunAnalysis}
            onReset={handleReset}
            isAnalyzing={isAnalyzing}
            validationError={validationError}
          />

          {/* Bottom Results: Impact Analysis Results or Empty Prompt */}
          {analysisResult ? (
            <ImpactResultsPanel
              result={analysisResult}
              schema={schema}
              isSaved={isSimulationSaved(analysisResult)}
              savedRunId={getSavedRunId(analysisResult)}
              onSaveReport={() => saveSimulationReport(analysisResult)}
            />
          ) : (
            <div className="p-12 text-center bg-white border border-dashed border-slate-200 rounded-xl space-y-3">
              <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                <Play className="w-5 h-5 fill-current" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                Ready to Run Impact Simulation
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Select an asset and operation in the configuration panel above, then click <strong>Run Impact Analysis</strong> to calculate the blast radius and risk score.
              </p>
              <button
                type="button"
                onClick={handleRunAnalysis}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Run Analysis Now
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
