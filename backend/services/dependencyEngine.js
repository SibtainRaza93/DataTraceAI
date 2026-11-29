/**
 * Dependency Engine Service
 *
 * Reads persisted asset and dependency metadata from datatrace_db (appPool)
 * and builds lineage graphs for the React Flow frontend.
 *
 * Node format: { id, data: { name, type, schema_name, criticality }, position: { x, y } }
 * Edge format: { id, source, target, data: { dependency_type, constraint_name, column_mappings } }
 *
 * Self-referencing edges (source === target) are valid and preserved.
 * Never modifies ecommerce_db.
 */

const { appPool } = require("../config/db");
const { AppError } = require("../middleware/errorHandler");

/**
 * Fetches all active assets and dependencies for a data source and
 * returns them formatted for React Flow.
 *
 * @param {number} sourceId
 * @returns {Promise<{ nodes: Array, edges: Array, summary: object }>}
 */
async function getLineageGraph(sourceId) {
    // Fetch all active assets
    const assetsResult = await appPool.query(
        `
        SELECT
            asset_id,
            schema_name,
            asset_name,
            asset_type,
            criticality
        FROM public.data_assets
        WHERE source_id = $1
          AND is_active = TRUE
        ORDER BY asset_type ASC, asset_name ASC
        `,
        [sourceId]
    );

    // Fetch all active dependencies
    const depsResult = await appPool.query(
        `
        SELECT
            dependency_id,
            upstream_asset_id,
            downstream_asset_id,
            dependency_type,
            constraint_name,
            column_mappings
        FROM public.asset_dependencies
        WHERE source_id = $1
          AND is_active = TRUE
        ORDER BY dependency_id ASC
        `,
        [sourceId]
    );

    // Build React Flow nodes — position is a placeholder for the frontend
    const nodes = assetsResult.rows.map((row) => ({
        id: String(row.asset_id),
        data: {
            name: row.asset_name,
            type: row.asset_type,
            schema_name: row.schema_name,
            criticality: row.criticality
        },
        position: { x: 0, y: 0 }
    }));

    // Build React Flow edges
    const edges = depsResult.rows.map((row) => ({
        id: `dep-${row.dependency_id}`,
        source: String(row.upstream_asset_id),
        target: String(row.downstream_asset_id),
        data: {
            dependency_type: row.dependency_type,
            constraint_name: row.constraint_name || null,
            column_mappings: row.column_mappings || []
        }
    }));

    return {
        nodes,
        edges,
        summary: {
            asset_count: nodes.length,
            dependency_count: edges.length
        }
    };
}

/**
 * Returns a single asset with its direct upstream and downstream dependencies.
 *
 * @param {number} assetId
 * @param {number} sourceId
 * @returns {Promise<{ asset: object, upstream: Array, downstream: Array }>}
 */
async function getAssetLineage(assetId, sourceId) {
    // Get the asset itself
    const assetResult = await appPool.query(
        `
        SELECT
            asset_id,
            source_id,
            schema_name,
            asset_name,
            asset_type,
            criticality,
            is_active,
            discovered_at,
            last_seen_at
        FROM public.data_assets
        WHERE asset_id = $1
          AND source_id = $2
          AND is_active = TRUE
        `,
        [assetId, sourceId]
    );

    if (assetResult.rows.length === 0) {
        throw new AppError(
            404,
            "ASSET_NOT_FOUND",
            `Asset with id ${assetId} not found or inactive`
        );
    }

    // Get upstream assets — those that this asset depends on
    // (asset is the downstream, upstream assets feed into it)
    const upstreamResult = await appPool.query(
        `
        SELECT
            da.asset_id,
            da.schema_name,
            da.asset_name,
            da.asset_type,
            da.criticality,
            ad.dependency_id,
            ad.dependency_type,
            ad.constraint_name,
            ad.column_mappings
        FROM public.asset_dependencies ad
        JOIN public.data_assets da
            ON da.asset_id = ad.upstream_asset_id
           AND da.source_id = ad.source_id
        WHERE ad.downstream_asset_id = $1
          AND ad.source_id = $2
          AND ad.is_active = TRUE
          AND da.is_active = TRUE
        ORDER BY da.asset_name ASC
        `,
        [assetId, sourceId]
    );

    // Get downstream assets — those that depend on this asset
    // (asset is the upstream, downstream assets reference it)
    const downstreamResult = await appPool.query(
        `
        SELECT
            da.asset_id,
            da.schema_name,
            da.asset_name,
            da.asset_type,
            da.criticality,
            ad.dependency_id,
            ad.dependency_type,
            ad.constraint_name,
            ad.column_mappings
        FROM public.asset_dependencies ad
        JOIN public.data_assets da
            ON da.asset_id = ad.downstream_asset_id
           AND da.source_id = ad.source_id
        WHERE ad.upstream_asset_id = $1
          AND ad.source_id = $2
          AND ad.is_active = TRUE
          AND da.is_active = TRUE
        ORDER BY da.asset_name ASC
        `,
        [assetId, sourceId]
    );

    return {
        asset: assetResult.rows[0],
        upstream: upstreamResult.rows,
        downstream: downstreamResult.rows
    };
}

module.exports = {
    getLineageGraph,
    getAssetLineage
};
