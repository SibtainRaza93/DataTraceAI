const { appPool, withTargetReadOnly } = require("../config/db");
const { AppError } = require("../middleware/errorHandler");

const DEFAULT_TARGET_SCHEMA = "public";

const EXPECTED_APP_TABLES = [
    "data_sources",
    "data_assets",
    "asset_columns",
    "asset_dependencies",
    "proposed_changes",
    "risk_assessments",
    "impacted_assets",
    "audit_logs"
];

const EXCLUDED_SYSTEM_SCHEMAS = new Set([
    "information_schema",
    "pg_catalog",
    "pg_toast"
]);

function isSystemSchema(schemaName) {
    return (
        EXCLUDED_SYSTEM_SCHEMAS.has(schemaName) ||
        schemaName.startsWith("pg_temp_") ||
        schemaName.startsWith("pg_toast_temp_")
    );
}

function formatPostgresVersion(rawVersion) {
    if (typeof rawVersion !== "string" || rawVersion.trim().length === 0) {
        return "PostgreSQL";
    }
    const match = rawVersion.match(/^PostgreSQL\s+[^\s,]+/i);
    return match ? match[0] : rawVersion.split(" on ")[0].trim();
}

/**
 * Checks connectivity and metadata readiness for appPool (datatrace_db) and
 * targetPool (ecommerce_db using a read-only transaction).
 */
async function getConnectionStatus() {
    let appInfoResult;
    let appTablesResult;
    let targetStatus;

    try {
        [appInfoResult, appTablesResult] = await Promise.all([
            appPool.query(`
                SELECT
                    current_database() AS database,
                    current_user AS username,
                    version() AS raw_version,
                    NOW() AS server_time
            `),
            appPool.query(
                `
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_type = 'BASE TABLE'
                  AND table_name = ANY($1::text[])
                ORDER BY table_name ASC
                `,
                [EXPECTED_APP_TABLES]
            )
        ]);
    } catch (error) {
        console.error("PostgreSQL appPool status error:", error.code || error.name || "Error");
        throw new AppError(
            500,
            "DB_CONNECTION_ERROR",
            "Unable to connect to application PostgreSQL database"
        );
    }

    try {
        targetStatus = await withTargetReadOnly(async (client) => {
            const infoRes = await client.query(`
                SELECT
                    current_database() AS database,
                    current_user AS username,
                    version() AS raw_version,
                    NOW() AS server_time
            `);
            const schemasRes = await client.query(`
                SELECT n.nspname AS schema_name
                FROM pg_catalog.pg_namespace n
                WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
                  AND n.nspname NOT LIKE 'pg_temp_%'
                  AND n.nspname NOT LIKE 'pg_toast_temp_%'
                ORDER BY n.nspname ASC
            `);

            return {
                info: infoRes.rows[0] || {},
                schemas: schemasRes.rows
                    .map((row) => row.schema_name)
                    .filter((name) => !isSystemSchema(name))
            };
        });
    } catch (error) {
        console.error("PostgreSQL targetPool status error:", error.code || error.name || "Error");
        throw new AppError(
            500,
            "DB_CONNECTION_ERROR",
            "Unable to connect to target PostgreSQL database"
        );
    }

    const appInfo = appInfoResult.rows[0] || {};
    const foundAppTables = appTablesResult.rows.map((row) => row.table_name);
    const missingAppTables = EXPECTED_APP_TABLES.filter(
        (tableName) => !foundAppTables.includes(tableName)
    );
    const metadataReady = missingAppTables.length === 0;

    return {
        connected: true,
        database: targetStatus.info.database,
        username: targetStatus.info.username,
        postgres_version: formatPostgresVersion(
            targetStatus.info.raw_version || appInfo.raw_version
        ),
        server_time: targetStatus.info.server_time || appInfo.server_time,
        available_schemas: targetStatus.schemas,
        metadata_schema_ready: metadataReady,
        app_database: {
            connected: true,
            database: appInfo.database,
            username: appInfo.username,
            metadata_ready: metadataReady,
            expected_tables_count: EXPECTED_APP_TABLES.length,
            found_tables: foundAppTables,
            missing_tables: missingAppTables
        },
        target_database: {
            connected: true,
            database: targetStatus.info.database,
            username: targetStatus.info.username,
            default_schema: DEFAULT_TARGET_SCHEMA,
            read_only_safeguard: "BEGIN READ ONLY",
            available_schemas: targetStatus.schemas
        }
    };
}

