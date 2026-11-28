const pool = require("../config/db");
const { AppError } = require("../middleware/errorHandler");

const DEFAULT_TARGET_SCHEMA = "demo_company";
const EXCLUDED_SYSTEM_SCHEMAS = new Set([
    "information_schema",
    "pg_catalog",
    "pg_toast"
]);
const METADATA_SCHEMA = "datatrace";

function isRestrictedSchema(schemaName) {
    return (
        EXCLUDED_SYSTEM_SCHEMAS.has(schemaName) ||
        schemaName === METADATA_SCHEMA ||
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
 * Retrieves live PostgreSQL connection status, version, and user-defined target schemas.
 */
async function getConnectionStatus() {
    let infoResult;
    let schemasResult;

    try {
        infoResult = await pool.query(`
            SELECT
                current_database() AS database,
                current_user AS username,
                version() AS raw_version,
                NOW() AS server_time
        `);

        schemasResult = await pool.query(`
            SELECT schema_name
            FROM information_schema.schemata
            WHERE schema_name NOT IN ('information_schema', 'pg_catalog', 'pg_toast')
              AND schema_name NOT LIKE 'pg_temp_%'
              AND schema_name NOT LIKE 'pg_toast_temp_%'
            ORDER BY schema_name ASC
        `);
    } catch (error) {
        console.error("PostgreSQL connection status error:", error.message);
        throw new AppError(
            500,
            "DB_CONNECTION_ERROR",
            "Unable to connect to PostgreSQL database"
        );
    }

    const dbInfo = infoResult.rows[0] || {};
    const discoveredSchemas = schemasResult.rows.map((row) => row.schema_name);
    const metadataSchemaReady = discoveredSchemas.includes(METADATA_SCHEMA);
    const availableSchemas = discoveredSchemas.filter(
        (name) => !isRestrictedSchema(name)
    );

    return {
        connected: true,
        database: dbInfo.database,
        username: dbInfo.username,
        postgres_version: formatPostgresVersion(dbInfo.raw_version),
        server_time: dbInfo.server_time,
        available_schemas: availableSchemas,
        metadata_schema_ready: metadataSchemaReady
    };
}

/**
 * Live-discovers tables, views, columns, primary keys, foreign keys, and view
 * dependencies for a target schema using information_schema and pg_catalog.
 *
 * @param {string} [schemaName=DEFAULT_TARGET_SCHEMA]
 */
async function discoverSchema(schemaName = DEFAULT_TARGET_SCHEMA) {
    if (isRestrictedSchema(schemaName)) {
        throw new AppError(
            400,
            "INVALID_SCHEMA",
            `Schema '${schemaName}' is a restricted system or internal schema`
        );
    }

    const schemaExistsResult = await pool.query(
        `
        SELECT schema_name
        FROM information_schema.schemata
        WHERE schema_name = $1
          AND schema_name NOT IN ('information_schema', 'pg_catalog', 'pg_toast', 'datatrace')
          AND schema_name NOT LIKE 'pg_temp_%'
          AND schema_name NOT LIKE 'pg_toast_temp_%'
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

    const objectsResult = await pool.query(
        `
        SELECT
            table_name AS asset_name,
            CASE
                WHEN table_type = 'BASE TABLE' THEN 'TABLE'
                WHEN table_type = 'VIEW' THEN 'VIEW'
                ELSE table_type
            END AS asset_type
        FROM information_schema.tables
        WHERE table_schema = $1
          AND table_type IN ('BASE TABLE', 'VIEW')
        ORDER BY asset_type ASC, table_name ASC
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
            view_dependencies: []
        };
    }

    const [columnsResult, pkResult, fkResult, viewDepsResult] = await Promise.all([
        pool.query(
            `
            SELECT
                c.table_name,
                c.column_name,
                CASE
                    WHEN c.character_maximum_length IS NOT NULL
                        THEN c.data_type || '(' || c.character_maximum_length || ')'
                    WHEN c.data_type = 'numeric' AND c.numeric_precision IS NOT NULL AND c.numeric_scale IS NOT NULL
                        THEN 'numeric(' || c.numeric_precision || ',' || c.numeric_scale || ')'
                    ELSE c.data_type
                END AS data_type,
                (c.is_nullable = 'YES') AS is_nullable,
                c.column_default,
                c.ordinal_position
            FROM information_schema.columns c
            WHERE c.table_schema = $1
            ORDER BY c.table_name ASC, c.ordinal_position ASC
            `,
            [schemaName]
        ),
        pool.query(
            `
            SELECT
                cls.relname AS table_name,
                con.conname AS constraint_name,
                att.attname AS column_name,
                ord.key_position::integer AS key_position
            FROM pg_catalog.pg_constraint con
            JOIN pg_catalog.pg_class cls ON cls.oid = con.conrelid
            JOIN pg_catalog.pg_namespace ns ON ns.oid = cls.relnamespace
            CROSS JOIN LATERAL UNNEST(con.conkey) WITH ORDINALITY AS ord(attnum, key_position)
            JOIN pg_catalog.pg_attribute att
              ON att.attrelid = con.conrelid
             AND att.attnum = ord.attnum
            WHERE ns.nspname = $1
              AND con.contype = 'p'
            ORDER BY cls.relname ASC, ord.key_position ASC
            `,
            [schemaName]
        ),
        pool.query(
            `
            SELECT
                con.conname AS constraint_name,
                src_ns.nspname AS source_schema,
                src_cls.relname AS source_table,
                src_att.attname AS source_column,
                tgt_ns.nspname AS target_schema,
                tgt_cls.relname AS target_table,
                tgt_att.attname AS target_column,
                ord.key_position::integer AS key_position
            FROM pg_catalog.pg_constraint con
            JOIN pg_catalog.pg_class tgt_cls ON tgt_cls.oid = con.conrelid
            JOIN pg_catalog.pg_namespace tgt_ns ON tgt_ns.oid = tgt_cls.relnamespace
            JOIN pg_catalog.pg_class src_cls ON src_cls.oid = con.confrelid
            JOIN pg_catalog.pg_namespace src_ns ON src_ns.oid = src_cls.relnamespace
            CROSS JOIN LATERAL UNNEST(con.conkey, con.confkey) WITH ORDINALITY AS ord(tgt_attnum, src_attnum, key_position)
            JOIN pg_catalog.pg_attribute tgt_att
              ON tgt_att.attrelid = tgt_cls.oid
             AND tgt_att.attnum = ord.tgt_attnum
            JOIN pg_catalog.pg_attribute src_att
              ON src_att.attrelid = src_cls.oid
             AND src_att.attnum = ord.src_attnum
            WHERE tgt_ns.nspname = $1
              AND con.contype = 'f'
            ORDER BY tgt_cls.relname ASC, con.conname ASC, ord.key_position ASC
            `,
            [schemaName]
        ),
        pool.query(
            `
            SELECT DISTINCT
                src_ns.nspname AS source_schema,
                src_cls.relname AS source_asset,
                CASE
                    WHEN src_cls.relkind IN ('r', 'p') THEN 'TABLE'
                    WHEN src_cls.relkind = 'v' THEN 'VIEW'
                    ELSE 'OTHER'
                END AS source_asset_type,
                tgt_ns.nspname AS target_schema,
                tgt_cls.relname AS target_view
            FROM pg_catalog.pg_depend dep
            JOIN pg_catalog.pg_rewrite rw
              ON rw.oid = dep.objid
             AND dep.classid = 'pg_catalog.pg_rewrite'::regclass
            JOIN pg_catalog.pg_class tgt_cls
              ON tgt_cls.oid = rw.ev_class
            JOIN pg_catalog.pg_namespace tgt_ns
              ON tgt_ns.oid = tgt_cls.relnamespace
            JOIN pg_catalog.pg_class src_cls
              ON src_cls.oid = dep.refobjid
             AND dep.refclassid = 'pg_catalog.pg_class'::regclass
            JOIN pg_catalog.pg_namespace src_ns
              ON src_ns.oid = src_cls.relnamespace
            WHERE tgt_ns.nspname = $1
              AND tgt_cls.relkind = 'v'
              AND src_cls.oid <> tgt_cls.oid
              AND src_cls.relkind IN ('r', 'p', 'v')
              AND src_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
            ORDER BY tgt_cls.relname ASC, src_cls.relname ASC
            `,
            [schemaName]
        )
    ]);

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

    const fkColumnSet = new Set();
    const foreignKeys = fkResult.rows.map((row) => {
        if (row.target_schema === schemaName) {
            fkColumnSet.add(`${row.target_table}.${row.target_column}`);
        }
        return {
            constraint_name: row.constraint_name,
            source_schema: row.source_schema,
            source_table: row.source_table,
            source_column: row.source_column,
            target_schema: row.target_schema,
            target_table: row.target_table,
            target_column: row.target_column,
            key_position: Number(row.key_position)
        };
    });

    const columnsByTable = new Map();
    for (const col of columnsResult.rows) {
        if (!columnsByTable.has(col.table_name)) {
            columnsByTable.set(col.table_name, []);
        }
        const key = `${col.table_name}.${col.column_name}`;
        columnsByTable.get(col.table_name).push({
            column_name: col.column_name,
            data_type: col.data_type,
            is_nullable: Boolean(col.is_nullable),
            is_primary_key: pkColumnSet.has(key),
            is_foreign_key: fkColumnSet.has(key),
            column_default: col.column_default ?? null,
            ordinal_position: Number(col.ordinal_position)
        });
    }

    const tables = [];
    const views = [];

    for (const obj of objectsResult.rows) {
        const columns = columnsByTable.get(obj.asset_name) || [];
        const assetEntry = {
            asset_name: obj.asset_name,
            asset_type: obj.asset_type,
            column_count: columns.length,
            columns
        };

        if (obj.asset_type === "VIEW") {
            views.push(assetEntry);
        } else {
            tables.push(assetEntry);
        }
    }

    const viewDependencies = viewDepsResult.rows.map((row) => ({
        source_schema: row.source_schema,
        source_asset: row.source_asset,
        source_asset_type: row.source_asset_type,
        target_schema: row.target_schema,
        target_view: row.target_view
    }));

    return {
        schema_name: schemaName,
        tables,
        views,
        primary_keys: Array.from(pkMap.values()),
        foreign_keys: foreignKeys,
        view_dependencies: viewDependencies
    };
}

module.exports = {
    DEFAULT_TARGET_SCHEMA,
    isRestrictedSchema,
    getConnectionStatus,
    discoverSchema
};
