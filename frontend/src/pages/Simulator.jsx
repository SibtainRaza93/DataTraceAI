import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getAssets, getAssetColumns, analyzeImpact } from '../services/api';

// ─── Helpers & Styling ────────────────────────────────────────────────────────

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
      return {
        text: 'text-error',
        bg: 'bg-error-container text-on-error-container',
        border: 'border-error/30',
        stroke: '#ba1a1a',
        badge: 'bg-error text-on-error',
      };
    case 'MEDIUM':
      return {
        text: 'text-amber-700 dark:text-amber-400',
        bg: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
        border: 'border-amber-300',
        stroke: '#d97706',
        badge: 'bg-amber-500 text-white',
      };
    case 'LOW':
    default:
      return {
        text: 'text-secondary',
        bg: 'bg-secondary/15 text-secondary',
        border: 'border-secondary/30',
        stroke: '#006b5f',
        badge: 'bg-secondary text-on-secondary',
      };
  }
}

// Semicircular SVG Risk Gauge
function RiskGauge({ score = 0, level = 'LOW' }) {
  const palette = getRiskPalette(level);
  const clampedScore = Math.max(0, Math.min(100, Number(score) || 0));

  // Gauge dimensions
  const radius = 64;
  const strokeWidth = 10;
  const circumference = Math.PI * radius; // half circle arc length
  const progress = (clampedScore / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center relative">
      <svg width="160" height="95" viewBox="0 0 160 95" className="overflow-visible">
        {/* Background track arc */}
        <path
          d="M 16 85 A 64 64 0 0 1 144 85"
          fill="none"
          stroke="#e5eeff"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {/* Progress active arc */}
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
      {/* Center text score */}
      <div className="absolute top-[32px] flex flex-col items-center">
        <span className={`font-headline-xl text-headline-xl font-bold leading-none ${palette.text}`}>
          {clampedScore}
        </span>
        <span className="text-[11px] font-semibold text-tertiary uppercase tracking-wider mt-0.5">
          Out of 100
        </span>
      </div>
      {/* Risk Level Badge */}
      <div className="mt-1">
        <span className={`px-2.5 py-0.5 rounded-full font-code-sm text-code-sm font-bold uppercase tracking-wider ${palette.badge}`}>
          {level} Risk
        </span>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function Simulator() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Assets and columns metadata
  const [assets, setAssets]               = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [columns, setColumns]             = useState([]);
  const [columnsLoading, setColumnsLoading] = useState(false);

  // Form State
  const [targetAssetId, setTargetAssetId]       = useState('');
  const [changeType, setChangeType]             = useState('DELETE_COLUMN'); // 'ADD_COLUMN' | 'DELETE_COLUMN' | 'RENAME_COLUMN' | 'MODIFY_TYPE'
  const [targetColumnId, setTargetColumnId]     = useState('');
  const [newColumnName, setNewColumnName]       = useState('');
  const [newDataType, setNewDataType]           = useState('varchar(100)');
  const [isNullable, setIsNullable]             = useState(true);
  const [defaultValue, setDefaultValue]         = useState('');
  const [rationale, setRationale]               = useState('');

  // Simulation execution & result
  const [formError, setFormError]               = useState(null);
  const [simulating, setSimulating]             = useState(false);
  const [simulationResult, setSimulationResult] = useState(null);
  const [expandedPathIdx, setExpandedPathIdx]   = useState(null);

  // ── 1. Fetch Discovered Assets List ──────────────────────────────────────────
  useEffect(() => {
    setAssetsLoading(true);
    getAssets()
      .then((data) => {
        const list = data?.assets || [];
        setAssets(list);

        // Pre-select asset from query param or first table
        const paramId = searchParams.get('assetId') || searchParams.get('id');
        const paramName = searchParams.get('asset');

        let matched = null;
        if (paramId) {
          matched = list.find((a) => String(a.asset_id) === String(paramId));
        } else if (paramName) {
          matched = list.find((a) => a.asset_name.toLowerCase() === paramName.toLowerCase());
        }

        if (matched && matched.asset_type === 'TABLE') {
          setTargetAssetId(String(matched.asset_id));
        } else {
          // Default to first table asset
          const firstTable = list.find((a) => a.asset_type === 'TABLE');
          if (firstTable) {
            setTargetAssetId(String(firstTable.asset_id));
          }
        }
      })
      .catch((err) => {
        setFormError(err.message || 'Failed to load assets for simulation.');
      })
      .finally(() => setAssetsLoading(false));
  }, [searchParams]);

  // ── 2. Fetch Columns when targetAssetId changes ──────────────────────────────
  useEffect(() => {
    if (!targetAssetId) {
      setColumns([]);
      setTargetColumnId('');
      return;
    }

    setColumnsLoading(true);
    setTargetColumnId(''); // clear stale column

    getAssetColumns(targetAssetId)
      .then((data) => {
        const colList = data?.columns || [];
        setColumns(colList);

        // Auto-select first column if available
        if (colList.length > 0) {
          setTargetColumnId(String(colList[0].column_id));
        }
      })
      .catch(() => {
        setColumns([]);
      })
      .finally(() => setColumnsLoading(false));
  }, [targetAssetId]);

  // ── Selected Asset and Column Objects ────────────────────────────────────────
  const selectedAsset = assets.find((a) => String(a.asset_id) === String(targetAssetId));
  const selectedColumn = columns.find((c) => String(c.column_id) === String(targetColumnId));

  // Reset form to defaults
  const handleResetForm = () => {
    setChangeType('DELETE_COLUMN');
    setNewColumnName('');
    setNewDataType('varchar(100)');
    setIsNullable(true);
    setDefaultValue('');
    setRationale('');
    setFormError(null);
    setSimulationResult(null);
    if (columns.length > 0) {
      setTargetColumnId(String(columns[0].column_id));
    }
  };

  // ── 3. Validate & Execute Simulation ─────────────────────────────────────────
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

    // Build payload according to operation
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
        // Scroll right side into view on small screens
        window.scrollTo({ top: 300, behavior: 'smooth' });
      })
      .catch((err) => {
        setFormError(err.message || 'Simulation analysis failed.');
      })
      .finally(() => {
        setSimulating(false);
      });
  };

  return (
    <div className="w-full px-space-xl py-space-2xl bg-background min-h-screen">
      <div className="flex flex-col w-full gap-space-xl max-w-7xl mx-auto">

        {/* ── Page Header & Safety Indicator ──────────────────────────── */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md border-b border-surface-container-high/60 pb-space-lg">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-space-xs font-code-sm text-code-sm text-primary uppercase tracking-wider">
              <span className="material-symbols-outlined text-[16px]">bolt</span>
              <span>Predictive Impact Engine</span>
            </div>
            <h1 className="font-headline-xl text-headline-xl text-on-surface font-bold tracking-tight">
              Schema Change Simulator
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant max-w-2xl">
              Understand downstream dependencies, foreign key constraints, and potential risks before modifying your database.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-space-sm self-start md:self-auto">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary/10 text-secondary font-medium text-xs border border-secondary/20 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
              Non-Destructive Simulation (Target DB Untouched)
            </span>
          </div>
        </div>

        {/* ── Error Banner ─────────────────────────────────────────────── */}
        {formError && (
          <div className="bg-error-container rounded-xl p-space-md flex items-start gap-space-sm text-on-error-container shadow-sm border border-error/20">
            <span className="material-symbols-outlined text-[20px] shrink-0 mt-0.5">error</span>
            <div className="flex-1 text-body-md">{formError}</div>
            <button
              className="text-on-error-container hover:opacity-70 transition-opacity"
              onClick={() => setFormError(null)}
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        )}

        {/* ── Main Two-Column Layout ───────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-xl items-start">

          {/* ── Left Column: Configuration Form (5 cols) ──────────────── */}
          <div className="lg:col-span-5 xl:col-span-4 bg-surface-container-lowest rounded-xl p-space-xl shadow-sm border border-surface-container-high/60 flex flex-col gap-space-md">
            <div className="flex items-center justify-between border-b border-surface-container-high/50 pb-space-sm">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[20px]">tune</span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                  Change Configuration
                </h2>
              </div>
              <button
                type="button"
                className="text-tertiary hover:text-on-surface font-label-sm text-label-sm transition-colors"
                onClick={handleResetForm}
              >
                Reset
              </button>
            </div>

            <form onSubmit={handleRunSimulation} className="flex flex-col gap-space-md">

              {/* 1. Target Asset Dropdown */}
              <div className="flex flex-col gap-1">
                <label className="font-label-md text-label-md text-on-surface font-semibold flex items-center justify-between">
                  <span>Target Table</span>
                  <span className="text-[11px] font-normal text-tertiary">Base tables only</span>
                </label>
                <div className="relative">
                  <select
                    className="w-full appearance-none bg-surface-container-low text-on-surface font-code-sm text-code-sm px-3 py-2 rounded-lg border border-surface-container-high focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-all cursor-pointer"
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
                  <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-tertiary pointer-events-none text-[18px]">
                    expand_more
                  </span>
                </div>
              </div>

              {/* 2. Change Operation Selector */}
              <div className="flex flex-col gap-1.5">
                <label className="font-label-md text-label-md text-on-surface font-semibold">
                  Change Operation
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-container-low rounded-lg">
                  {[
                    { id: 'DELETE_COLUMN', label: 'Drop Column', icon: 'delete' },
                    { id: 'RENAME_COLUMN', label: 'Rename', icon: 'drive_file_rename_outline' },
                    { id: 'MODIFY_TYPE', label: 'Modify Type', icon: 'tune' },
                    { id: 'ADD_COLUMN', label: 'Add Column', icon: 'add_circle' },
                  ].map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md font-label-sm text-label-sm transition-all
                        ${changeType === op.id
                          ? 'bg-primary text-on-primary font-semibold shadow-sm'
                          : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                        }
                      `}
                      onClick={() => setChangeType(op.id)}
                      disabled={simulating}
                    >
                      <span className="material-symbols-outlined text-[15px]">{op.icon}</span>
                      <span>{op.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Existing Column Dropdown (for DELETE, RENAME, MODIFY_TYPE) */}
              {changeType !== 'ADD_COLUMN' && (
                <div className="flex flex-col gap-1">
                  <label className="font-label-md text-label-md text-on-surface font-semibold flex items-center justify-between">
                    <span>Target Column</span>
                    {columnsLoading && <span className="text-[11px] text-tertiary">Loading columns…</span>}
                  </label>
                  <div className="relative">
                    <select
                      className="w-full appearance-none bg-surface-container-low text-on-surface font-code-sm text-code-sm px-3 py-2 rounded-lg border border-surface-container-high focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-all cursor-pointer"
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
                    <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-tertiary pointer-events-none text-[18px]">
                      expand_more
                    </span>
                  </div>

                  {/* Active Column Info Badge */}
                  {selectedColumn && (
                    <div className="mt-1 px-2.5 py-1.5 bg-surface-container-low rounded text-[11px] font-code-sm text-tertiary flex items-center justify-between">
                      <span>Type: <strong className="text-on-surface">{selectedColumn.data_type}</strong></span>
                      <span>{selectedColumn.is_nullable ? 'NULL' : 'NOT NULL'}</span>
                    </div>
                  )}
                </div>
              )}

              {/* 4. Conditional Fields per Operation */}

              {/* A. RENAME_COLUMN */}
              {changeType === 'RENAME_COLUMN' && (
                <div className="flex flex-col gap-1">
                  <label className="font-label-md text-label-md text-on-surface font-semibold">
                    New Column Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., customer_reference_id"
                    className="w-full bg-surface-container-low text-on-surface font-code-sm text-code-sm px-3 py-2 rounded-lg border border-surface-container-high focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-all"
                    value={newColumnName}
                    onChange={(e) => setNewColumnName(e.target.value)}
                    disabled={simulating}
                  />
                </div>
              )}

              {/* B. MODIFY_TYPE */}
              {changeType === 'MODIFY_TYPE' && (
                <div className="flex flex-col gap-1">
                  <label className="font-label-md text-label-md text-on-surface font-semibold">
                    New Data Type
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="e.g., varchar(150)"
                      className="flex-1 bg-surface-container-low text-on-surface font-code-sm text-code-sm px-3 py-2 rounded-lg border border-surface-container-high focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-all"
                      value={newDataType}
                      onChange={(e) => setNewDataType(e.target.value)}
                      disabled={simulating}
                    />
                    <select
                      className="appearance-none bg-surface-container-low text-on-surface text-xs px-2 py-2 rounded-lg border border-surface-container-high cursor-pointer"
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

              {/* C. ADD_COLUMN */}
              {changeType === 'ADD_COLUMN' && (
                <div className="flex flex-col gap-space-sm pt-1 border-t border-surface-container-high/40">
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md text-on-surface font-semibold">
                      New Column Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., loyalty_tier"
                      className="w-full bg-surface-container-low text-on-surface font-code-sm text-code-sm px-3 py-2 rounded-lg border border-surface-container-high focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-all"
                      value={newColumnName}
                      onChange={(e) => setNewColumnName(e.target.value)}
                      disabled={simulating}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md text-on-surface font-semibold">
                      Data Type
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="e.g., varchar(50)"
                        className="flex-1 bg-surface-container-low text-on-surface font-code-sm text-code-sm px-3 py-2 rounded-lg border border-surface-container-high focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-all"
                        value={newDataType}
                        onChange={(e) => setNewDataType(e.target.value)}
                        disabled={simulating}
                      />
                      <select
                        className="appearance-none bg-surface-container-low text-on-surface text-xs px-2 py-2 rounded-lg border border-surface-container-high cursor-pointer"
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

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      id="col-nullable"
                      type="checkbox"
                      className="w-4 h-4 rounded text-primary border-surface-container-high focus:ring-primary cursor-pointer"
                      checked={isNullable}
                      onChange={(e) => setIsNullable(e.target.checked)}
                      disabled={simulating}
                    />
                    <label htmlFor="col-nullable" className="font-body-sm text-body-sm text-on-surface cursor-pointer select-none">
                      Nullable (recommended for safe migrations)
                    </label>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md text-on-surface font-medium flex items-center justify-between">
                      <span>Default Value (Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., 'standard' or now()"
                      className="w-full bg-surface-container-low text-on-surface font-code-sm text-code-sm px-3 py-2 rounded-lg border border-surface-container-high focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-all"
                      value={defaultValue}
                      onChange={(e) => setDefaultValue(e.target.value)}
                      disabled={simulating}
                    />
                  </div>
                </div>
              )}

              {/* 5. Optional Rationale */}
              <div className="flex flex-col gap-1">
                <label className="font-label-md text-label-md text-on-surface font-medium">
                  Rationale / Migration Note <span className="text-tertiary text-xs">(Optional)</span>
                </label>
                <textarea
                  rows="2"
                  placeholder="e.g., Phase 2 customer schema refactor"
                  className="w-full bg-surface-container-low text-on-surface font-body-sm text-body-sm px-3 py-2 rounded-lg border border-surface-container-high focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-all resize-none"
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  disabled={simulating}
                />
              </div>

              {/* 6. Action Submit Button */}
              <div className="pt-2 flex flex-col gap-2">
                <button
                  type="submit"
                  disabled={simulating || assetsLoading}
                  className={`w-full py-2.5 px-4 rounded-lg font-label-md text-label-md font-semibold flex items-center justify-center gap-2 shadow-md transition-all
                    ${simulating
                      ? 'bg-primary/70 text-on-primary cursor-wait'
                      : 'bg-primary hover:bg-primary-container text-on-primary'
                    }
                  `}
                >
                  {simulating ? (
                    <>
                      <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
                      <span>Traversing Dependencies…</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                      <span>Run Simulation</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* ── Right Column: Risk Assessment Results (7 cols) ─────────── */}
          <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-space-lg">

            {/* State A: Before Simulation / Empty State */}
            {!simulationResult && !simulating && (
              <div className="bg-surface-container-lowest rounded-xl p-space-2xl shadow-sm border border-surface-container-high/60 flex flex-col items-center justify-center text-center gap-space-md py-16">
                <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shadow-inner">
                  <span className="material-symbols-outlined text-[36px]">science</span>
                </div>
                <div className="max-w-md">
                  <h3 className="font-headline-md text-headline-md text-on-surface font-semibold">
                    Ready to Simulate Schema Changes
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant mt-1.5">
                    Configure a proposed table or column alteration on the left and run the simulation to preview downstream foreign keys, views, and risk impact.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-xl mt-4 text-left">
                  <div className="p-3 rounded-lg bg-surface-container-low border border-surface-container-high/40 flex flex-col gap-1">
                    <span className="material-symbols-outlined text-secondary text-[20px]">shield</span>
                    <span className="font-label-sm text-label-sm font-semibold text-on-surface">100% Non-Destructive</span>
                    <span className="text-[11px] text-tertiary">Zero DDL executed on live database.</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-low border border-surface-container-high/40 flex flex-col gap-1">
                    <span className="material-symbols-outlined text-primary text-[20px]">account_tree</span>
                    <span className="font-label-sm text-label-sm font-semibold text-on-surface">Transitive CTE</span>
                    <span className="text-[11px] text-tertiary">Traces all direct and indirect hops.</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-low border border-surface-container-high/40 flex flex-col gap-1">
                    <span className="material-symbols-outlined text-tertiary text-[20px]">calculate</span>
                    <span className="font-label-sm text-label-sm font-semibold text-on-surface">Deterministic Score</span>
                    <span className="text-[11px] text-tertiary">Weighted formula: 40/35/25 model.</span>
                  </div>
                </div>
              </div>
            )}

            {/* State B: Loading state */}
            {simulating && (
              <div className="bg-surface-container-lowest rounded-xl p-space-2xl shadow-sm border border-surface-container-high/60 flex flex-col items-center justify-center text-center gap-space-md py-20 animate-pulse">
                <span className="material-symbols-outlined text-[48px] text-primary animate-spin">
                  progress_activity
                </span>
                <div>
                  <h3 className="font-headline-md text-headline-md text-on-surface font-semibold">
                    Analyzing Schema Impact
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                    Recursively traversing dependency graph and calculating weighted risk…
                  </p>
                </div>
              </div>
            )}

            {/* State C: Assessment Results */}
            {simulationResult && !simulating && (
              <>
                {/* 1. Primary Risk Card with Gauge */}
                <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm border border-surface-container-high/60 flex flex-col gap-space-lg">
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-space-md border-b border-surface-container-high/40 pb-space-md">
                    <div className="flex flex-col gap-1 text-center sm:text-left">
                      <div className="flex items-center gap-2 justify-center sm:justify-start">
                        <span className="font-label-sm text-label-sm text-tertiary uppercase tracking-wider font-semibold">
                          Simulation Result
                        </span>
                        <span className="px-2 py-0.5 rounded font-code-sm text-code-sm bg-primary/10 text-primary font-bold">
                          {simulationResult.proposed_change?.change_type}
                        </span>
                      </div>
                      <h2 className="font-headline-md text-headline-md text-on-surface font-bold">
                        {simulationResult.summary}
                      </h2>
                    </div>

                    {/* Circular/Semicircular Risk Gauge */}
                    <div className="shrink-0">
                      <RiskGauge
                        score={simulationResult.risk_score}
                        level={simulationResult.risk_level}
                      />
                    </div>
                  </div>

                  {/* 4 Summary Stat Micro-Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-space-sm">
                    <div className="bg-surface-container-low p-space-sm rounded-lg flex flex-col gap-0.5">
                      <span className="text-[11px] font-label-sm text-tertiary uppercase font-semibold">
                        Direct Impacts
                      </span>
                      <span className="font-headline-sm text-headline-sm font-bold text-on-surface">
                        {simulationResult.counts?.direct ?? 0}
                      </span>
                      <span className="text-[10px] text-tertiary">1 hop away</span>
                    </div>

                    <div className="bg-surface-container-low p-space-sm rounded-lg flex flex-col gap-0.5">
                      <span className="text-[11px] font-label-sm text-tertiary uppercase font-semibold">
                        Indirect Impacts
                      </span>
                      <span className="font-headline-sm text-headline-sm font-bold text-on-surface">
                        {simulationResult.counts?.indirect ?? 0}
                      </span>
                      <span className="text-[10px] text-tertiary">2+ hops away</span>
                    </div>

                    <div className="bg-surface-container-low p-space-sm rounded-lg flex flex-col gap-0.5">
                      <span className="text-[11px] font-label-sm text-tertiary uppercase font-semibold">
                        Total Affected
                      </span>
                      <span className="font-headline-sm text-headline-sm font-bold text-primary">
                        {simulationResult.counts?.total ?? 0}
                      </span>
                      <span className="text-[10px] text-tertiary">downstream assets</span>
                    </div>

                    <div className="bg-surface-container-low p-space-sm rounded-lg flex flex-col gap-0.5">
                      <span className="text-[11px] font-label-sm text-tertiary uppercase font-semibold">
                        Max Depth
                      </span>
                      <span className="font-headline-sm text-headline-sm font-bold text-on-surface">
                        {simulationResult.max_traversal_depth ?? 0}
                      </span>
                      <span className="text-[10px] text-tertiary">propagation hops</span>
                    </div>
                  </div>

                  {/* Score Breakdown Progress Bars */}
                  {simulationResult.score_breakdown && (
                    <div className="flex flex-col gap-space-sm pt-space-xs border-t border-surface-container-high/40">
                      <div className="flex items-center justify-between">
                        <span className="font-label-sm text-label-sm text-tertiary uppercase tracking-wider font-semibold">
                          Risk Score Formula Breakdown
                        </span>
                        <span className="text-[11px] text-tertiary">
                          Rule-based weighted formula (40% Severity + 35% Criticality + 25% Breadth)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-md">
                        {/* 1. Severity */}
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-on-surface font-medium">Change Severity (40%)</span>
                            <span className="font-code-sm font-bold text-primary">
                              {simulationResult.score_breakdown.severity} / 100
                            </span>
                          </div>
                          <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-primary h-full rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, simulationResult.score_breakdown.severity || 0)}%` }}
                            />
                          </div>
                        </div>

                        {/* 2. Criticality */}
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-on-surface font-medium">
                              Asset Criticality (35%)
                            </span>
                            <span className="font-code-sm font-bold text-on-surface">
                              {simulationResult.score_breakdown.max_criticality_score} / 100
                            </span>
                          </div>
                          <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-amber-500 h-full rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, simulationResult.score_breakdown.max_criticality_score || 0)}%` }}
                            />
                          </div>
                        </div>

                        {/* 3. Breadth */}
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-on-surface font-medium">Dependency Breadth (25%)</span>
                            <span className="font-code-sm font-bold text-secondary">
                              {simulationResult.score_breakdown.impact_breadth_score} / 100
                            </span>
                          </div>
                          <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-secondary h-full rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, simulationResult.score_breakdown.impact_breadth_score || 0)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Impacted Downstream Assets Table */}
                <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm border border-surface-container-high/60 flex flex-col gap-space-md">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div>
                      <h3 className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                        Impacted Downstream Entities
                      </h3>
                      <p className="font-body-sm text-body-sm text-tertiary">
                        Asset-level structural dependency analysis identifies potential propagation pathways. Actual query failures depend on application SQL usage.
                      </p>
                    </div>
                    <span className="font-code-sm text-code-sm px-2 py-0.5 rounded bg-surface-container text-tertiary">
                      {simulationResult.impacted_assets?.length || 0} entities detected
                    </span>
                  </div>

                  {!simulationResult.impacted_assets || simulationResult.impacted_assets.length === 0 ? (
                    <div className="p-space-lg text-center bg-surface-container-low/50 rounded-lg text-body-sm text-tertiary italic">
                      No downstream entities are impacted by this proposed schema change.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-surface-container-high/40">
                      <table className="w-full text-left font-body-sm text-body-sm border-collapse">
                        <thead>
                          <tr className="bg-surface-container-low text-tertiary font-label-sm text-label-sm uppercase tracking-wider">
                            <th className="py-2.5 px-3 font-semibold">Asset Name</th>
                            <th className="py-2.5 px-3 font-semibold">Type</th>
                            <th className="py-2.5 px-3 font-semibold">Impact Type</th>
                            <th className="py-2.5 px-3 font-semibold">Distance</th>
                            <th className="py-2.5 px-3 font-semibold">Dependency Path</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container-high/30 text-on-surface">
                          {simulationResult.impacted_assets.map((item, idx) => {
                            const isDirect = item.impact_type === 'DIRECT';
                            const isView = item.asset_type_snapshot === 'VIEW';
                            const isExpanded = expandedPathIdx === idx;

                            return (
                              <tr key={item.asset_id || idx} className="hover:bg-surface-container-low/50 transition-colors">
                                {/* Name */}
                                <td className="py-2.5 px-3 font-code-md text-code-md font-semibold text-primary">
                                  {item.asset_schema_name}.{item.asset_name}
                                </td>
                                {/* Type */}
                                <td className="py-2.5 px-3">
                                  <span className={`px-1.5 py-0.5 rounded font-code-sm text-code-sm font-semibold ${isView ? 'bg-secondary/15 text-secondary' : 'bg-surface-container text-tertiary'}`}>
                                    {item.asset_type_snapshot}
                                  </span>
                                </td>
                                {/* Impact Type */}
                                <td className="py-2.5 px-3">
                                  <span className={`px-2 py-0.5 rounded font-code-sm text-code-sm font-bold ${isDirect ? 'bg-primary-fixed text-primary' : 'bg-surface-container-high text-tertiary'}`}>
                                    {item.impact_type}
                                  </span>
                                </td>
                                {/* Distance */}
                                <td className="py-2.5 px-3 font-code-sm text-code-sm text-tertiary">
                                  {item.hop_distance} {item.hop_distance === 1 ? 'hop' : 'hops'}
                                </td>
                                {/* Path & Reason */}
                                <td className="py-2.5 px-3">
                                  <div className="flex flex-col gap-1">
                                    <div className="text-[12px] text-on-surface-variant">
                                      {item.impact_reason}
                                    </div>
                                    {Array.isArray(item.dependency_path) && item.dependency_path.length > 0 && (
                                      <div className="flex items-center gap-1 font-code-sm text-code-sm text-tertiary flex-wrap">
                                        <span className="text-[10px] uppercase font-bold text-outline">Path:</span>
                                        {item.dependency_path.map((node, nidx) => (
                                          <span key={nidx} className="flex items-center gap-1">
                                            {nidx > 0 && <span className="text-outline">→</span>}
                                            <span className="bg-surface-container-low px-1.5 py-0.5 rounded text-on-surface">
                                              {node}
                                            </span>
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 3. Recommendations Card */}
                {Array.isArray(simulationResult.recommendations) && simulationResult.recommendations.length > 0 && (
                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm border border-surface-container-high/60 flex flex-col gap-space-sm">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary text-[20px]">assignment_turned_in</span>
                      <h3 className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                        Migration Recommendations
                      </h3>
                    </div>
                    <ul className="flex flex-col gap-2 pt-1 font-body-sm text-body-sm text-on-surface-variant">
                      {simulationResult.recommendations.map((rec, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="material-symbols-outlined text-[16px] text-primary shrink-0 mt-0.5">
                            arrow_right
                          </span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* 4. Saved Assessment Metadata Footer & Actions */}
                <div className="bg-surface-container-low rounded-xl p-space-md flex flex-col sm:flex-row items-center justify-between gap-space-md border border-surface-container-high/50">
                  <div className="flex flex-col gap-0.5 text-center sm:text-left">
                    <span className="font-label-sm text-label-sm text-tertiary uppercase font-semibold">
                      Persisted Audit Assessment
                    </span>
                    <span className="font-code-sm text-code-sm text-on-surface font-semibold">
                      Assessment #{simulationResult.assessment_id} (Change #{simulationResult.change_id})
                    </span>
                    {simulationResult.assessed_at && (
                      <span className="text-[11px] text-tertiary">
                        Recorded: {new Date(simulationResult.assessed_at).toLocaleString()}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-space-sm flex-wrap">
                    <button
                      className="px-space-md py-space-xs rounded bg-surface-container-lowest hover:bg-surface-container text-on-surface font-label-md text-label-md transition-colors shadow-sm border border-surface-container-high"
                      onClick={() => navigate(`/reports?id=${simulationResult.assessment_id}`)}
                    >
                      <span className="material-symbols-outlined text-[16px] mr-1 inline-block align-middle">description</span>
                      <span>View Saved Report</span>
                    </button>
                    <button
                      className="px-space-md py-space-xs rounded bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md transition-all shadow-sm"
                      onClick={handleResetForm}
                    >
                      <span className="material-symbols-outlined text-[16px] mr-1 inline-block align-middle">add</span>
                      <span>Run Another Simulation</span>
                    </button>
                  </div>
                </div>
              </>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
