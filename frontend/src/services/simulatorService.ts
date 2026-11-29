import type {
  AssetType,
  ColumnMetadata,
  SchemaInspectionData,
} from '../types/api';
import type {
  ImpactAnalysisCounts,
  ImpactAnalysisRequest,
  ImpactAnalysisResult,
  ImpactedAssetDetail,
  PresetScenario,
  ScoreBreakdown,
} from '../types/simulator';
import { traverseLineage, type LineageGraphEdge } from '../utils/lineageTraversal';

/**
 * Standard PostgreSQL base scores per API_CONTRACT.md Section 9.1
 */
const BASE_SCORES: Record<ImpactAnalysisRequest['change_type'], number> = {
  ADD_COLUMN: 5,
  RENAME_COLUMN: 25,
  RENAME_TABLE: 25,
  CHANGE_COLUMN_TYPE: 30,
  DROP_COLUMN: 40,
  DROP_TABLE: 50,
};

/**
 * Common PostgreSQL data type suggestions for autocomplete/convenience
 */
export const COMMON_POSTGRES_TYPES = [
  'integer',
  'bigint',
  'varchar(50)',
  'varchar(100)',
  'varchar(255)',
  'text',
  'boolean',
  'numeric(10,2)',
  'numeric(12,2)',
  'double precision',
  'timestamptz',
  'date',
  'jsonb',
  'uuid',
] as const;

/**
 * Pre-configured realistic change scenarios for rapid exploration & evaluation
 */
export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'drop-pk',
    title: 'Drop Primary Key (Critical)',
    description: 'Drop customers.customer_id — breaks foreign keys and dependent reporting views.',
    target_asset_name: 'customers',
    target_column_name: 'customer_id',
    change_type: 'DROP_COLUMN',
    proposed_details: {},
    expectedRisk: 'HIGH',
  },
  {
    id: 'drop-table',
    title: 'Drop Orders Table (High)',
    description: 'Drop orders table — cascades to order_items, payments, and order_summary view.',
    target_asset_name: 'orders',
    change_type: 'DROP_TABLE',
    proposed_details: {},
    expectedRisk: 'HIGH',
  },
  {
    id: 'change-type',
    title: 'Migrate Column Type (Medium)',
    description: 'Change products.unit_price to double precision.',
    target_asset_name: 'products',
    target_column_name: 'unit_price',
    change_type: 'CHANGE_COLUMN_TYPE',
    proposed_details: {
      new_data_type: 'double precision',
    },
    expectedRisk: 'MEDIUM',
  },
  {
    id: 'rename-column',
    title: 'Rename Column (Medium)',
    description: 'Rename customers.email to contact_email — breaks queries and view schemas.',
    target_asset_name: 'customers',
    target_column_name: 'email',
    change_type: 'RENAME_COLUMN',
    proposed_details: {
      new_name: 'contact_email',
    },
    expectedRisk: 'MEDIUM',
  },
  {
    id: 'add-column',
    title: 'Add New Column (Low)',
    description: 'Add tracking_number to orders — non-breaking additive schema change.',
    target_asset_name: 'orders',
    change_type: 'ADD_COLUMN',
    proposed_details: {
      new_column_name: 'tracking_number',
      new_data_type: 'varchar(64)',
    },
    expectedRisk: 'LOW',
  },
  {
    id: 'view-unsupported',
    title: 'Modify View (Unsupported)',
    description: 'Attempt to drop column from order_summary view — illustrates unsupported view operation.',
    target_asset_name: 'order_summary',
    target_column_name: 'customer_name',
    change_type: 'DROP_COLUMN',
    proposed_details: {},
    expectedRisk: 'HIGH',
  },
];

/**
 * Generates formatted PostgreSQL DDL preview for the requested schema change.
 */
