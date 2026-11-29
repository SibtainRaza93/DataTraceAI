import { useState, useId } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { SchemaInspectionData, ChangeType } from '../../types/api';
import type {
  ImpactAnalysisRequest,
  PresetScenario,
} from '../../types/simulator';
import {
  COMMON_POSTGRES_TYPES,
  PRESET_SCENARIOS,
  generateProposedSql,
  validateImpactRequest,
} from '../../services/simulatorService';

interface SimulatorFormCardProps {
  schema: SchemaInspectionData;
  request: ImpactAnalysisRequest;
  onChangeRequest: (next: ImpactAnalysisRequest) => void;
  onRunAnalysis: () => void;
  onReset: () => void;
  isAnalyzing: boolean;
  validationError: string | null;
}

const CHANGE_TYPE_OPTIONS: Array<{ value: ChangeType; label: string; desc: string }> = [
  { value: 'DROP_COLUMN', label: 'DROP COLUMN', desc: 'Remove an existing column' },
  { value: 'ADD_COLUMN', label: 'ADD COLUMN', desc: 'Add a new column with data type' },
  { value: 'RENAME_COLUMN', label: 'RENAME COLUMN', desc: 'Rename an existing column' },
  { value: 'CHANGE_COLUMN_TYPE', label: 'CHANGE COLUMN TYPE', desc: 'Alter column data type' },
  { value: 'DROP_TABLE', label: 'DROP TABLE', desc: 'Drop an entire table' },
  { value: 'RENAME_TABLE', label: 'RENAME TABLE', desc: 'Rename an entire table' },
];

