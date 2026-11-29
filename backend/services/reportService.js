/**
 * Report & Dashboard Service
 *
 * Reads persisted simulation history, full assessment details, and aggregate
 * dashboard statistics from datatrace_db (appPool) using parameterized SQL.
 */

const { appPool } = require("../config/db");
const { AppError } = require("../middleware/errorHandler");
const { assertEnumValue } = require("../middleware/validation");

const ALLOWED_RISK_LEVELS = ["LOW", "MEDIUM", "HIGH"];
const ALLOWED_CHANGE_TYPES = [
    "ADD_COLUMN",
    "DELETE_COLUMN",
    "RENAME_COLUMN",
    "MODIFY_TYPE"
];

/**
 * Parses an optional non-negative integer query parameter with bounds.
 */
function parseBoundedInt(rawValue, defaultValue, min, max, fieldName) {
    if (rawValue === undefined || rawValue === null || rawValue === "") {
        return defaultValue;
    }
    const trimmed = String(rawValue).trim();
    if (!/^\d+$/.test(trimmed)) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            `${fieldName} must be an integer between ${min} and ${max}`,
            { field: fieldName }
        );
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            `${fieldName} must be an integer between ${min} and ${max}`,
            { field: fieldName }
        );
    }
    return parsed;
}

/**
 * Lists saved simulation reports (risk_assessments joined with proposed_changes).
 * Supports optional filters: risk_level, change_type, limit (1..100), offset (>=0).
 *
 * @param {object} [query]
 * @returns {Promise<{ total: number, limit: number, offset: number, reports: Array }>}
 */
async function getReports(query = {}) {
    const filters = [];
    const params = [];

    if (query.risk_level !== undefined && query.risk_level !== "") {
        const riskLevel = assertEnumValue(
            String(query.risk_level).trim().toUpperCase(),
            ALLOWED_RISK_LEVELS,
            "risk_level"
        );
        params.push(riskLevel);
        filters.push(`ra.risk_level = $${params.length}`);
    }

    if (query.change_type !== undefined && query.change_type !== "") {
        const changeType = assertEnumValue(
            String(query.change_type).trim().toUpperCase(),
            ALLOWED_CHANGE_TYPES,
            "change_type"
        );
        params.push(changeType);
        filters.push(`pc.change_type = $${params.length}`);
    }

    const limit = parseBoundedInt(query.limit, 20, 1, 100, "limit");
    const offset = parseBoundedInt(query.offset, 0, 0, 100000, "offset");

    const whereClause = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";

    const countResult = await appPool.query(
        `
        SELECT COUNT(*)::int AS total
        FROM public.risk_assessments ra
        JOIN public.proposed_changes pc
          ON pc.change_id = ra.change_id
        ${whereClause}
        `,
        params
    );

    const listParams = [...params, limit, offset];
    const limitParam = `$${params.length + 1}`;
    const offsetParam = `$${params.length + 2}`;

    const rowsResult = await appPool.query(
        `
        SELECT
            ra.assessment_id,
            ra.change_id,
            pc.source_id,
            pc.source_name_snapshot,
            pc.target_asset_id,
            pc.target_schema_name,
            pc.target_asset_name,
            pc.target_column_id,
            pc.target_column_name,
            pc.change_type,
            ra.risk_score,
            ra.risk_level,
            ra.direct_impact_count,
            ra.indirect_impact_count,
            ra.total_impact_count,
            ra.max_traversal_depth,
            ra.summary,
            pc.proposed_by,
            ra.assessed_at
        FROM public.risk_assessments ra
        JOIN public.proposed_changes pc
          ON pc.change_id = ra.change_id
        ${whereClause}
        ORDER BY ra.assessed_at DESC, ra.assessment_id DESC
        LIMIT ${limitParam} OFFSET ${offsetParam}
        `,
        listParams
    );

    return {
        total: countResult.rows[0]?.total ?? 0,
        limit,
        offset,
        reports: rowsResult.rows
    };
}

/**
 * Retrieves complete saved assessment details by assessment_id,
 * including proposed_change metadata, score_breakdown, recommendations,
 * and all impacted_assets rows ordered by hop_distance.
 *
 * @param {number} assessmentId
 * @returns {Promise<{ assessment: object, impacted_assets: Array }>}
 */
async function getReportById(assessmentId) {
    const assessmentResult = await appPool.query(
        `
        SELECT
            ra.assessment_id,
            ra.change_id,
            pc.source_id,
            pc.source_name_snapshot,
            pc.target_asset_id,
            pc.target_schema_name,
            pc.target_asset_name,
            pc.target_column_id,
            pc.target_column_name,
            pc.change_type,
            pc.change_details,
            pc.rationale,
            pc.proposed_by,
            pc.status,
            pc.created_at AS proposed_at,
            ra.risk_score,
            ra.risk_level,
            ra.direct_impact_count,
            ra.indirect_impact_count,
            ra.total_impact_count,
            ra.max_traversal_depth,
            ra.score_breakdown,
            ra.recommendations,
            ra.summary,
            ra.assessed_at
        FROM public.risk_assessments ra
        JOIN public.proposed_changes pc
          ON pc.change_id = ra.change_id
        WHERE ra.assessment_id = $1
        `,
        [assessmentId]
    );

    if (assessmentResult.rows.length === 0) {
        throw new AppError(
            404,
            "REPORT_NOT_FOUND",
            `Report with assessment_id ${assessmentId} not found`
        );
    }

    const impactedResult = await appPool.query(
        `
        SELECT
            impact_id,
            assessment_id,
            asset_id,
            asset_schema_name,
            asset_name,
            asset_type_snapshot,
            criticality_snapshot,
            impact_type,
            hop_distance,
            dependency_path,
            impact_reason,
            created_at
        FROM public.impacted_assets
        WHERE assessment_id = $1
        ORDER BY hop_distance ASC, asset_name ASC
        `,
        [assessmentId]
    );

    return {
        assessment: assessmentResult.rows[0],
        impacted_assets: impactedResult.rows
    };
}

