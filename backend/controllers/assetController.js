/**
 * Asset Controller
 *
 * Handles HTTP requests for asset management endpoints:
 *   POST /api/assets/sync         — trigger metadata sync from ecommerce_db
 *   GET  /api/assets              — list active assets (with optional filters)
 *   GET  /api/assets/:id          — get one asset with its columns
 *   GET  /api/assets/:id/columns  — get active columns for an asset
 */

const { appPool } = require("../config/db");
const assetManager = require("../services/assetManager");
const { AppError } = require("../middleware/errorHandler");
const { parsePositiveInteger } = require("../middleware/validation");

/**
 * POST /api/assets/sync
 * Triggers schema discovery on ecommerce_db and persists metadata to datatrace_db.
 */
async function syncAssetsHandler(req, res, next) {
    try {
        const counts = await assetManager.syncAssets();
        return res.status(200).json({
            success: true,
            data: {
                ...counts,
                synced_at: new Date().toISOString()
            }
        });
    } catch (error) {
        return next(error);
    }
}

/**
 * GET /api/assets
 * Returns active assets for the configured source.
 * Optional query params: ?type=TABLE|VIEW  ?search=<text>
 */
async function getAssets(req, res, next) {
    try {
        const { type, search } = req.query;

        // Validate optional type filter
        if (type !== undefined && type !== "TABLE" && type !== "VIEW") {
            return next(
                new AppError(
                    400,
                    "VALIDATION_ERROR",
                    "type must be TABLE or VIEW"
                )
            );
        }

        // Fetch source_id for the single configured target source
        const sourceResult = await appPool.query(
            `SELECT source_id FROM public.data_sources ORDER BY source_id ASC LIMIT 1`
        );

        if (sourceResult.rows.length === 0) {
            return res.status(200).json({ success: true, data: { assets: [], total: 0 } });
        }

        const sourceId = sourceResult.rows[0].source_id;

        // Build dynamic WHERE clauses
        const params = [sourceId];
        const filters = [`da.source_id = $1`, `da.is_active = TRUE`];

        if (type) {
            params.push(type);
            filters.push(`da.asset_type = $${params.length}`);
        }

        if (search && search.trim().length > 0) {
            params.push(`%${search.trim().toLowerCase()}%`);
            filters.push(`LOWER(da.asset_name) LIKE $${params.length}`);
        }

        const whereClause = filters.join(" AND ");

        const result = await appPool.query(
            `
            SELECT
                da.asset_id,
                da.source_id,
                da.schema_name,
                da.asset_name,
                da.asset_type,
                da.criticality,
                da.is_active,
                da.view_definition,
                da.discovered_at,
                da.last_seen_at,
                da.updated_at,
                COALESCE(col_counts.column_count, 0)::int AS column_count
            FROM public.data_assets da
            LEFT JOIN (
                SELECT asset_id, COUNT(*) AS column_count
                FROM public.asset_columns
                WHERE is_active = TRUE
                GROUP BY asset_id
            ) col_counts ON col_counts.asset_id = da.asset_id
            WHERE ${whereClause}
            ORDER BY da.asset_type ASC, da.asset_name ASC
            `,
            params
        );

        return res.status(200).json({
            success: true,
            data: {
                assets: result.rows,
                total: result.rows.length
            }
        });
    } catch (error) {
        return next(error);
    }
}

/**
 * GET /api/assets/:id
 * Returns a single active asset by ID, including its active columns.
 */
async function getAssetById(req, res, next) {
    try {
        const assetId = parsePositiveInteger(req.params.id, "id");

        const assetResult = await appPool.query(
            `
            SELECT
                da.asset_id,
                da.source_id,
                da.schema_name,
                da.asset_name,
                da.asset_type,
                da.criticality,
                da.is_active,
                da.view_definition,
                da.discovered_at,
                da.last_seen_at,
                da.updated_at
            FROM public.data_assets da
            WHERE da.asset_id = $1
              AND da.is_active = TRUE
            `,
            [assetId]
        );

        if (assetResult.rows.length === 0) {
            return next(
                new AppError(
                    404,
                    "ASSET_NOT_FOUND",
                    `Asset with id ${assetId} not found or inactive`
                )
            );
        }

        const columnsResult = await appPool.query(
            `
            SELECT
                column_id,
                asset_id,
                column_name,
                ordinal_position,
                data_type,
                udt_name,
                is_nullable,
                column_default,
                is_primary_key,
                is_unique,
                is_foreign_key,
                fk_constraint_name,
                referenced_schema,
                referenced_table,
                referenced_column,
                is_active
            FROM public.asset_columns
            WHERE asset_id = $1
              AND is_active = TRUE
            ORDER BY ordinal_position ASC
            `,
            [assetId]
        );

        const asset = assetResult.rows[0];
        asset.columns = columnsResult.rows;
        asset.column_count = columnsResult.rows.length;

        return res.status(200).json({
            success: true,
            data: { asset }
        });
    } catch (error) {
        return next(error);
    }
}

/**
 * GET /api/assets/:id/columns
 * Returns active columns for an asset, ordered by ordinal_position.
 */
async function getAssetColumns(req, res, next) {
    try {
        const assetId = parsePositiveInteger(req.params.id, "id");

        // Verify asset exists and is active
        const assetCheck = await appPool.query(
            `SELECT asset_id, asset_name FROM public.data_assets WHERE asset_id = $1 AND is_active = TRUE`,
            [assetId]
        );

        if (assetCheck.rows.length === 0) {
            return next(
                new AppError(
                    404,
                    "ASSET_NOT_FOUND",
                    `Asset with id ${assetId} not found or inactive`
                )
            );
        }

        const columnsResult = await appPool.query(
            `
            SELECT
                column_id,
                asset_id,
                column_name,
                ordinal_position,
                data_type,
                udt_name,
                is_nullable,
                column_default,
                is_primary_key,
                is_unique,
                is_foreign_key,
                fk_constraint_name,
                referenced_schema,
                referenced_table,
                referenced_column,
                is_active
            FROM public.asset_columns
            WHERE asset_id = $1
              AND is_active = TRUE
            ORDER BY ordinal_position ASC
            `,
            [assetId]
        );

        return res.status(200).json({
            success: true,
            data: {
                asset_id: assetId,
                asset_name: assetCheck.rows[0].asset_name,
                columns: columnsResult.rows,
                total: columnsResult.rows.length
            }
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    syncAssetsHandler,
    getAssets,
    getAssetById,
    getAssetColumns
};
