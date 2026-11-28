/**
 * Impact Analyzer Service
 *
 * Simulates column-level schema changes against persisted metadata in datatrace_db
 * using a cycle-safe, parameterized PostgreSQL recursive CTE over asset_dependencies.
 *
 * Supported change types (from DATABASE_SPEC.md):
 *   - ADD_COLUMN
 *   - DELETE_COLUMN
 *   - RENAME_COLUMN
 *   - MODIFY_TYPE
 *
 * Never modifies ecommerce_db. Persists simulation results atomically via withTransaction.
 */

const { appPool, withTransaction } = require("../config/db");
const { AppError } = require("../middleware/errorHandler");
const {
    parsePositiveInteger,
    assertNonEmptyString,
    assertEnumValue
} = require("../middleware/validation");
const { calculateRiskAssessment } = require("./riskEngine");

const SUPPORTED_CHANGE_TYPES = [
    "ADD_COLUMN",
    "DELETE_COLUMN",
    "RENAME_COLUMN",
    "MODIFY_TYPE"
];

/**
 * Builds a clear, asset-level potential-impact reason distinguishing
 * FOREIGN_KEY, VIEW_REFERENCE, and MANUAL dependencies.
 */
function buildImpactReason(row, targetAsset) {
    const targetQualified = `${targetAsset.schema_name}.${targetAsset.asset_name}`;
    const impactedQualified = `${row.asset_schema_name}.${row.asset_name}`;
    const hop = Number(row.hop_distance);
    const depType = row.via_dependency_type;
    const constraintSuffix = row.via_constraint_name ? ` (${row.via_constraint_name})` : "";

    if (hop === 1) {
        if (depType === "FOREIGN_KEY") {
            return `Potential direct structural impact: ${impactedQualified} has a FOREIGN_KEY dependency${constraintSuffix} on ${targetQualified}.`;
        }
        if (depType === "VIEW_REFERENCE") {
            return `Potential direct view impact: ${impactedQualified} has a VIEW_REFERENCE dependency on ${targetQualified} and may require view SQL review.`;
        }
        return `Potential direct dependency: ${impactedQualified} has a MANUAL dependency on ${targetQualified}.`;
    }

    const prevQualified =
        Array.isArray(row.dependency_path) && row.dependency_path.length >= 2
            ? row.dependency_path[row.dependency_path.length - 2]
            : targetQualified;

    if (depType === "FOREIGN_KEY") {
        return `Potential indirect structural impact (hop ${hop}): ${impactedQualified} transitively depends on ${targetQualified} via FOREIGN_KEY${constraintSuffix} from ${prevQualified}.`;
    }
    if (depType === "VIEW_REFERENCE") {
        return `Potential indirect view impact (hop ${hop}): ${impactedQualified} transitively depends on ${targetQualified} via VIEW_REFERENCE from ${prevQualified}.`;
    }
    return `Potential indirect dependency (hop ${hop}): ${impactedQualified} transitively depends on ${targetQualified} via MANUAL link from ${prevQualified}.`;
}

/**
 * Validates the simulation payload against active metadata in datatrace_db.
 */