export default function SimulatorFormCard({
  schema,
  request,
  onChangeRequest,
  onRunAnalysis,
  onReset,
  isAnalyzing,
  validationError,
}: SimulatorFormCardProps) {
  const [copiedSql, setCopiedSql] = useState(false);
  const typeListId = useId();

  // Combine tables and views for asset selector
  const tables = schema.tables || [];
  const views = schema.views || [];
  const isSelectedView = views.some((v) => v.asset_name === request.target_asset_name);

  // Find columns of current selected table or view
  const currentAsset =
    tables.find((t) => t.asset_name === request.target_asset_name) ||
    views.find((v) => v.asset_name === request.target_asset_name);
  const availableColumns = currentAsset ? currentAsset.columns : [];

  const requiresColumn = [
    'DROP_COLUMN',
    'RENAME_COLUMN',
    'CHANGE_COLUMN_TYPE',
  ].includes(request.change_type);

  const requiresNewName = [
    'RENAME_TABLE',
    'RENAME_COLUMN',
  ].includes(request.change_type);

  const requiresNewColumnName = request.change_type === 'ADD_COLUMN';

  const requiresDataType = [
    'ADD_COLUMN',
    'CHANGE_COLUMN_TYPE',
  ].includes(request.change_type);

  const sqlPreview = generateProposedSql(request, schema.schema_name);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(sqlPreview);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // Clipboard fallback
    }
  };

  const handleApplyPreset = (preset: PresetScenario) => {
    onChangeRequest({
      target_asset_name: preset.target_asset_name,
      target_column_name: preset.target_column_name || null,
      change_type: preset.change_type,
      proposed_details: { ...preset.proposed_details },
    });
  };

  const handleAssetChange = (newAssetName: string) => {
    const isView = views.some((v) => v.asset_name === newAssetName);
    const assetObj =
      tables.find((t) => t.asset_name === newAssetName) ||
      views.find((v) => v.asset_name === newAssetName);
    const firstCol = assetObj && assetObj.columns.length > 0 ? (assetObj.columns[0]?.column_name ?? null) : null;

    onChangeRequest({
      ...request,
      target_asset_name: newAssetName,
      target_column_name: requiresColumn ? firstCol : null,
      proposed_details: isView ? {} : request.proposed_details,
    });
  };

  const handleChangeTypeChange = (newType: ChangeType) => {
    const willRequireColumn = ['DROP_COLUMN', 'RENAME_COLUMN', 'CHANGE_COLUMN_TYPE'].includes(newType);
    let nextCol = request.target_column_name;
    if (willRequireColumn && !nextCol && availableColumns.length > 0) {
      nextCol = availableColumns[0]?.column_name ?? null;
    } else if (!willRequireColumn) {
      nextCol = null;
    }

    onChangeRequest({
      ...request,
      change_type: newType,
      target_column_name: nextCol,
      proposed_details: {},
    });
  };

  const liveValidation = validateImpactRequest(request, schema);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
      {/* Header with schema indicator */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600" />
            Proposed Change Configuration
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure simulated schema modification and inspect real-time generated DDL.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Active Schema:</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
            {schema.schema_name}
          </span>
        </div>
      </div>

      {/* Quick Presets row */}
      <div>
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-2">
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          <span>Quick Scenario Presets:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESET_SCENARIOS.map((preset) => {
            const isSelected =
              request.target_asset_name === preset.target_asset_name &&
              request.change_type === preset.change_type &&
              request.target_column_name === preset.target_column_name;

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-300'
                    : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
                title={preset.description}
              >
                {preset.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main form grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Target Asset */}
        <div>
          <label htmlFor="target-asset-select" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
            Target Asset <span className="text-red-500">*</span>
          </label>
          <select
            id="target-asset-select"
            value={request.target_asset_name}
            onChange={(e) => handleAssetChange(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
          >
            <optgroup label="Tables">
              {tables.map((t) => (
                <option key={t.asset_name} value={t.asset_name}>
                  {t.asset_name} ({t.column_count} columns)
                </option>
              ))}
            </optgroup>
            {views.length > 0 && (
              <optgroup label="Views (Read-Only)">
                {views.map((v) => (
                  <option key={v.asset_name} value={v.asset_name}>
                    {v.asset_name} (View - {v.column_count} cols)
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Change Operation */}
        <div>
          <label htmlFor="change-operation-select" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
            Change Operation <span className="text-red-500">*</span>
          </label>
          <select
            id="change-operation-select"
            value={request.change_type}
            onChange={(e) => handleChangeTypeChange(e.target.value as ChangeType)}
            disabled={isSelectedView}
            className={`w-full px-3 py-2 text-sm bg-white border rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors ${
              isSelectedView ? 'bg-slate-100 text-slate-400 cursor-not-allowed border-slate-200' : 'border-slate-300'
            }`}
          >
            {CHANGE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} — {opt.desc}
              </option>
            ))}
          </select>
        </div>

        {/* Target Column (if required) */}
        {requiresColumn && (
          <div className="md:col-span-2">
            <label htmlFor="target-column-select" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              Target Column <span className="text-red-500">*</span>
            </label>
            <select
              id="target-column-select"
              value={request.target_column_name || ''}
              onChange={(e) =>
                onChangeRequest({
                  ...request,
                  target_column_name: e.target.value,
                })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
            >
              {availableColumns.length === 0 ? (
                <option value="">No columns available</option>
              ) : (
                availableColumns.map((col) => {
                  const pkTag = col.is_primary_key ? ' [PK]' : '';
                  const fkTag = col.is_foreign_key ? ' [FK]' : '';
                  return (
                    <option key={col.column_name} value={col.column_name}>
                      {col.column_name} ({col.data_type}){pkTag}{fkTag}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        )}

        {/* Proposed New Column Name (ADD_COLUMN) */}
        {requiresNewColumnName && (
          <div>
            <label htmlFor="new-column-name-input" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              New Column Name <span className="text-red-500">*</span>
            </label>
            <input
              id="new-column-name-input"
              type="text"
              placeholder="e.g. tracking_number"
              value={request.proposed_details.new_column_name || ''}
              onChange={(e) =>
                onChangeRequest({
                  ...request,
                  proposed_details: {
                    ...request.proposed_details,
                    new_column_name: e.target.value,
                  },
                })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors font-mono"
            />
          </div>
        )}

        {/* Proposed New Name (RENAME_TABLE / RENAME_COLUMN) */}
        {requiresNewName && (
          <div className={requiresColumn ? 'md:col-span-2' : ''}>
            <label htmlFor="new-name-input" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              {request.change_type === 'RENAME_TABLE' ? 'New Table Name' : 'New Column Name'}{' '}
              <span className="text-red-500">*</span>
            </label>
            <input
              id="new-name-input"
              type="text"
              placeholder={request.change_type === 'RENAME_TABLE' ? 'e.g. client_accounts' : 'e.g. contact_email'}
              value={request.proposed_details.new_name || ''}
              onChange={(e) =>
                onChangeRequest({
                  ...request,
                  proposed_details: {
                    ...request.proposed_details,
                    new_name: e.target.value,
                  },
                })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors font-mono"
            />
          </div>
        )}

        {/* Proposed Data Type (ADD_COLUMN / CHANGE_COLUMN_TYPE) */}
        {requiresDataType && (
          <div>
            <label htmlFor="data-type-input" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              Data Type <span className="text-red-500">*</span>
            </label>
            <input
              id="data-type-input"
              list={typeListId}
              type="text"
              placeholder="e.g. varchar(100), double precision"
              value={request.proposed_details.new_data_type || ''}
              onChange={(e) =>
                onChangeRequest({
                  ...request,
                  proposed_details: {
                    ...request.proposed_details,
                    new_data_type: e.target.value,
                  },
                })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors font-mono"
            />
            <datalist id={typeListId}>
              {COMMON_POSTGRES_TYPES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
        )}
      </div>

      {/* Unsupported View Operation Notice */}
      {isSelectedView && (
        <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="font-semibold text-amber-900">Unsupported Operation on View</h4>
            <p className="text-xs text-amber-700 leading-relaxed">
              Asset <code className="font-semibold">{request.target_asset_name}</code> is a database <strong>VIEW</strong>.
              PostgreSQL views cannot be modified with <code>ALTER TABLE</code> statements. Supported operations on views are{' '}
              <code>DROP VIEW</code> or <code>CREATE OR REPLACE VIEW</code>. Select a table to simulate table-level schema modifications.
            </p>
          </div>
        </div>
      )}

      {/* Live Generated SQL Preview */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            Generated PostgreSQL DDL Preview
          </span>
          <button
            type="button"
            onClick={handleCopySql}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
          >
            {copiedSql ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy DDL</span>
              </>
            )}
          </button>
        </div>
        <div className="relative rounded-lg bg-slate-900 p-4 font-mono text-xs text-slate-100 overflow-x-auto shadow-inner border border-slate-800">
          <pre className="whitespace-pre">{sqlPreview}</pre>
        </div>
      </div>

      {/* Validation error banner */}
      {(validationError || (!liveValidation.valid && !isSelectedView)) && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
          <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
          <span>{validationError || liveValidation.error}</span>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onReset}
          disabled={isAnalyzing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors disabled:opacity-50"
        >
          <RotateCcw className="w-4 h-4 text-slate-500" />
          Reset Form
        </button>

        <button
          type="button"
          onClick={onRunAnalysis}
          disabled={isAnalyzing || isSelectedView || !liveValidation.valid}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isAnalyzing ? (
            <>
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Analyzing Dependencies...</span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current" />
              <span>Run Impact Analysis</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
