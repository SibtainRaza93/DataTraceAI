import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getAssets, getAssetColumns, analyzeImpact } from '../services/api';
import { exportReportToPdf } from '../utils/pdfExport';

const COMMON_POSTGRES_TYPES = [
  'integer',
  'bigint',
  'smallint',
  'numeric(10,2)',
  'numeric(12,2)',
  'character varying(50)',
  'character varying(100)',
  'character varying(255)',
  'text',
  'boolean',
  'date',
  'timestamp with time zone',
  'uuid',
  'jsonb',
];

function getRiskPalette(level) {
  switch ((level || '').toUpperCase()) {
    case 'HIGH':
    case 'CRITICAL':
      return {
        text: 'text-rose-700',
        bg: 'bg-rose-50 text-rose-700',
        border: 'border-rose-200',
        stroke: '#e11d48',
        badge: 'bg-rose-600 text-white',
      };
    case 'MEDIUM':
      return {
        text: 'text-amber-700',
        bg: 'bg-amber-50 text-amber-700',
        border: 'border-amber-200',
        stroke: '#d97706',
        badge: 'bg-amber-500 text-white',
      };
    case 'LOW':
    default:
      return {
        text: 'text-emerald-700',
        bg: 'bg-emerald-50 text-emerald-700',
        border: 'border-emerald-200',
        stroke: '#16a34a',
        badge: 'bg-emerald-600 text-white',
      };
  }
}