async function validateSimulationInput(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new AppError(400, "VALIDATION_ERROR", "Request payload must be a JSON object");
    }

    const targetAssetId = parsePositiveInteger(payload.target_asset_id, "target_asset_id");
    const changeType = assertEnumValue(
        payload.change_type,
        SUPPORTED_CHANGE_TYPES,
        "change_type"
    );

    const detailsInput =
        payload.proposed_details && typeof payload.proposed_details === "object" && !Array.isArray(payload.proposed_details)
            ? payload.proposed_details
            : payload.change_details && typeof payload.change_details === "object" && !Array.isArray(payload.change_details)
                ? payload.change_details
                : {};

    // Fetch active target asset + source_name snapshot
    const assetResult = await appPool.query(
        `
        SELECT
            da.asset_id,
            da.source_id,
            ds.source_name,
            da.schema_name,
            da.asset_name,
            da.asset_type,
            da.criticality
        FROM public.data_assets da
        JOIN public.data_sources ds
          ON ds.source_id = da.source_id
        WHERE da.asset_id = $1
          AND da.is_active = TRUE
        `,
        [targetAssetId]
    );

    if (assetResult.rows.length === 0) {
        throw new AppError(
            404,
            "ASSET_NOT_FOUND",
            `Active asset with id ${targetAssetId} not found`
        );
    }

    const targetAsset = assetResult.rows[0];

    if (targetAsset.asset_type !== "TABLE") {
        throw new AppError(
            422,
            "UNSUPPORTED_OPERATION_ON_VIEW",
            `Schema change simulation is only supported on TABLE assets (asset '${targetAsset.asset_name}' is a ${targetAsset.asset_type})`
        );
    }

    // Fetch active columns of the target asset for validation
    const colsResult = await appPool.query(
        `
        SELECT
            column_id,
            column_name,
            data_type,
            is_nullable,
            is_primary_key,
            is_unique,
            is_foreign_key
        FROM public.asset_columns
        WHERE asset_id = $1
          AND is_active = TRUE
        ORDER BY ordinal_position ASC
        `,
        [targetAssetId]
    );
    const activeColumns = colsResult.rows;

    let targetColumn = null;
    let targetColumnId = null;
    let targetColumnName = null;
    let normalizedChangeDetails = {};

    if (changeType === "ADD_COLUMN") {
        if (payload.target_column_id !== undefined && payload.target_column_id !== null) {
            throw new AppError(
                400,
                "VALIDATION_ERROR",
                "target_column_id must be null or omitted for ADD_COLUMN"
            );
        }

        const proposedName = assertNonEmptyString(
            payload.target_column_name ??
                detailsInput.new_column_name ??
                detailsInput.column_name,
            "target_column_name"
        );

        const collision = activeColumns.find(
            (c) => c.column_name.toLowerCase() === proposedName.toLowerCase()
        );
        if (collision) {
            throw new AppError(
                400,
                "VALIDATION_ERROR",
                `Column '${proposedName}' already exists on ${targetAsset.schema_name}.${targetAsset.asset_name}`
            );
        }

        const dataType = assertNonEmptyString(
            detailsInput.new_data_type ?? detailsInput.data_type,
            "data_type"
        );
        const isNullable =
            typeof detailsInput.is_nullable === "boolean" ? detailsInput.is_nullable : true;
        const defaultValue = detailsInput.default_value ?? null;

        targetColumnName = proposedName;
        normalizedChangeDetails = {
            data_type: dataType,
            is_nullable: isNullable,
            default_value: defaultValue
        };
    } else {
        targetColumnId = parsePositiveInteger(payload.target_column_id, "target_column_id");
        targetColumn = activeColumns.find((c) => c.column_id === targetColumnId) || null;

        if (!targetColumn) {
            throw new AppError(
                404,
                "COLUMN_NOT_FOUND",
                `Active column with id ${targetColumnId} not found on asset ${targetAssetId}`
            );
        }

        targetColumnName = targetColumn.column_name;

        if (changeType === "DELETE_COLUMN") {
            normalizedChangeDetails = {
                previous_data_type: targetColumn.data_type,
                is_nullable: targetColumn.is_nullable
            };
        } else if (changeType === "RENAME_COLUMN") {
            const newColumnName = assertNonEmptyString(
                detailsInput.new_column_name ?? detailsInput.new_name,
                "new_column_name"
            );
            if (newColumnName.toLowerCase() === targetColumn.column_name.toLowerCase()) {
                throw new AppError(
                    400,
                    "VALIDATION_ERROR",
                    "new_column_name must differ from the current column name"
                );
            }
            const collision = activeColumns.find(
                (c) =>
                    c.column_id !== targetColumn.column_id &&
                    c.column_name.toLowerCase() === newColumnName.toLowerCase()
            );
            if (collision) {
                throw new AppError(
                    400,
                    "VALIDATION_ERROR",
                    `Column '${newColumnName}' already exists on ${targetAsset.schema_name}.${targetAsset.asset_name}`
                );
            }
            normalizedChangeDetails = {
                new_column_name: newColumnName
            };
        } else if (changeType === "MODIFY_TYPE") {
            const newDataType = assertNonEmptyString(
                detailsInput.new_data_type ?? detailsInput.new_type,
                "new_data_type"
            );
            if (newDataType.toLowerCase() === targetColumn.data_type.toLowerCase()) {
                throw new AppError(
                    400,
                    "VALIDATION_ERROR",
                    "new_data_type must differ from the current column data_type"
                );
            }
            normalizedChangeDetails = {
                old_data_type: targetColumn.data_type,
                new_data_type: newDataType
            };
        }
    }

    const rationale =
        typeof payload.rationale === "string" && payload.rationale.trim().length > 0
            ? payload.rationale.trim()
            : null;
    const proposedBy =
        typeof payload.proposed_by === "string" && payload.proposed_by.trim().length > 0
            ? payload.proposed_by.trim()
            : "system";

    return {
        targetAsset,
        targetColumn,
        targetColumnId,
        targetColumnName,
        changeType,
        changeDetails: normalizedChangeDetails,
        rationale,
        proposedBy
    };
}