export function generateProposedSql(
  request: ImpactAnalysisRequest,
  schemaName = 'demo_company',
): string {
  const schema = schemaName || 'demo_company';
  const asset = request.target_asset_name;
  const col = request.target_column_name;
  const { new_name, new_column_name, new_data_type } = request.proposed_details;

  switch (request.change_type) {
    case 'ADD_COLUMN': {
      const colName = new_column_name?.trim() || 'new_column';
      const colType = new_data_type?.trim() || 'varchar(255)';
      return `ALTER TABLE "${schema}"."${asset}"\n  ADD COLUMN "${colName}" ${colType};`;
    }

    case 'DROP_COLUMN': {
      const colName = col || 'column_name';
      return `ALTER TABLE "${schema}"."${asset}"\n  DROP COLUMN "${colName}";`;
    }

    case 'RENAME_COLUMN': {
      const oldCol = col || 'column_name';
      const newCol = new_name?.trim() || 'new_column_name';
      return `ALTER TABLE "${schema}"."${asset}"\n  RENAME COLUMN "${oldCol}" TO "${newCol}";`;
    }

    case 'CHANGE_COLUMN_TYPE': {
      const colName = col || 'column_name';
      const newType = new_data_type?.trim() || 'text';
      return `ALTER TABLE "${schema}"."${asset}"\n  ALTER COLUMN "${colName}" TYPE ${newType};`;
    }

    case 'DROP_TABLE': {
      return `DROP TABLE "${schema}"."${asset}";`;
    }

    case 'RENAME_TABLE': {
      const nextName = new_name?.trim() || 'new_table_name';
      return `ALTER TABLE "${schema}"."${asset}"\n  RENAME TO "${nextName}";`;
    }

    default:
      return `-- Operation not recognized`;
  }
}

/**
 * Validates the simulation request parameters against the schema.
 */
export function validateImpactRequest(
  request: ImpactAnalysisRequest,
  schema: SchemaInspectionData,
): { valid: boolean; error?: string; isViewError?: boolean } {
  if (!request.target_asset_name) {
    return { valid: false, error: 'Please select a target database asset.' };
  }

  const table = schema.tables.find((t) => t.asset_name === request.target_asset_name);
  const view = schema.views.find((v) => v.asset_name === request.target_asset_name);

  if (!table && !view) {
    return { valid: false, error: `Asset "${request.target_asset_name}" does not exist in schema.` };
  }

  // Views cannot undergo ALTER TABLE DDL
  if (view) {
    return {
      valid: false,
      isViewError: true,
      error: `Unsupported operation: "${request.target_asset_name}" is a VIEW. PostgreSQL views cannot be altered with table DDL. Use DROP VIEW or CREATE OR REPLACE VIEW instead.`,
    };
  }

  const allColumns = table ? table.columns : [];

  switch (request.change_type) {
    case 'ADD_COLUMN': {
      const newCol = request.proposed_details.new_column_name?.trim();
      const newType = request.proposed_details.new_data_type?.trim();
      if (!newCol) {
        return { valid: false, error: 'New column name is required for ADD_COLUMN.' };
      }
      if (!newType) {
        return { valid: false, error: 'Data type is required for ADD_COLUMN.' };
      }
      if (allColumns.some((c) => c.column_name.toLowerCase() === newCol.toLowerCase())) {
        return { valid: false, error: `Column "${newCol}" already exists on table "${request.target_asset_name}".` };
      }
      break;
    }

    case 'DROP_COLUMN': {
      if (!request.target_column_name) {
        return { valid: false, error: 'Target column selection is required for DROP_COLUMN.' };
      }
      const exists = allColumns.some((c) => c.column_name === request.target_column_name);
      if (!exists) {
        return { valid: false, error: `Column "${request.target_column_name}" not found on table "${request.target_asset_name}".` };
      }
      break;
    }

    case 'RENAME_COLUMN': {
      if (!request.target_column_name) {
        return { valid: false, error: 'Target column selection is required for RENAME_COLUMN.' };
      }
      const newName = request.proposed_details.new_name?.trim();
      if (!newName) {
        return { valid: false, error: 'New column name is required for RENAME_COLUMN.' };
      }
      if (newName === request.target_column_name) {
        return { valid: false, error: 'New column name must differ from the current column name.' };
      }
      if (allColumns.some((c) => c.column_name.toLowerCase() === newName.toLowerCase())) {
        return { valid: false, error: `Column "${newName}" already exists on table "${request.target_asset_name}".` };
      }
      break;
    }

    case 'CHANGE_COLUMN_TYPE': {
      if (!request.target_column_name) {
        return { valid: false, error: 'Target column selection is required for CHANGE_COLUMN_TYPE.' };
      }
      const newType = request.proposed_details.new_data_type?.trim();
      if (!newType) {
        return { valid: false, error: 'New data type is required for CHANGE_COLUMN_TYPE.' };
      }
      const currentCol = allColumns.find((c) => c.column_name === request.target_column_name);
      if (currentCol && currentCol.data_type.toLowerCase() === newType.toLowerCase()) {
        return { valid: false, error: `Target column already has data type "${currentCol.data_type}". Choose a different data type.` };
      }
      break;
    }

    case 'DROP_TABLE': {
      // Valid table already confirmed
      break;
    }

    case 'RENAME_TABLE': {
      const nextName = request.proposed_details.new_name?.trim();
      if (!nextName) {
        return { valid: false, error: 'New table name is required for RENAME_TABLE.' };
      }
      if (nextName === request.target_asset_name) {
        return { valid: false, error: 'New table name must differ from current table name.' };
      }
      const nameConflict =
        schema.tables.some((t) => t.asset_name.toLowerCase() === nextName.toLowerCase()) ||
        schema.views.some((v) => v.asset_name.toLowerCase() === nextName.toLowerCase());
      if (nameConflict) {
        return { valid: false, error: `Asset "${nextName}" already exists in schema "${schema.schema_name}".` };
      }
      break;
    }
  }

  return { valid: true };
}