/**
 * Discovers tables, views, columns, primary keys, unique constraints,
 * foreign keys (including composite and self-referencing FKs), and
 * VIEW_REFERENCE dependencies from targetPool inside a READ ONLY transaction.
 *
 * @param {string} [schemaName=DEFAULT_TARGET_SCHEMA]
 */
async function discoverSchema(schemaName = DEFAULT_TARGET_SCHEMA) {
    if (isSystemSchema(schemaName)) {
        throw new AppError(
            400,
            "INVALID_SCHEMA",
            `Schema '${schemaName}' is a restricted PostgreSQL system schema`
        );
    }

    return withTargetReadOnly(async (client) => {
        const schemaExistsResult = await client.query(
            `
            SELECT n.nspname AS schema_name
            FROM pg_catalog.pg_namespace n
            WHERE n.nspname = $1
              AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
              AND n.nspname NOT LIKE 'pg_temp_%'
              AND n.nspname NOT LIKE 'pg_toast_temp_%'
            `,
            [schemaName]
        );

        if (schemaExistsResult.rows.length === 0) {
            throw new AppError(
                404,
                "SCHEMA_NOT_FOUND",
                `Target schema '${schemaName}' does not exist`
            );
        }

        const objectsResult = await client.query(
            `
            SELECT
                c.relname AS asset_name,
                CASE
                    WHEN c.relkind IN ('r', 'p') THEN 'TABLE'
                    WHEN c.relkind = 'v' THEN 'VIEW'
                END AS asset_type,
                CASE
                    WHEN c.relkind = 'v' THEN pg_catalog.pg_get_viewdef(c.oid, true)
                    ELSE NULL
                END AS view_definition,
                pg_catalog.obj_description(c.oid, 'pg_class') AS asset_comment
            FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n
                ON n.oid = c.relnamespace
            WHERE n.nspname = $1
              AND c.relkind IN ('r', 'p', 'v')
            ORDER BY asset_type ASC, c.relname ASC
            `,
            [schemaName]
        );

        if (objectsResult.rows.length === 0) {
            return {
                schema_name: schemaName,
                tables: [],
                views: [],
                primary_keys: [],
                foreign_keys: [],
                view_dependencies: [],
                summary: {
                    table_count: 0,
                    view_count: 0,
                    foreign_key_count: 0,
                    view_dependency_count: 0,
                    total_dependency_count: 0
                }
            };
        }

        const columnsResult = await client.query(
            `
            SELECT
                col.table_name AS asset_name,
                col.column_name,
                col.ordinal_position,
                CASE
                    WHEN col.character_maximum_length IS NOT NULL
                        THEN col.data_type || '(' || col.character_maximum_length || ')'
                    WHEN col.data_type = 'numeric' AND col.numeric_precision IS NOT NULL AND col.numeric_scale IS NOT NULL
                        THEN 'numeric(' || col.numeric_precision || ',' || col.numeric_scale || ')'
                    ELSE col.data_type
                END AS data_type,
                col.udt_name,
                col.character_maximum_length,
                col.numeric_precision,
                col.numeric_scale,
                (col.is_nullable = 'YES') AS is_nullable,
                col.column_default
            FROM information_schema.columns col
            WHERE col.table_schema = $1
            ORDER BY col.table_name ASC, col.ordinal_position ASC
            `,
            [schemaName]
        );

        const pkResult = await client.query(
            `
            SELECT
                cls.relname AS table_name,
                c.conname AS constraint_name,
                att.attname AS column_name,
                k.ordinality::integer AS key_position
            FROM pg_catalog.pg_constraint c
            JOIN pg_catalog.pg_class cls
                ON cls.oid = c.conrelid
            JOIN pg_catalog.pg_namespace n
                ON n.oid = cls.relnamespace
            CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinality)
            JOIN pg_catalog.pg_attribute att
                ON att.attrelid = cls.oid
               AND att.attnum = k.attnum
            WHERE c.contype = 'p'
              AND n.nspname = $1
            ORDER BY cls.relname ASC, k.ordinality ASC
            `,
            [schemaName]
        );

        const uniqueResult = await client.query(
            `
            SELECT
                cls.relname AS table_name,
                att.attname AS column_name,
                (array_length(c.conkey, 1) = 1) AS is_single_column_unique
            FROM pg_catalog.pg_constraint c
            JOIN pg_catalog.pg_class cls
                ON cls.oid = c.conrelid
            JOIN pg_catalog.pg_namespace n
                ON n.oid = cls.relnamespace
            CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinality)
            JOIN pg_catalog.pg_attribute att
                ON att.attrelid = cls.oid
               AND att.attnum = k.attnum
            WHERE c.contype = 'u'
              AND n.nspname = $1
            ORDER BY cls.relname ASC, c.conname ASC, k.ordinality ASC
            `,
            [schemaName]
        );

        // Parent (referenced / upstream) -> Child (referencing / downstream)
        // Supports composite FKs via unnest(conkey, confkey) and self-referencing FKs.
        const fkResult = await client.query(
            `
            SELECT
                c.conname AS constraint_name,
                up_ns.nspname AS upstream_schema,
                up_cls.relname AS upstream_table,
                up_att.attname AS upstream_column,
                dn_ns.nspname AS downstream_schema,
                dn_cls.relname AS downstream_table,
                dn_att.attname AS downstream_column,
                k.ordinality::integer AS key_position
            FROM pg_catalog.pg_constraint c
            JOIN pg_catalog.pg_class dn_cls
                ON dn_cls.oid = c.conrelid
            JOIN pg_catalog.pg_namespace dn_ns
                ON dn_ns.oid = dn_cls.relnamespace
            JOIN pg_catalog.pg_class up_cls
                ON up_cls.oid = c.confrelid
            JOIN pg_catalog.pg_namespace up_ns
                ON up_ns.oid = up_cls.relnamespace
            CROSS JOIN LATERAL unnest(c.conkey, c.confkey) WITH ORDINALITY AS k(dn_attnum, up_attnum, ordinality)
            JOIN pg_catalog.pg_attribute dn_att
                ON dn_att.attrelid = dn_cls.oid
               AND dn_att.attnum = k.dn_attnum
            JOIN pg_catalog.pg_attribute up_att
                ON up_att.attrelid = up_cls.oid
               AND up_att.attnum = k.up_attnum
            WHERE c.contype = 'f'
              AND dn_ns.nspname = $1
              AND up_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
            ORDER BY
                up_ns.nspname ASC,
                up_cls.relname ASC,
                dn_ns.nspname ASC,
                dn_cls.relname ASC,
                c.conname ASC,
                k.ordinality ASC
            `,
            [schemaName]
        );

        const viewDepsResult = await client.query(
            `
            SELECT DISTINCT
                ref_ns.nspname AS upstream_schema,
                ref_cls.relname AS upstream_asset,
                CASE
                    WHEN ref_cls.relkind IN ('r', 'p') THEN 'TABLE'
                    WHEN ref_cls.relkind = 'v' THEN 'VIEW'
                END AS upstream_asset_type,
                v_ns.nspname AS downstream_schema,
                v_cls.relname AS downstream_view,
                'VIEW_REFERENCE'::text AS dependency_type
            FROM pg_catalog.pg_depend d
            JOIN pg_catalog.pg_rewrite rw
                ON rw.oid = d.objid
            JOIN pg_catalog.pg_class v_cls
                ON v_cls.oid = rw.ev_class
            JOIN pg_catalog.pg_namespace v_ns
                ON v_ns.oid = v_cls.relnamespace
            JOIN pg_catalog.pg_class ref_cls
                ON ref_cls.oid = d.refobjid
            JOIN pg_catalog.pg_namespace ref_ns
                ON ref_ns.oid = ref_cls.relnamespace
            WHERE d.classid = 'pg_catalog.pg_rewrite'::regclass
              AND d.refclassid = 'pg_catalog.pg_class'::regclass
              AND d.deptype IN ('n', 'i')
              AND v_cls.relkind = 'v'
              AND ref_cls.relkind IN ('r', 'p', 'v')
              AND d.refobjid <> v_cls.oid
              AND v_ns.nspname = $1
              AND ref_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
            ORDER BY
                upstream_schema ASC,
                upstream_asset ASC,
                downstream_schema ASC,
                downstream_view ASC
            `,
            [schemaName]
        );

        const pkColumnSet = new Set();
        const pkMap = new Map();
        for (const row of pkResult.rows) {
            pkColumnSet.add(`${row.table_name}.${row.column_name}`);
            const pkKey = `${row.table_name}:${row.constraint_name}`;
            if (!pkMap.has(pkKey)) {
                pkMap.set(pkKey, {
                    table_name: row.table_name,
                    constraint_name: row.constraint_name,
                    columns: []
                });
            }
            pkMap.get(pkKey).columns.push(row.column_name);
        }

        const uniqueColumnSet = new Set();
        for (const row of uniqueResult.rows) {
            if (row.is_single_column_unique) {
                uniqueColumnSet.add(`${row.table_name}.${row.column_name}`);
            }
        }

        const fkColumnSet = new Set();
        const distinctFkEdges = new Set();
        const foreignKeys = fkResult.rows.map((row) => {
            if (row.downstream_schema === schemaName) {
                fkColumnSet.add(`${row.downstream_table}.${row.downstream_column}`);
            }
            distinctFkEdges.add(
                `${row.upstream_schema}.${row.upstream_table}->${row.downstream_schema}.${row.downstream_table}:${row.constraint_name}`
            );
            return {
                constraint_name: row.constraint_name,
                dependency_type: "FOREIGN_KEY",
                source_schema: row.upstream_schema,
                source_table: row.upstream_table,
                source_column: row.upstream_column,
                target_schema: row.downstream_schema,
                target_table: row.downstream_table,
                target_column: row.downstream_column,
                is_self_referencing:
                    row.upstream_schema === row.downstream_schema &&
                    row.upstream_table === row.downstream_table,
                key_position: Number(row.key_position)
            };
        });

        const columnsByAsset = new Map();
        for (const col of columnsResult.rows) {
            if (!columnsByAsset.has(col.asset_name)) {
                columnsByAsset.set(col.asset_name, []);
            }
            const key = `${col.asset_name}.${col.column_name}`;
            columnsByAsset.get(col.asset_name).push({
                column_name: col.column_name,
                data_type: col.data_type,
                udt_name: col.udt_name || null,
                is_nullable: Boolean(col.is_nullable),
                is_primary_key: pkColumnSet.has(key),
                is_unique: uniqueColumnSet.has(key),
                is_foreign_key: fkColumnSet.has(key),
                column_default: col.column_default ?? null,
                ordinal_position: Number(col.ordinal_position)
            });
        }

        const tables = [];
        const views = [];

        for (const obj of objectsResult.rows) {
            const columns = columnsByAsset.get(obj.asset_name) || [];
            const entry = {
                asset_name: obj.asset_name,
                asset_type: obj.asset_type,
                column_count: columns.length,
                columns
            };

            if (obj.asset_type === "VIEW") {
                entry.view_definition = obj.view_definition || null;
                views.push(entry);
            } else {
                tables.push(entry);
            }
        }

        const viewDependencies = viewDepsResult.rows.map((row) => ({
            dependency_type: row.dependency_type || "VIEW_REFERENCE",
            source_schema: row.upstream_schema,
            source_asset: row.upstream_asset,
            source_asset_type: row.upstream_asset_type,
            target_schema: row.downstream_schema,
            target_view: row.downstream_view
        }));

        const fkEdgeCount = distinctFkEdges.size;
        const viewDepCount = viewDependencies.length;

        return {
            schema_name: schemaName,
            tables,
            views,
            primary_keys: Array.from(pkMap.values()),
            foreign_keys: foreignKeys,
            view_dependencies: viewDependencies,
            summary: {
                table_count: tables.length,
                view_count: views.length,
                foreign_key_count: fkEdgeCount,
                view_dependency_count: viewDepCount,
                total_dependency_count: fkEdgeCount + viewDepCount
            }
        };
    });
}

module.exports = {
    DEFAULT_TARGET_SCHEMA,
    EXPECTED_APP_TABLES,
    isSystemSchema,
    getConnectionStatus,
    discoverSchema
};
