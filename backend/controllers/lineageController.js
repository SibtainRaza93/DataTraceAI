/**
 * Lineage Controller
 *
 * Handles HTTP requests for data lineage graph endpoints:
 *   GET /api/lineage        — full lineage graph (nodes + edges) for the configured source
 *   GET /api/lineage/:id    — direct upstream/downstream for one asset
 */

const { appPool } = require("../config/db");
const { getLineageGraph, getAssetLineage } = require("../services/dependencyEngine");
const { AppError } = require("../middleware/errorHandler");
const { parsePositiveInteger } = require("../middleware/validation");

/**
 * Resolves the source_id for the single configured target data source.
 * Returns null if no source has been registered (pre-sync state).
 *
 * @returns {Promise<number|null>}
 */
async function resolveSourceId() {
    const result = await appPool.query(
        `SELECT source_id FROM public.data_sources ORDER BY source_id ASC LIMIT 1`
    );
    return result.rows.length > 0 ? result.rows[0].source_id : null;
}

/**
 * GET /api/lineage
 * Returns the full lineage graph for the configured target data source.
 * Returns empty nodes/edges if no sync has been performed yet.
 */
async function getLineage(req, res, next) {
    try {
        const sourceId = await resolveSourceId();

        if (sourceId == null) {
            return res.status(200).json({
                success: true,
                data: {
                    nodes: [],
                    edges: [],
                    summary: { asset_count: 0, dependency_count: 0 }
                }
            });
        }

        const graph = await getLineageGraph(sourceId);

        return res.status(200).json({
            success: true,
            data: graph
        });
    } catch (error) {
        return next(error);
    }
}

/**
 * GET /api/lineage/:id
 * Returns direct upstream and downstream lineage for a specific asset.
 */
async function getAssetLineageHandler(req, res, next) {
    try {
        const assetId = parsePositiveInteger(req.params.id, "id");

        const sourceId = await resolveSourceId();

        if (sourceId == null) {
            return next(
                new AppError(
                    404,
                    "ASSET_NOT_FOUND",
                    `Asset with id ${assetId} not found or inactive`
                )
            );
        }

        const lineage = await getAssetLineage(assetId, sourceId);

        return res.status(200).json({
            success: true,
            data: lineage
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    getLineage,
    getAssetLineageHandler
};