/**
 * Runs a cycle-safe recursive CTE over active asset_dependencies in datatrace_db
 * to find all distinct downstream impacted assets with their shortest path.
 */
async function findDownstreamImpacts(sourceId, targetAsset) {
    const startQualified = `${targetAsset.schema_name}.${targetAsset.asset_name}`;

    const result = await appPool.query(
        `
        WITH RECURSIVE traversal AS (
            SELECT
                da.asset_id,
                da.schema_name AS asset_schema_name,
                da.asset_name,
                da.asset_type AS asset_type_snapshot,
                da.criticality AS criticality_snapshot,
                1 AS hop_distance,
                ARRAY[$2::integer, da.asset_id] AS visited_ids,
                ARRAY[$3::text, (da.schema_name || '.' || da.asset_name)] AS dependency_path,
                ad.dependency_type AS via_dependency_type,
                ad.constraint_name AS via_constraint_name
            FROM public.asset_dependencies ad
            JOIN public.data_assets da
              ON da.asset_id = ad.downstream_asset_id
             AND da.source_id = ad.source_id
            WHERE ad.source_id = $1
              AND ad.upstream_asset_id = $2
              AND ad.is_active = TRUE
              AND da.is_active = TRUE
              AND ad.downstream_asset_id <> $2

            UNION ALL

            SELECT
                da.asset_id,
                da.schema_name AS asset_schema_name,
                da.asset_name,
                da.asset_type AS asset_type_snapshot,
                da.criticality AS criticality_snapshot,
                t.hop_distance + 1 AS hop_distance,
                t.visited_ids || da.asset_id,
                t.dependency_path || (da.schema_name || '.' || da.asset_name),
                ad.dependency_type AS via_dependency_type,
                ad.constraint_name AS via_constraint_name
            FROM traversal t
            JOIN public.asset_dependencies ad
              ON ad.upstream_asset_id = t.asset_id
             AND ad.source_id = $1
             AND ad.is_active = TRUE
            JOIN public.data_assets da
              ON da.asset_id = ad.downstream_asset_id
             AND da.source_id = ad.source_id
             AND da.is_active = TRUE
            WHERE t.hop_distance < 20
              AND ad.downstream_asset_id <> $2
              AND NOT (ad.downstream_asset_id = ANY(t.visited_ids))
        ),
        deduped AS (
            SELECT DISTINCT ON (asset_id)
                asset_id,
                asset_schema_name,
                asset_name,
                asset_type_snapshot,
                criticality_snapshot,
                hop_distance,
                dependency_path,
                via_dependency_type,
                via_constraint_name
            FROM traversal
            ORDER BY
                asset_id,
                hop_distance ASC,
                array_length(dependency_path, 1) ASC,
                dependency_path ASC
        )
        SELECT *
        FROM deduped
        ORDER BY hop_distance ASC, asset_name ASC
        `,
        [sourceId, targetAsset.asset_id, startQualified]
    );

    return result.rows.map((row) => {
        const hopDistance = Number(row.hop_distance);
        return {
            asset_id: row.asset_id,
            asset_schema_name: row.asset_schema_name,
            asset_name: row.asset_name,
            asset_type_snapshot: row.asset_type_snapshot,
            criticality_snapshot: row.criticality_snapshot,
            impact_type: hopDistance === 1 ? "DIRECT" : "INDIRECT",
            hop_distance: hopDistance,
            dependency_path: row.dependency_path,
            via_dependency_type: row.via_dependency_type,
            via_constraint_name: row.via_constraint_name || null,
            impact_reason: buildImpactReason(row, targetAsset)
        };
    });
}

/**
 * Executes impact analysis, risk scoring, and atomic persistence in datatrace_db.
 */