function RiskGauge({ score = 0, level = 'LOW' }) {
  const palette = getRiskPalette(level);
  const clampedScore = Math.max(0, Math.min(100, Number(score) || 0));

  const radius = 64;
  const strokeWidth = 10;
  const circumference = Math.PI * radius;
  const progress = (clampedScore / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center relative">
      <svg width="150" height="90" viewBox="0 0 160 95" className="overflow-visible">
        <path
          d="M 16 85 A 64 64 0 0 1 144 85"
          fill="none"
          stroke="#f1f5f9"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <path
          d="M 16 85 A 64 64 0 0 1 144 85"
          fill="none"
          stroke={palette.stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference - progress}
          strokeLinecap="round"
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute top-[30px] flex flex-col items-center">
        <span className={`text-2xl font-bold font-mono leading-none ${palette.text}`}>
          {clampedScore}
        </span>
        <span className="text-[10px] font-mono font-medium text-slate-400 uppercase tracking-wider mt-0.5">
          Score / 100
        </span>
      </div>
      <div className="mt-1">
        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider ${palette.badge}`}>
          {level} Risk
        </span>
      </div>
    </div>
  );
}

export default function Simulator() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [assets, setAssets]               = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(true);

  const [targetAssetId, setTargetAssetId] = useState('');
  const [changeType, setChangeType]       = useState('DELETE_COLUMN');
  const [targetColumnId, setTargetColumnId] = useState('');
  const [newColumnName, setNewColumnName] = useState('');
  const [newDataType, setNewDataType]     = useState('character varying(100)');
  const [isNullable, setIsNullable]       = useState(true);
  const [defaultValue, setDefaultValue]   = useState('');
  const [rationale, setRationale]         = useState('');

  const [columns, setColumns]             = useState([]);
  const [columnsLoading, setColumnsLoading] = useState(false);

  const [simulating, setSimulating]       = useState(false);
  const [simulationResult, setSimulationResult] = useState(null);
  const [formError, setFormError]         = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    setAssetsLoading(true);
    getAssets()
      .then((data) => {
        const list = data?.assets || [];
        setAssets(list);

        const urlAssetId = searchParams.get('assetId') || searchParams.get('id');
        const matched = list.find(
          (a) => String(a.asset_id) === urlAssetId && a.asset_type === 'TABLE'
        );

        if (matched) {
          setTargetAssetId(String(matched.asset_id));
        } else {
          const firstTable = list.find((a) => a.asset_type === 'TABLE');
          if (firstTable) {
            setTargetAssetId(String(firstTable.asset_id));
          }
        }
      })
      .catch((err) => {
        setFormError(err.message || 'Failed to load assets.');
      })
      .finally(() => {
        setAssetsLoading(false);
      });
  }, [searchParams]);

  useEffect(() => {
    if (!targetAssetId) {
      setColumns([]);
      setTargetColumnId('');
      return;
    }

    setColumnsLoading(true);
    getAssetColumns(targetAssetId)
      .then((data) => {
        const cols = data?.columns || [];
        setColumns(cols);

        const urlColName = searchParams.get('column');
        if (urlColName) {
          const matchingCol = cols.find(
            (c) => c.column_name.toLowerCase() === urlColName.toLowerCase()
          );
          if (matchingCol) {
            setTargetColumnId(String(matchingCol.column_id));
            return;
          }
        }

        if (cols.length > 0) {
          setTargetColumnId(String(cols[0].column_id));
        } else {
          setTargetColumnId('');
        }
      })
      .catch(() => {
        setColumns([]);
        setTargetColumnId('');
      })
      .finally(() => {
        setColumnsLoading(false);
      });
  }, [targetAssetId, searchParams]);

  const selectedAsset = assets.find((a) => String(a.asset_id) === String(targetAssetId));
  const selectedColumn = columns.find((c) => String(c.column_id) === String(targetColumnId));

  const handleResetForm = () => {
    setChangeType('DELETE_COLUMN');
    setNewColumnName('');
    setNewDataType('character varying(100)');
    setIsNullable(true);
    setDefaultValue('');
    setRationale('');
    setFormError(null);
    setSimulationResult(null);
    if (columns.length > 0) {
      setTargetColumnId(String(columns[0].column_id));
    }
  };

  const handleRunSimulation = (e) => {
    e.preventDefault();
    setFormError(null);

    if (!targetAssetId) {
      setFormError('Please select a target database table.');
      return;
    }

    if (selectedAsset && selectedAsset.asset_type !== 'TABLE') {
      setFormError('Simulations can only be performed on base TABLE objects, not SQL views.');
      return;
    }

    const payload = {
      target_asset_id: Number(targetAssetId),
      change_type: changeType,
      rationale: rationale.trim() || undefined,
      proposed_by: 'system',
    };

    if (changeType === 'ADD_COLUMN') {
      const colName = newColumnName.trim();
      if (!colName) {
        setFormError('New column name is required for ADD_COLUMN.');
        return;
      }
      if (columns.some((c) => c.column_name.toLowerCase() === colName.toLowerCase())) {
        setFormError(`Column '${colName}' already exists on ${selectedAsset?.asset_name}.`);
        return;
      }
      if (!newDataType.trim()) {
        setFormError('Data type is required for new column.');
        return;
      }

      payload.target_column_name = colName;
      payload.proposed_details = {
        data_type: newDataType.trim(),
        is_nullable: isNullable,
        default_value: defaultValue.trim() || null,
      };
    } else {
      if (!targetColumnId) {
        setFormError(`Please select an existing column for ${changeType}.`);
        return;
      }

      payload.target_column_id = Number(targetColumnId);
      payload.proposed_details = {};

      if (changeType === 'RENAME_COLUMN') {
        const colName = newColumnName.trim();
        if (!colName) {
          setFormError('New column name is required for RENAME_COLUMN.');
          return;
        }
        if (selectedColumn && colName.toLowerCase() === selectedColumn.column_name.toLowerCase()) {
          setFormError('New column name must differ from the current column name.');
          return;
        }
        if (
          columns.some(
            (c) => c.column_id !== selectedColumn?.column_id && c.column_name.toLowerCase() === colName.toLowerCase()
          )
        ) {
          setFormError(`Column '${colName}' already exists on this table.`);
          return;
        }
        payload.proposed_details.new_column_name = colName;
      } else if (changeType === 'MODIFY_TYPE') {
        if (!newDataType.trim()) {
          setFormError('New data type is required for MODIFY_TYPE.');
          return;
        }
        if (selectedColumn && newDataType.trim().toLowerCase() === (selectedColumn.data_type || '').toLowerCase()) {
          setFormError('New data type must differ from the current column data type.');
          return;
        }
        payload.proposed_details.new_data_type = newDataType.trim();
      }
    }

    setSimulating(true);
    setSimulationResult(null);

    analyzeImpact(payload)
      .then((data) => {
        setSimulationResult(data);
      })
      .catch((err) => {
        setFormError(err.message || 'Simulation analysis failed.');
      })
      .finally(() => {
        setSimulating(false);
      });
  };

  const handleDownloadPdf = async () => {
    if (!simulationResult || !simulationResult.assessment_id) return;
    setDownloadingPdf(true);
    try {
      await exportReportToPdf(simulationResult.assessment_id);
    } catch (err) {
      setFormError(`Failed to download PDF: ${err.message}`);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="flex flex-col w-full gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Schema Change Impact Simulator
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Evaluate foreign key cascades, breaking views, and blast-radius scores before altering live schemas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-mono font-medium border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Non-Destructive Simulation (Target DB Untouched)
          </span>
        </div>
      </div>

      {/* Error alert */}
      {formError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{formError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormError(null)}
            className="text-rose-400 hover:text-rose-700 p-0.5"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Form: Configuration Card (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs flex flex-col gap-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-blue-600 text-[18px]">tune</span>
              <h2 className="text-sm font-semibold text-slate-900">
                Change Specification
              </h2>
            </div>
            <button
              type="button"
              className="text-xs text-slate-400 hover:text-slate-700 font-medium cursor-pointer"
              onClick={handleResetForm}
            >
              Reset
            </button>
          </div>

          <form onSubmit={handleRunSimulation} className="flex flex-col gap-4 text-xs">
            {/* 1. Target Asset */}
            <div className="flex flex-col gap-1.5">
              <label className="font-semibold text-slate-700 flex items-center justify-between">
                <span>Target Table</span>
                <span className="text-[10px] font-mono text-slate-400">Base tables</span>
              </label>
              <div className="relative">
                <select
                  className="w-full appearance-none bg-white text-slate-800 font-mono text-xs px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer shadow-xs"
                  value={targetAssetId}
                  onChange={(e) => setTargetAssetId(e.target.value)}
                  disabled={assetsLoading || simulating}
                >
                  {assets
                    .filter((a) => a.asset_type === 'TABLE')
                    .map((a) => (
                      <option key={a.asset_id} value={a.asset_id}>
                        {a.schema_name}.{a.asset_name} ({a.column_count || 0} cols)
                      </option>
                    ))}
                </select>
                <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-[16px]">
                  expand_more
                </span>
              </div>
            </div>

            {/* 2. Operation Type Selector */}
            <div className="flex flex-col gap-1.5">
              <label className="font-semibold text-slate-700">
                Change Operation
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-50 border border-slate-200 rounded-lg">
                {[
                  { id: 'DELETE_COLUMN', label: 'Drop Column', icon: 'delete' },
                  { id: 'RENAME_COLUMN', label: 'Rename', icon: 'drive_file_rename_outline' },
                  { id: 'MODIFY_TYPE', label: 'Modify Type', icon: 'tune' },
                  { id: 'ADD_COLUMN', label: 'Add Column', icon: 'add_circle' },
                ].map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md font-medium text-xs transition-colors cursor-pointer ${
                      changeType === op.id
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    onClick={() => setChangeType(op.id)}
                    disabled={simulating}
                  >
                    <span className="material-symbols-outlined text-[15px]">{op.icon}</span>
                    <span>{op.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Existing Column Selector (for DELETE, RENAME, MODIFY) */}
            {changeType !== 'ADD_COLUMN' && (
              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700 flex items-center justify-between">
                  <span>Target Column</span>
                  {columnsLoading && <span className="text-[10px] text-slate-400">Loading columns…</span>}
                </label>
                <div className="relative">
                  <select
                    className="w-full appearance-none bg-white text-slate-800 font-mono text-xs px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer shadow-xs"
                    value={targetColumnId}
                    onChange={(e) => setTargetColumnId(e.target.value)}
                    disabled={columnsLoading || simulating || columns.length === 0}
                  >
                    {columns.map((col) => (
                      <option key={col.column_id} value={col.column_id}>
                        {col.column_name} ({col.data_type}) {col.is_primary_key ? '★ PK' : col.is_foreign_key ? '↳ FK' : ''}
                      </option>
                    ))}
                  </select>
                  <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-[16px]">
                    expand_more
                  </span>
                </div>

                {selectedColumn && (
                  <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono text-slate-500 flex items-center justify-between">
                    <span>Type: <strong className="text-slate-800">{selectedColumn.data_type}</strong></span>
                    <span>{selectedColumn.is_nullable ? 'Nullable' : 'NOT NULL'}</span>
                  </div>
                )}
              </div>
            )}

            {/* 4. Operation-Specific Inputs */}
            {changeType === 'RENAME_COLUMN' && (
              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700">New Column Name</label>
                <input
                  type="text"
                  placeholder="e.g., customer_reference_code"
                  className="w-full bg-white text-slate-800 font-mono text-xs px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 shadow-xs"
                  value={newColumnName}
                  onChange={(e) => setNewColumnName(e.target.value)}
                  disabled={simulating}
                />
              </div>
            )}

            {changeType === 'MODIFY_TYPE' && (
              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700">New Data Type</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="e.g., character varying(150)"
                    className="flex-1 bg-white text-slate-800 font-mono text-xs px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 shadow-xs"
                    value={newDataType}
                    onChange={(e) => setNewDataType(e.target.value)}
                    disabled={simulating}
                  />
                  <select
                    className="bg-slate-50 text-slate-700 text-xs px-2 py-2 rounded-lg border border-slate-200 cursor-pointer shadow-xs"
                    onChange={(e) => e.target.value && setNewDataType(e.target.value)}
                    value=""
                  >
                    <option value="">Presets</option>
                    {COMMON_POSTGRES_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {changeType === 'ADD_COLUMN' && (
              <div className="flex flex-col gap-3 pt-2 border-t border-slate-100">
                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-slate-700">New Column Name</label>
                  <input
                    type="text"
                    placeholder="e.g., loyalty_tier"
                    className="w-full bg-white text-slate-800 font-mono text-xs px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 shadow-xs"
                    value={newColumnName}
                    onChange={(e) => setNewColumnName(e.target.value)}
                    disabled={simulating}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-slate-700">Data Type</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="e.g., character varying(50)"
                      className="flex-1 bg-white text-slate-800 font-mono text-xs px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 shadow-xs"
                      value={newDataType}
                      onChange={(e) => setNewDataType(e.target.value)}
                      disabled={simulating}
                    />
                    <select
                      className="bg-slate-50 text-slate-700 text-xs px-2 py-2 rounded-lg border border-slate-200 cursor-pointer shadow-xs"
                      onChange={(e) => e.target.value && setNewDataType(e.target.value)}
                      value=""
                    >
                      <option value="">Presets</option>
                      {COMMON_POSTGRES_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    id="col-nullable"
                    type="checkbox"
                    className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500 cursor-pointer"
                    checked={isNullable}
                    onChange={(e) => setIsNullable(e.target.checked)}
                    disabled={simulating}
                  />
                  <label htmlFor="col-nullable" className="text-slate-700 cursor-pointer select-none">
                    Nullable column (recommended for safe migrations)
                  </label>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-slate-700">Default Value (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g., 'standard' or now()"
                    className="w-full bg-white text-slate-800 font-mono text-xs px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 shadow-xs"
                    value={defaultValue}
                    onChange={(e) => setDefaultValue(e.target.value)}
                    disabled={simulating}
                  />
                </div>
              </div>
            )}

            {/* 5. Migration Note */}
            <div className="flex flex-col gap-1.5">
              <label className="font-semibold text-slate-700">
                Rationale / Note <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <textarea
                rows="2"
                placeholder="e.g., Q4 customer schema normalization"
                className="w-full bg-white text-slate-800 text-xs px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 shadow-xs resize-none"
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                disabled={simulating}
              />
            </div>

            {/* 6. Submit Button */}
            <button
              type="submit"
              disabled={simulating || assetsLoading}
              className={`w-full py-2.5 px-4 rounded-lg font-medium text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer ${
                simulating
                  ? 'bg-blue-400 text-white cursor-wait'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {simulating ? (
                <>
                  <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
                  <span>Traversing Dependency Graph…</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[16px]">play_arrow</span>
                  <span>Run Impact Simulation</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Right Pane: Results (7 cols) */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* Empty State */}
          {!simulationResult && !simulating && (
            <div className="bg-white border border-slate-200/80 rounded-xl p-10 shadow-xs flex flex-col items-center justify-center text-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <span className="material-symbols-outlined text-[26px]">science</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                Ready for Schema Simulation
              </h3>
              <p className="text-xs text-slate-500 max-w-sm">
                Select a table and operation on the left to evaluate downstream dependencies, breaking views, and risk severity scores.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full mt-4 text-left text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                  <span className="font-semibold text-slate-800 block">Non-Destructive</span>
                  <span className="text-slate-500 text-[11px]">Evaluates against metadata; zero target table writes.</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                  <span className="font-semibold text-slate-800 block">Recursive CTE</span>
                  <span className="text-slate-500 text-[11px]">Traces direct and indirect foreign key / view hops.</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                  <span className="font-semibold text-slate-800 block">Persisted Audit</span>
                  <span className="text-slate-500 text-[11px]">Every assessment is recorded with reproducible ID.</span>
                </div>
              </div>
            </div>
          )}

          {/* Loading */}
          {simulating && (
            <div className="bg-white border border-slate-200/80 rounded-xl p-12 shadow-xs flex flex-col items-center justify-center text-center gap-3 animate-pulse">
              <span className="material-symbols-outlined text-[36px] text-blue-600 animate-spin">
                progress_activity
              </span>
              <div className="text-sm font-semibold text-slate-800">
                Computing Schema Change Impact
              </div>
              <div className="text-xs text-slate-500">
                Traversing recursive lineage and evaluating weighted risk formula…
              </div>
            </div>
          )}

          {/* Result Card */}
          {simulationResult && !simulating && (
            <>
              {/* Primary Score & Summary Card */}
              <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono uppercase font-semibold text-slate-400">
                        Assessment #{simulationResult.assessment_id}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                        {simulationResult.proposed_change?.change_type}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 mt-1">
                      {simulationResult.summary}
                    </h2>
                  </div>

                  <div className="shrink-0">
                    <RiskGauge
                      score={simulationResult.risk_score}
                      level={simulationResult.risk_level}
                    />
                  </div>
                </div>

                {/* 4 Summary Stat Chips */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block font-medium">Direct Impact</span>
                    <span className="text-lg font-bold font-mono text-slate-900">{simulationResult.counts?.direct ?? 0}</span>
                    <span className="text-[10px] text-slate-500 block">1 hop distance</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block font-medium">Indirect Impact</span>
                    <span className="text-lg font-bold font-mono text-slate-900">{simulationResult.counts?.indirect ?? 0}</span>
                    <span className="text-[10px] text-slate-500 block">2+ hops cascade</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block font-medium">Total Blast Radius</span>
                    <span className="text-lg font-bold font-mono text-blue-700">{simulationResult.counts?.total ?? 0}</span>
                    <span className="text-[10px] text-slate-500 block">affected objects</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block font-medium">Max Depth</span>
                    <span className="text-lg font-bold font-mono text-slate-900">{simulationResult.max_traversal_depth ?? 0}</span>
                    <span className="text-[10px] text-slate-500 block">traversal hops</span>
                  </div>
                </div>

                {/* Formula Breakdown */}
                {simulationResult.score_breakdown && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
                    <div className="text-[11px] font-mono uppercase font-semibold text-slate-400">
                      Score Calculation Breakdown (40% Severity / 35% Criticality / 25% Breadth)
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <div className="flex justify-between text-[11px] font-mono mb-1">
                          <span className="text-slate-600">Severity</span>
                          <span className="font-bold text-blue-700">{simulationResult.score_breakdown.severity} / 100</span>
                        </div>
                        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="bg-blue-600 h-full rounded-full"
                            style={{ width: `${Math.min(100, simulationResult.score_breakdown.severity || 0)}%` }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] font-mono mb-1">
                          <span className="text-slate-600">Criticality</span>
                          <span className="font-bold text-amber-700">{simulationResult.score_breakdown.max_criticality_score} / 100</span>
                        </div>
                        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="bg-amber-500 h-full rounded-full"
                            style={{ width: `${Math.min(100, simulationResult.score_breakdown.max_criticality_score || 0)}%` }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] font-mono mb-1">
                          <span className="text-slate-600">Breadth</span>
                          <span className="font-bold text-emerald-700">{simulationResult.score_breakdown.impact_breadth_score} / 100</span>
                        </div>
                        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="bg-emerald-600 h-full rounded-full"
                            style={{ width: `${Math.min(100, simulationResult.score_breakdown.impact_breadth_score || 0)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Impacted Downstream Entities Table */}
              <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Impacted Downstream Entities ({simulationResult.impacted_assets?.length || 0})
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Structural dependencies identified via recursive DAG traversal
                    </p>
                  </div>
                </div>

                {(!simulationResult.impacted_assets || simulationResult.impacted_assets.length === 0) ? (
                  <div className="p-6 text-center text-xs text-slate-400 italic">
                    No downstream entities are structurally impacted by this change.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-500 font-mono text-[11px] uppercase tracking-wider border-b border-slate-100">
                          <th className="py-2.5 px-4 font-semibold">Asset Name</th>
                          <th className="py-2.5 px-3 font-semibold">Type</th>
                          <th className="py-2.5 px-3 font-semibold">Scope</th>
                          <th className="py-2.5 px-3 font-semibold">Distance</th>
                          <th className="py-2.5 px-4 font-semibold">Path &amp; Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {simulationResult.impacted_assets.map((item, idx) => (
                          <tr key={item.asset_id || idx} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-4 font-mono font-semibold text-blue-700">
                              {item.asset_schema_name}.{item.asset_name}
                            </td>
                            <td className="py-3 px-3">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-slate-100 text-slate-700 border border-slate-200">
                                {item.asset_type_snapshot}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                {item.impact_type}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono text-slate-500">
                              {item.hop_distance} hop{item.hop_distance === 1 ? '' : 's'}
                            </td>
                            <td className="py-3 px-4">
                              <div className="text-slate-700 text-xs">{item.impact_reason}</div>
                              {Array.isArray(item.dependency_path) && item.dependency_path.length > 0 && (
                                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                                  Path: {item.dependency_path.join(' → ')}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Recommendations Card */}
              {Array.isArray(simulationResult.recommendations) && simulationResult.recommendations.length > 0 && (
                <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-blue-600 text-[18px]">verified</span>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Migration Recommendations
                    </h3>
                  </div>
                  <ul className="flex flex-col gap-1.5 pt-1 text-xs text-slate-600">
                    {simulationResult.recommendations.map((rec, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-blue-600 font-bold">•</span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Action Footer Card */}
              <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-xs text-slate-500 font-mono text-center sm:text-left">
                  <span>Saved as Assessment #{simulationResult.assessment_id}</span>
                  {simulationResult.assessed_at && (
                    <span className="text-slate-400 ml-2">({new Date(simulationResult.assessed_at).toLocaleTimeString()})</span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={downloadingPdf}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors shadow-xs flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[16px] text-rose-600">picture_as_pdf</span>
                    <span>{downloadingPdf ? 'Exporting PDF...' : 'Download PDF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate(`/reports?id=${simulationResult.assessment_id}`)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors shadow-xs flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[16px]">description</span>
                    <span>View in History</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors shadow-xs flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[16px]">add</span>
                    <span>New Simulation</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
