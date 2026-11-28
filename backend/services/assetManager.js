/**
 * Asset Manager Service
 *
 * Discovers schema metadata from ecommerce_db (targetPool) via schemaDiscovery,
 * then persists it into datatrace_db (appPool):
 *   - Registers/updates the configured data source in data_sources
 *   - Upserts data_assets (tables and views)
 *   - Upserts asset_columns with FK column metadata
 *   - Upserts asset_dependencies (FOREIGN_KEY and VIEW_REFERENCE)
 *   - Soft-deactivates assets, columns, and dependencies that have disappeared
 *   - Records an audit log entry after each successful sync
 *
 * Never modifies ecommerce_db. Never stores passwords.
 */

const { appPool, withTransaction } = require("../config/db");
const { discoverSchema } = require("./schemaDiscovery");
const { AppError } = require("../middleware/errorHandler");

const DEFAULT_SCHEMA = "public";

/**
 * Registers or retrieves the configured target data source in datatrace_db.
 * Uses ON CONFLICT to upsert by source_name so repeated syncs are idempotent.
 *
 * @returns {Promise<number>} source_id
 */
async function upsertDataSource() {
    const sourceName = process.env.TARGET_DB_NAME || "ecommerce_db";
    const host = process.env.TARGET_DB_HOST || "localhost";
    const port = Number(process.env.TARGET_DB_PORT || 5432);
    const databaseName = process.env.TARGET_DB_NAME || "ecommerce_db";
    const dbUsername = process.env.TARGET_DB_USER || "postgres";

    const result = await appPool.query(
        `
        INSERT INTO public.data_sources (
            source_name, host, port, database_name,
            default_schema, db_username, credential_env_key,
            is_read_only, status, last_connected_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, 'CONNECTED', NOW(), NOW())
        ON CONFLICT (source_name) DO UPDATE SET
            host               = EXCLUDED.host,
            port               = EXCLUDED.port,
            database_name      = EXCLUDED.database_name,
            default_schema     = EXCLUDED.default_schema,
            db_username        = EXCLUDED.db_username,
            credential_env_key = EXCLUDED.credential_env_key,
            is_read_only       = TRUE,
            status             = 'CONNECTED',
            last_connected_at  = NOW(),
            updated_at         = NOW()
        RETURNING source_id
        `,
        [sourceName, host, port, databaseName, DEFAULT_SCHEMA, dbUsername, "TARGET_DB_PASSWORD"]
    );

    return result.rows[0].source_id;
}

/**
 * Main sync function. Discovers ecommerce_db schema and persists metadata
 * into datatrace_db inside a single transaction.
 *
 * @returns {Promise<{source_id, table_count, view_count, asset_count, column_count, dependency_count}>}
 */