/**
 * Returns aggregate database statistics for the Dashboard:
 *  - Active asset & column counts
 *  - Active dependency counts by type
 *  - Simulation counts & risk distribution (HIGH / MEDIUM / LOW)
 *  - Top 5 most-depended-upon active assets
 *  - 5 most recent risk assessments
 */
async function getDashboardStats() {
    const [assetStatsRes, depStatsRes, simStatsRes, topAssetsRes, recentRes] =
        await Promise.all([
            appPool.query(`
                SELECT
                    COUNT(*)::int AS total_assets,
                    COUNT(*) FILTER (WHERE asset_type = 'TABLE')::int AS tables,
                    COUNT(*) FILTER (WHERE asset_type = 'VIEW')::int AS views,
                    (
                        SELECT COUNT(*)::int
                        FROM public.asset_columns ac
                        JOIN public.data_assets da2 ON da2.asset_id = ac.asset_id
                        WHERE ac.is_active = TRUE AND da2.is_active = TRUE
                    ) AS total_columns
                FROM public.data_assets
                WHERE is_active = TRUE
            `),
            appPool.query(`
                SELECT
                    COUNT(*)::int AS total_dependencies,
                    COUNT(*) FILTER (WHERE dependency_type = 'FOREIGN_KEY')::int AS foreign_keys,
                    COUNT(*) FILTER (WHERE dependency_type = 'VIEW_REFERENCE')::int AS view_references,
                    COUNT(*) FILTER (WHERE dependency_type = 'MANUAL')::int AS manual
                FROM public.asset_dependencies
                WHERE is_active = TRUE
            `),
            appPool.query(`
                SELECT
                    COUNT(*)::int AS total_simulations,
                    COUNT(*) FILTER (WHERE risk_level = 'HIGH')::int AS high_count,
                    COUNT(*) FILTER (WHERE risk_level = 'MEDIUM')::int AS medium_count,
                    COUNT(*) FILTER (WHERE risk_level = 'LOW')::int AS low_count
                FROM public.risk_assessments
            `),
            appPool.query(`
                SELECT
                    da.asset_id,
                    da.schema_name,
                    da.asset_name,
                    da.asset_type,
                    da.criticality,
                    COUNT(ad.dependency_id)::int AS downstream_count
                FROM public.data_assets da
                LEFT JOIN public.asset_dependencies ad
                  ON ad.upstream_asset_id = da.asset_id
                 AND ad.source_id = da.source_id
                 AND ad.is_active = TRUE
                WHERE da.is_active = TRUE
                GROUP BY da.asset_id, da.schema_name, da.asset_name, da.asset_type, da.criticality
                ORDER BY downstream_count DESC, da.asset_name ASC
                LIMIT 5
            `),
            appPool.query(`
                SELECT
                    ra.assessment_id,
                    ra.change_id,
                    pc.target_schema_name,
                    pc.target_asset_name,
                    pc.target_column_name,
                    pc.change_type,
                    ra.risk_score,
                    ra.risk_level,
                    ra.direct_impact_count,
                    ra.indirect_impact_count,
                    ra.total_impact_count,
                    ra.summary,
                    ra.assessed_at
                FROM public.risk_assessments ra
                JOIN public.proposed_changes pc
                  ON pc.change_id = ra.change_id
                ORDER BY ra.assessed_at DESC, ra.assessment_id DESC
                LIMIT 5
            `)
        ]);

    const assetStats = assetStatsRes.rows[0] || {
        total_assets: 0,
        tables: 0,
        views: 0,
        total_columns: 0
    };
    const depStats = depStatsRes.rows[0] || {
        total_dependencies: 0,
        foreign_keys: 0,
        view_references: 0,
        manual: 0
    };
    const simStats = simStatsRes.rows[0] || {
        total_simulations: 0,
        high_count: 0,
        medium_count: 0,
        low_count: 0
    };

    return {
        asset_stats: {
            total_assets: assetStats.total_assets,
            tables: assetStats.tables,
            views: assetStats.views,
            total_columns: assetStats.total_columns
        },
        dependency_stats: {
            total_dependencies: depStats.total_dependencies,
            foreign_keys: depStats.foreign_keys,
            view_references: depStats.view_references,
            manual: depStats.manual
        },
        simulation_stats: {
            total_simulations: simStats.total_simulations,
            risk_distribution: {
                HIGH: simStats.high_count,
                MEDIUM: simStats.medium_count,
                LOW: simStats.low_count
            }
        },
        top_critical_assets: topAssetsRes.rows,
        recent_assessments: recentRes.rows
    };
}

module.exports = {
    ALLOWED_RISK_LEVELS,
    ALLOWED_CHANGE_TYPES,
    getReports,
    getReportById,
    getDashboardStats
};