async function analyzeImpact(payload) {
    const {
        targetAsset,
        targetColumn,
        targetColumnId,
        targetColumnName,
        changeType,
        changeDetails,
        rationale,
        proposedBy
    } = await validateSimulationInput(payload);

    const impactedAssets = await findDownstreamImpacts(
        targetAsset.source_id,
        targetAsset
    );

    const assessment = calculateRiskAssessment({
        changeType,
        targetAsset,
        targetColumn,
        targetColumnName,
        impactedAssets
    });

    const maxTraversalDepth = impactedAssets.reduce(
        (max, item) => Math.max(max, item.hop_distance),
        0
    );

    const persisted = await withTransaction(async (client) => {
        const changeResult = await client.query(
            `
            INSERT INTO public.proposed_changes (
                source_id,
                source_name_snapshot,
                target_asset_id,
                target_schema_name,
                target_asset_name,
                target_column_id,
                target_column_name,
                change_type,
                change_details,
                rationale,
                proposed_by,
                status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, 'ANALYZED')
            RETURNING change_id, created_at
            `,
            [
                targetAsset.source_id,
                targetAsset.source_name,
                targetAsset.asset_id,
                targetAsset.schema_name,
                targetAsset.asset_name,
                targetColumnId,
                targetColumnName,
                changeType,
                JSON.stringify(changeDetails),
                rationale,
                proposedBy
            ]
        );
        const { change_id: changeId, created_at: createdAt } = changeResult.rows[0];

        const assessmentResult = await client.query(
            `
            INSERT INTO public.risk_assessments (
                change_id,
                risk_score,
                risk_level,
                direct_impact_count,
                indirect_impact_count,
                total_impact_count,
                max_traversal_depth,
                score_breakdown,
                recommendations,
                summary
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)
            RETURNING assessment_id, assessed_at
            `,
            [
                changeId,
                assessment.risk_score,
                assessment.risk_level,
                assessment.direct_impact_count,
                assessment.indirect_impact_count,
                assessment.total_impact_count,
                maxTraversalDepth,
                JSON.stringify(assessment.score_breakdown),
                JSON.stringify(assessment.recommendations),
                assessment.summary
            ]
        );
        const { assessment_id: assessmentId, assessed_at: assessedAt } =
            assessmentResult.rows[0];

        for (const item of impactedAssets) {
            await client.query(
                `
                INSERT INTO public.impacted_assets (
                    assessment_id,
                    asset_id,
                    asset_schema_name,
                    asset_name,
                    asset_type_snapshot,
                    criticality_snapshot,
                    impact_type,
                    hop_distance,
                    dependency_path,
                    impact_reason
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
                `,
                [
                    assessmentId,
                    item.asset_id,
                    item.asset_schema_name,
                    item.asset_name,
                    item.asset_type_snapshot,
                    item.criticality_snapshot,
                    item.impact_type,
                    item.hop_distance,
                    JSON.stringify(item.dependency_path),
                    item.impact_reason
                ]
            );
        }

        await client.query(
            `
            INSERT INTO public.audit_logs (
                source_id,
                event_type,
                entity_type,
                entity_id,
                actor,
                action_summary,
                details
            )
            VALUES ($1, 'SIMULATION_EXECUTED', 'PROPOSED_CHANGE', $2, $3, $4, $5::jsonb)
            `,
            [
                targetAsset.source_id,
                changeId,
                proposedBy,
                `Simulated ${changeType} on ${targetAsset.schema_name}.${targetAsset.asset_name}.${targetColumnName} (${assessment.risk_level}, score ${assessment.risk_score})`,
                JSON.stringify({
                    assessment_id: assessmentId,
                    change_type: changeType,
                    risk_score: assessment.risk_score,
                    risk_level: assessment.risk_level,
                    total_impact_count: assessment.total_impact_count
                })
            ]
        );

        return {
            change_id: changeId,
            assessment_id: assessmentId,
            created_at: createdAt,
            assessed_at: assessedAt
        };
    });

    return {
        change_id: persisted.change_id,
        assessment_id: persisted.assessment_id,
        target_asset: {
            asset_id: targetAsset.asset_id,
            source_id: targetAsset.source_id,
            schema_name: targetAsset.schema_name,
            asset_name: targetAsset.asset_name,
            asset_type: targetAsset.asset_type,
            criticality: targetAsset.criticality
        },
        target_column: targetColumn
            ? {
                  column_id: targetColumn.column_id,
                  column_name: targetColumn.column_name,
                  data_type: targetColumn.data_type,
                  is_primary_key: targetColumn.is_primary_key
              }
            : {
                  column_id: null,
                  column_name: targetColumnName,
                  data_type: changeDetails.data_type || null,
                  is_primary_key: false
              },
        proposed_change: {
            change_type: changeType,
            target_column_name: targetColumnName,
            change_details: changeDetails,
            rationale,
            proposed_by: proposedBy
        },
        risk_score: assessment.risk_score,
        risk_level: assessment.risk_level,
        counts: {
            direct: assessment.direct_impact_count,
            indirect: assessment.indirect_impact_count,
            total: assessment.total_impact_count
        },
        max_traversal_depth: maxTraversalDepth,
        summary: assessment.summary,
        score_breakdown: assessment.score_breakdown,
        recommendations: assessment.recommendations,
        impacted_assets: impactedAssets,
        assessed_at: persisted.assessed_at
    };
}

module.exports = {
    SUPPORTED_CHANGE_TYPES,
    analyzeImpact,
    findDownstreamImpacts,
    validateSimulationInput
};