/**
 * Executes a simulated impact analysis using deterministic heuristic scoring
 * per API_CONTRACT.md Section 9 and Section 8.3 rules.
 */
export async function simulateImpactAnalysis(
  request: ImpactAnalysisRequest,
  schema: SchemaInspectionData,
): Promise<ImpactAnalysisResult> {
  // Simulate network/computation latency
  await new Promise((resolve) => setTimeout(resolve, 450));

  const validation = validateImpactRequest(request, schema);
  if (!validation.valid) {
    throw new Error(validation.error || 'Validation failed');
  }

  const table = schema.tables.find((t) => t.asset_name === request.target_asset_name);
  const targetColMeta: ColumnMetadata | undefined = table?.columns.find(
    (c) => c.column_name === request.target_column_name,
  );

  const hasPrimaryKeyOnTable = table ? table.columns.some((c) => c.is_primary_key) : false;
  const isTargetColumnPrimaryKey = targetColMeta ? targetColMeta.is_primary_key : false;

  // Build active dependency edges specific to this change type and target
  const edges: LineageGraphEdge[] = [];

  // View dependencies: views querying the target asset or chained views
  schema.view_dependencies.forEach((vd) => {
    edges.push({
      id: `view-dep-${vd.source_asset}-${vd.target_view}`,
      source: vd.source_asset,
      target: vd.target_view,
      type: 'VIEW_DEPENDENCY',
      label: 'VIEW',
    });
  });

  // Foreign keys:
  // - ADD_COLUMN: Foreign keys are not affected by adding columns.
  // - DROP_TABLE / RENAME_TABLE: All foreign keys pointing to target table are affected.
  // - DROP_COLUMN / RENAME_COLUMN / CHANGE_COLUMN_TYPE:
  //   Foreign key pointing to target table is ONLY affected if source_column === target_column_name!
  if (request.change_type !== 'ADD_COLUMN') {
    schema.foreign_keys.forEach((fk) => {
      if (
        request.change_type === 'DROP_TABLE' ||
        request.change_type === 'RENAME_TABLE'
      ) {
        edges.push({
          id: fk.constraint_name || `fk-${fk.source_table}-${fk.target_table}-${fk.source_column}`,
          source: fk.source_table,
          target: fk.target_table,
          type: 'FOREIGN_KEY',
          label: 'FK',
          sourceColumn: fk.source_column,
          targetColumn: fk.target_column,
          constraintName: fk.constraint_name,
        });
      } else {
        // Column-level change on target asset
        if (fk.source_table === request.target_asset_name) {
          if (fk.source_column === request.target_column_name) {
            edges.push({
              id: fk.constraint_name || `fk-${fk.source_table}-${fk.target_table}-${fk.source_column}`,
              source: fk.source_table,
              target: fk.target_table,
              type: 'FOREIGN_KEY',
              label: 'FK',
              sourceColumn: fk.source_column,
              targetColumn: fk.target_column,
              constraintName: fk.constraint_name,
            });
          }
        } else if (isTargetColumnPrimaryKey) {
          // If root PK was dropped, chained FKs downstream are also tracked
          edges.push({
            id: fk.constraint_name || `fk-${fk.source_table}-${fk.target_table}-${fk.source_column}`,
            source: fk.source_table,
            target: fk.target_table,
            type: 'FOREIGN_KEY',
            label: 'FK',
            sourceColumn: fk.source_column,
            targetColumn: fk.target_column,
            constraintName: fk.constraint_name,
          });
        }
      }
    });
  }

  const traversal = traverseLineage(request.target_asset_name, edges);

  // Primary key penalty calculation (+25 per spec Section 9.1)
  let pkPenalty = 0;
  if (
    request.change_type === 'DROP_TABLE' ||
    request.change_type === 'RENAME_TABLE'
  ) {
    if (hasPrimaryKeyOnTable) pkPenalty = 25;
  } else if (isTargetColumnPrimaryKey) {
    pkPenalty = 25;
  }

  // Base score
  const baseScore = BASE_SCORES[request.change_type] ?? 30;

  // Classify impacted assets
  const directImpacts: ImpactedAssetDetail[] = [];
  const indirectImpacts: ImpactedAssetDetail[] = [];

  const allDownstreamNames = [
    ...traversal.directDownstream,
    ...traversal.indirectDownstream,
  ];

  allDownstreamNames.forEach((assetName) => {
    const hopInfo = traversal.downstreamHops[assetName];
    const hopDepth = hopInfo?.hopDepth ?? 1;
    const isDirect = hopDepth === 1;

    // Check if asset is table or view
    const viewMeta = schema.views.find((v) => v.asset_name === assetName);
    const isView = Boolean(viewMeta);
    const assetType: AssetType = isView ? 'VIEW' : 'TABLE';
    const hasDirectFkOnColumn = Boolean(
      request.target_column_name &&
        schema.foreign_keys.some(
          (fk) =>
            fk.source_table === request.target_asset_name &&
            fk.target_table === assetName &&
            fk.source_column === request.target_column_name,
        ),
    );

    // Build human-readable path
    const formattedPath = hopInfo?.path
      ? hopInfo.path.map((p) => `${schema.schema_name}.${p}`).join(' -> ')
      : `${schema.schema_name}.${request.target_asset_name} -> ${schema.schema_name}.${assetName}`;

    // Determine status & reason per API_CONTRACT Section 8.3 & strict metadata verification:
    // Matching column names alone is NOT conclusive evidence for views without SQL/column-level view lineage.
    let status: 'CONFIRMED_FAILURE' | 'POTENTIAL_IMPACT' = 'POTENTIAL_IMPACT';
    let reason = '';

    if (request.change_type === 'DROP_TABLE') {
      if (assetType === 'VIEW') {
        status = isDirect ? 'CONFIRMED_FAILURE' : 'POTENTIAL_IMPACT';
        reason = isDirect
          ? `View directly queries ${schema.schema_name}.${request.target_asset_name}; PostgreSQL rejects DROP TABLE without CASCADE.`
          : `Transitively depends on ${schema.schema_name}.${hopInfo?.path?.[1] || request.target_asset_name}.`;
      } else {
        status = isDirect ? 'CONFIRMED_FAILURE' : 'POTENTIAL_IMPACT';
        reason = isDirect
          ? `Enforces foreign key constraint referencing ${schema.schema_name}.${request.target_asset_name}; dropping breaks referential integrity.`
          : `Referentially related via foreign key chain; downstream transactions and joins may be affected.`;
      }
    } else if (request.change_type === 'DROP_COLUMN') {
      if (assetType === 'VIEW') {
        status = 'POTENTIAL_IMPACT';
        reason = isDirect
          ? `View depends on ${schema.schema_name}.${request.target_asset_name} at the table level, but column-level usage of "${request.target_column_name}" cannot be conclusively verified without view SQL definition metadata.`
          : `Transitively depends on ${schema.schema_name}.${hopInfo?.path?.[1] || request.target_asset_name}.`;
      } else {
        if (isDirect && hasDirectFkOnColumn) {
          status = 'CONFIRMED_FAILURE';
          reason = `Enforces foreign key constraint referencing ${schema.schema_name}.${request.target_asset_name}.${request.target_column_name}; dropping breaks referential integrity.`;
        } else {
          status = 'POTENTIAL_IMPACT';
          reason = `Referentially related via foreign key chain; downstream transactions and joins may be affected.`;
        }
      }
    } else if (request.change_type === 'CHANGE_COLUMN_TYPE') {
      if (isTargetColumnPrimaryKey || targetColMeta?.is_foreign_key) {
        status = isDirect && hasDirectFkOnColumn ? 'CONFIRMED_FAILURE' : 'POTENTIAL_IMPACT';
        reason = isDirect && hasDirectFkOnColumn
          ? `Type change on key column "${targetColMeta?.column_name ?? request.target_column_name}" causes foreign key constraint type mismatch.`
          : `Transitive joins and reporting aggregate expressions may fail due to type coercion.`;
      } else {
        status = 'POTENTIAL_IMPACT';
        reason = isDirect && assetType === 'VIEW'
          ? `View depends on ${schema.schema_name}.${request.target_asset_name} at the table level, but column-level usage of "${request.target_column_name}" cannot be conclusively verified without view SQL definition metadata.`
          : `Downstream calculations and queries may experience implicit cast errors.`;
      }
    } else if (request.change_type === 'RENAME_TABLE' || request.change_type === 'RENAME_COLUMN') {
      status = 'POTENTIAL_IMPACT';
      reason = isDirect
        ? `PostgreSQL resolves internal OIDs, but external queries, ETL jobs, and application ORM models referencing the old identifier will break.`
        : `Transitive dependencies may reference renamed identifiers in client-side queries and reports.`;
    } else if (request.change_type === 'ADD_COLUMN') {
      status = 'POTENTIAL_IMPACT';
      reason = `Additive column change; low risk of schema drift if downstream views rely on SELECT * wildcard expansion.`;
    }

    const detail: ImpactedAssetDetail = {
      impacted_asset_name: `${schema.schema_name}.${assetName}`,
      impacted_asset_type: assetType,
      impact_scope: isDirect ? 'DIRECT' : 'INDIRECT',
      hop_depth: hopDepth,
      dependency_type: hopInfo?.dependencyType || (assetType === 'VIEW' ? 'VIEW_DEPENDENCY' : 'FOREIGN_KEY'),
      impact_status: status,
      dependency_path: formattedPath,
      reason,
    };

    if (isDirect) {
      directImpacts.push(detail);
    } else {
      indirectImpacts.push(detail);
    }
  });

  // Calculate score breakdown
  const directScore = directImpacts.length * 10;
  const indirectScore = indirectImpacts.length * 5;
  const rawTotal = baseScore + pkPenalty + directScore + indirectScore;
  const cappedScore = Math.min(100, rawTotal);

  // Risk level thresholds per Section 9.2:
  // LOW: 0-29, MEDIUM: 30-59, HIGH: 60-100
  let riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
  if (cappedScore >= 60) {
    riskLevel = 'HIGH';
  } else if (cappedScore >= 30) {
    riskLevel = 'MEDIUM';
  }

  const confirmedFailuresCount = [...directImpacts, ...indirectImpacts].filter(
    (i) => i.impact_status === 'CONFIRMED_FAILURE',
  ).length;

  const potentialImpactsCount = [...directImpacts, ...indirectImpacts].filter(
    (i) => i.impact_status === 'POTENTIAL_IMPACT',
  ).length;

  const counts: ImpactAnalysisCounts = {
    direct: directImpacts.length,
    indirect: indirectImpacts.length,
    total: directImpacts.length + indirectImpacts.length,
    confirmed_failures: confirmedFailuresCount,
    potential_impacts: potentialImpactsCount,
  };

  const scoreBreakdown: ScoreBreakdown = {
    base_score: baseScore,
    primary_key_penalty: pkPenalty,
    direct_impact_score: directScore,
    indirect_impact_score: indirectScore,
    raw_total: rawTotal,
    capped_score: cappedScore,
  };

  // Generate precautions
  const precautions: string[] = [];
  if (riskLevel === 'HIGH') {
    precautions.push('Take a full transactional database backup or storage snapshot before executing.');
    precautions.push('PostgreSQL will reject DROP operations on objects with active dependencies unless CASCADE is supplied.');
    precautions.push('Script and re-create all affected dependent view definitions following the schema modification.');
    precautions.push('Audit foreign key constraints and verify parent-child referential integrity.');
    precautions.push('Notify application and BI engineering teams of breaking schema changes.');
  } else if (riskLevel === 'MEDIUM') {
    precautions.push('Verify type casting rules and data conversion accuracy on a staging replica.');
    precautions.push('Update ORM entity mappings, migration scripts, and external analytical queries.');
    precautions.push('Execute DDL inside a single explicit transaction block (BEGIN ... COMMIT).');
    precautions.push('Review dependent views for any SELECT * column ordering dependencies.');
  } else {
    precautions.push('Additive changes are non-breaking at the PostgreSQL catalog level.');
    precautions.push('Verify column default values and nullability constraints.');
    precautions.push('Ensure application code is deployed to handle the new column before population.');
  }

  // Summary
  const colRef = request.target_column_name ? `.${request.target_column_name}` : '';
  const opLabel = request.change_type.replace(/_/g, ' ');
  const summary = `Proposed ${opLabel} on ${schema.schema_name}.${request.target_asset_name}${colRef} results in a risk score of ${cappedScore}/100 (${riskLevel} risk). ${directImpacts.length} direct and ${indirectImpacts.length} indirect downstream asset(s) were identified across the dependency graph.`;

  const generatedSql = generateProposedSql(request, schema.schema_name);

  return {
    run_id: Math.floor(Math.random() * 9000) + 1000,
    target_asset: {
      schema_name: schema.schema_name,
      asset_name: request.target_asset_name,
      asset_type: 'TABLE',
    },
    target_column: targetColMeta
      ? {
          column_name: targetColMeta.column_name,
          is_primary_key: targetColMeta.is_primary_key,
        }
      : null,
    change_type: request.change_type,
    proposed_details: request.proposed_details,
    risk_score: cappedScore,
    risk_level: riskLevel,
    score_breakdown: scoreBreakdown,
    counts,
    summary,
    direct_impacts: directImpacts,
    indirect_impacts: indirectImpacts,
    all_impacts: [...directImpacts, ...indirectImpacts],
    precautions,
    generated_sql: generatedSql,
    created_at: new Date().toISOString(),
  };
}