async function syncAssets() {
    // 1. Register / reuse data source (outside transaction — idempotent upsert)
    const sourceId = await upsertDataSource();

    // 2. Discover live schema from ecommerce_db
    let discoverResult;
    try {
        discoverResult = await discoverSchema(DEFAULT_SCHEMA);
    } catch (error) {
        if (error && error.name === "AppError") throw error;
        throw new AppError(500, "DISCOVERY_ERROR", "Schema discovery failed");
    }

    const { tables, views, foreign_keys, view_dependencies } = discoverResult;
    const allAssets = [...tables, ...views];

    // 3. Persist all metadata inside a single appPool transaction
    const counts = await withTransaction(async (client) => {
        // ── 3a. Upsert data_assets ──────────────────────────────────────────
        const assetNameToId = new Map(); // asset_name → asset_id

        for (const asset of allAssets) {
            const viewDef =
                asset.asset_type === "VIEW" ? (asset.view_definition || null) : null;

            const r = await client.query(
                `
                INSERT INTO public.data_assets (
                    source_id, schema_name, asset_name, asset_type,
                    view_definition, is_active, last_seen_at, updated_at
                )
                VALUES ($1, $2, $3, $4, $5, TRUE, NOW(), NOW())
                ON CONFLICT (source_id, schema_name, asset_name) DO UPDATE SET
                    asset_type      = EXCLUDED.asset_type,
                    view_definition = EXCLUDED.view_definition,
                    is_active       = TRUE,
                    deactivated_at  = NULL,
                    last_seen_at    = NOW(),
                    updated_at      = NOW()
                RETURNING asset_id, asset_name
                `,
                [sourceId, DEFAULT_SCHEMA, asset.asset_name, asset.asset_type, viewDef]
            );
            const { asset_id, asset_name } = r.rows[0];
            assetNameToId.set(asset_name, asset_id);
        }

        // ── 3b. Soft-deactivate assets that have disappeared ────────────────
        const knownAssetNames = allAssets.map((a) => a.asset_name);
        await client.query(
            `
            UPDATE public.data_assets
            SET is_active      = FALSE,
                deactivated_at = NOW(),
                updated_at     = NOW()
            WHERE source_id   = $1
              AND schema_name  = $2
              AND asset_name  != ALL($3::text[])
              AND is_active    = TRUE
            `,
            [sourceId, DEFAULT_SCHEMA, knownAssetNames]
        );

        // ── 3c. Upsert asset_columns ────────────────────────────────────────
        // Build FK column metadata lookup: "assetName.colName" → first FK row
        // In fkResult: source = upstream/parent, target = downstream/child
        // is_foreign_key is set on the downstream (child) column
        const fkMeta = new Map(); // "childTable.childCol" → FK info
        for (const fk of foreign_keys) {
            const key = `${fk.target_table}.${fk.target_column}`;
            if (!fkMeta.has(key)) {
                fkMeta.set(key, {
                    fk_constraint_name: fk.constraint_name,
                    referenced_schema: fk.source_schema,
                    referenced_table: fk.source_table,
                    referenced_column: fk.source_column
                });
            }
        }

        let colCount = 0;

        for (const asset of allAssets) {
            const assetId = assetNameToId.get(asset.asset_name);
            const discoveredColNames = asset.columns.map((c) => c.column_name);

            for (const col of asset.columns) {
                const fkKey = `${asset.asset_name}.${col.column_name}`;
                const fkInfo = fkMeta.get(fkKey) || {};

                await client.query(
                    `
                    INSERT INTO public.asset_columns (
                        asset_id, column_name, ordinal_position,
                        data_type, udt_name,
                        character_maximum_length, numeric_precision, numeric_scale,
                        is_nullable, column_default,
                        is_primary_key, is_unique, is_foreign_key,
                        fk_constraint_name, referenced_schema, referenced_table, referenced_column,
                        is_active, last_seen_at, updated_at
                    )
                    VALUES (
                        $1, $2, $3,
                        $4, $5,
                        $6, $7, $8,
                        $9, $10,
                        $11, $12, $13,
                        $14, $15, $16, $17,
                        TRUE, NOW(), NOW()
                    )
                    ON CONFLICT (asset_id, column_name) DO UPDATE SET
                        ordinal_position         = EXCLUDED.ordinal_position,
                        data_type                = EXCLUDED.data_type,
                        udt_name                 = EXCLUDED.udt_name,
                        character_maximum_length = EXCLUDED.character_maximum_length,
                        numeric_precision        = EXCLUDED.numeric_precision,
                        numeric_scale            = EXCLUDED.numeric_scale,
                        is_nullable              = EXCLUDED.is_nullable,
                        column_default           = EXCLUDED.column_default,
                        is_primary_key           = EXCLUDED.is_primary_key,
                        is_unique                = EXCLUDED.is_unique,
                        is_foreign_key           = EXCLUDED.is_foreign_key,
                        fk_constraint_name       = EXCLUDED.fk_constraint_name,
                        referenced_schema        = EXCLUDED.referenced_schema,
                        referenced_table         = EXCLUDED.referenced_table,
                        referenced_column        = EXCLUDED.referenced_column,
                        is_active                = TRUE,
                        deactivated_at           = NULL,
                        last_seen_at             = NOW(),
                        updated_at               = NOW()
                    `,
                    [
                        assetId,
                        col.column_name,
                        col.ordinal_position,
                        col.data_type,
                        col.udt_name || null,
                        null, // character_maximum_length (formatted into data_type already)
                        null, // numeric_precision
                        null, // numeric_scale
                        col.is_nullable,
                        col.column_default || null,
                        col.is_primary_key,
                        col.is_unique,
                        col.is_foreign_key,
                        fkInfo.fk_constraint_name || null,
                        fkInfo.referenced_schema || null,
                        fkInfo.referenced_table || null,
                        fkInfo.referenced_column || null
                    ]
                );
                colCount++;
            }

            // Soft-deactivate columns that have disappeared from this asset
            await client.query(
                `
                UPDATE public.asset_columns
                SET is_active      = FALSE,
                    deactivated_at = NOW(),
                    updated_at     = NOW()
                WHERE asset_id     = $1
                  AND column_name != ALL($2::text[])
                  AND is_active    = TRUE
                `,
                [assetId, discoveredColNames]
            );
        }

        // ── 3d. Upsert FOREIGN_KEY dependency edges ─────────────────────────
        // Group FK rows by constraint_name to build column_mappings JSONB array.
        // upstream = referenced/parent table, downstream = referencing/child table
        const fkByConstraint = new Map();
        for (const fk of foreign_keys) {
            const key = fk.constraint_name;
            if (!fkByConstraint.has(key)) {
                fkByConstraint.set(key, {
                    constraint_name: fk.constraint_name,
                    upstream_table: fk.source_table, // source = referenced = parent = upstream
                    downstream_table: fk.target_table, // target = referencing = child = downstream
                    column_mappings: []
                });
            }
            fkByConstraint.get(key).column_mappings.push({
                upstream_column: fk.source_column,
                downstream_column: fk.target_column,
                position: fk.key_position
            });
        }

        const activeDependencyIds = [];

        for (const [, fkEdge] of fkByConstraint) {
            const upstreamId = assetNameToId.get(fkEdge.upstream_table);
            const downstreamId = assetNameToId.get(fkEdge.downstream_table);
            if (upstreamId == null || downstreamId == null) continue;

            const r = await client.query(
                `
                INSERT INTO public.asset_dependencies (
                    source_id, upstream_asset_id, downstream_asset_id,
                    dependency_type, constraint_name, column_mappings,
                    confidence_level, is_active, last_seen_at, updated_at
                )
                VALUES ($1, $2, $3, 'FOREIGN_KEY', $4, $5::jsonb, 'STRUCTURAL', TRUE, NOW(), NOW())
                ON CONFLICT (source_id, upstream_asset_id, downstream_asset_id, dependency_type, constraint_name)
                DO UPDATE SET
                    column_mappings = EXCLUDED.column_mappings,
                    is_active       = TRUE,
                    last_seen_at    = NOW(),
                    updated_at      = NOW()
                RETURNING dependency_id
                `,
                [
                    sourceId,
                    upstreamId,
                    downstreamId,
                    fkEdge.constraint_name,
                    JSON.stringify(fkEdge.column_mappings)
                ]
            );
            activeDependencyIds.push(r.rows[0].dependency_id);
        }

        // ── 3e. Upsert VIEW_REFERENCE dependency edges ──────────────────────
        // upstream = source table/view, downstream = the view that references it
        for (const dep of view_dependencies) {
            const upstreamId = assetNameToId.get(dep.source_asset);
            const downstreamId = assetNameToId.get(dep.target_view);
            if (upstreamId == null || downstreamId == null) continue;

            const r = await client.query(
                `
                INSERT INTO public.asset_dependencies (
                    source_id, upstream_asset_id, downstream_asset_id,
                    dependency_type, constraint_name, column_mappings,
                    confidence_level, is_active, last_seen_at, updated_at
                )
                VALUES ($1, $2, $3, 'VIEW_REFERENCE', NULL, '[]'::jsonb, 'STRUCTURAL', TRUE, NOW(), NOW())
                ON CONFLICT (source_id, upstream_asset_id, downstream_asset_id, dependency_type, constraint_name)
                DO UPDATE SET
                    is_active    = TRUE,
                    last_seen_at = NOW(),
                    updated_at   = NOW()
                RETURNING dependency_id
                `,
                [sourceId, upstreamId, downstreamId]
            );
            activeDependencyIds.push(r.rows[0].dependency_id);
        }

        const totalDependencies = activeDependencyIds.length;

        // ── 3f. Soft-deactivate missing FOREIGN_KEY / VIEW_REFERENCE deps ───
        // MANUAL dependencies are never touched by automated discovery.
        await client.query(
            `
            UPDATE public.asset_dependencies
            SET is_active  = FALSE,
                updated_at = NOW()
            WHERE source_id       = $1
              AND dependency_type IN ('FOREIGN_KEY', 'VIEW_REFERENCE')
              AND dependency_id  != ALL($2::int[])
              AND is_active       = TRUE
            `,
            [sourceId, activeDependencyIds.length > 0 ? activeDependencyIds : [-1]]
        );

        // ── 3g. Update data_sources discovery timestamp ──────────────────────
        await client.query(
            `
            UPDATE public.data_sources
            SET last_discovered_at = NOW(),
                status             = 'CONNECTED',
                updated_at         = NOW()
            WHERE source_id = $1
            `,
            [sourceId]
        );

        // ── 3h. Insert audit log ─────────────────────────────────────────────
        const sourceName = process.env.TARGET_DB_NAME || "ecommerce_db";
        const auditDetails = JSON.stringify({
            assets_discovered: allAssets.length,
            dependencies_discovered: totalDependencies
        });

        await client.query(
            `
            INSERT INTO public.audit_logs (
                source_id, event_type, entity_type, entity_id,
                actor, action_summary, details
            )
            VALUES (
                $1, 'DISCOVERY_COMPLETED', 'DATA_SOURCE', $1,
                'system',
                $2,
                $3::jsonb
            )
            `,
            [
                sourceId,
                `Schema discovery completed for source: ${sourceName}`,
                auditDetails
            ]
        );

        return {
            source_id: sourceId,
            table_count: tables.length,
            view_count: views.length,
            asset_count: allAssets.length,
            column_count: colCount,
            dependency_count: totalDependencies
        };
    });

    return counts;
}

module.exports = {
    syncAssets
};
