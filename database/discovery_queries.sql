-- ============================================================================
-- DataTrace AI - PostgreSQL Metadata Discovery Queries
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : ecommerce_db (or any target PostgreSQL database)
-- Role          : datatrace_reader (read-only) or PostgreSQL admin
--
-- IMPORTANT DESIGN PRINCIPLES:
--   1. Metadata Only: These queries inspect ONLY pg_catalog and
--      information_schema. They NEVER read actual business records.
--   2. Schema-Qualified Identity: Every query joins on schema name or
--      pg_class.oid + pg_namespace.nspname so tables with identical names in
--      different schemas (e.g., sales.orders vs archive.orders) never collide.
--   3. System Schema Exclusion: Built-in schemas (pg_catalog,
--      information_schema, pg_toast, pg_temp_*, pg_toast_temp_*) are excluded.
--   4. Dependency Direction: Foreign key dependencies are always emitted as:
--        upstream (Referenced / Parent table) -> downstream (Referencing / Child table)
--      Example:
--        public.customers -> public.orders -> public.order_items
--      Note: Foreign key dependencies represent STRUCTURAL schema dependencies
--      defined by constraints, NOT verified runtime data flow or ETL lineage.
--   5. View Dependencies: Discovered via pg_depend + pg_rewrite (Query 8).
--      PostgreSQL records SQL view dependencies natively, but does NOT track
--      dynamic SQL inside PL/pgSQL functions or external application queries.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Query 1: Discover User-Defined Schemas
-- pgAdmin: runnable as-is
-- Backend: no parameters required
-- ----------------------------------------------------------------------------
SELECT
    n.nspname AS schema_name,
    pg_catalog.pg_get_userbyid(n.nspowner) AS schema_owner
FROM pg_catalog.pg_namespace n
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname;


-- ----------------------------------------------------------------------------
-- Query 2: Discover Tables and Views (with optional view definition)
-- pgAdmin: runnable as-is
-- Backend (pg): optionally add "AND n.nspname = $1" to scope to one schema
-- Notes: relkind 'r' = ordinary table, 'p' = partitioned table, 'v' = view
-- ----------------------------------------------------------------------------
SELECT
    n.nspname AS schema_name,
    c.relname AS asset_name,
    CASE
        WHEN c.relkind IN ('r', 'p') THEN 'TABLE'
        WHEN c.relkind = 'v'         THEN 'VIEW'
    END AS asset_type,
    CASE
        WHEN c.relkind = 'v' THEN pg_catalog.pg_get_viewdef(c.oid, true)
        ELSE NULL
    END AS view_definition,
    pg_catalog.obj_description(c.oid, 'pg_class') AS asset_comment
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n
    ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p', 'v')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, asset_type, c.relname;


-- ----------------------------------------------------------------------------
-- Query 3: Discover Columns (Name, Position, Data Type, Nullability, Default)
-- pgAdmin: runnable as-is (filters out system schemas)
-- Backend (pg): filter by specific asset using:
--   WHERE col.table_schema = $1 AND col.table_name = $2
-- ----------------------------------------------------------------------------
SELECT
    col.table_schema AS schema_name,
    col.table_name   AS asset_name,
    col.column_name,
    col.ordinal_position,
    col.data_type,
    col.udt_name,
    col.character_maximum_length,
    col.numeric_precision,
    col.numeric_scale,
    (col.is_nullable = 'YES') AS is_nullable,
    col.column_default
FROM information_schema.columns col
WHERE col.table_schema NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND col.table_schema NOT LIKE 'pg_temp_%'
  AND col.table_schema NOT LIKE 'pg_toast_temp_%'
ORDER BY col.table_schema, col.table_name, col.ordinal_position;


-- ----------------------------------------------------------------------------
-- Query 4: Discover Primary Keys (supports single and composite PKs)
-- pgAdmin: runnable as-is
-- Backend (pg): optionally filter with "AND n.nspname = $1 AND cls.relname = $2"
-- ----------------------------------------------------------------------------
SELECT
    n.nspname       AS schema_name,
    cls.relname     AS table_name,
    c.conname       AS constraint_name,
    att.attname     AS column_name,
    k.ordinality    AS key_position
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
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, cls.relname, k.ordinality;


-- ----------------------------------------------------------------------------
-- Query 5: Discover Unique Constraints (supports single and composite UNIQUEs)
-- pgAdmin: runnable as-is
-- Backend (pg): used to populate asset_columns.is_unique
-- Important:
--   A composite unique constraint (key_column_count > 1, e.g.,
--   uq_order_items_order_product on (order_id, product_id)) does NOT imply
--   that each individual column is unique on its own. Only rows where
--   is_single_column_unique = TRUE should set asset_columns.is_unique = TRUE.
-- ----------------------------------------------------------------------------
SELECT
    n.nspname                        AS schema_name,
    cls.relname                      AS table_name,
    c.conname                        AS constraint_name,
    att.attname                      AS column_name,
    k.ordinality                     AS key_position,
    array_length(c.conkey, 1)        AS key_column_count,
    (array_length(c.conkey, 1) = 1)  AS is_single_column_unique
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
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname NOT LIKE 'pg_temp_%'
  AND n.nspname NOT LIKE 'pg_toast_temp_%'
ORDER BY n.nspname, cls.relname, c.conname, k.ordinality;


-- ----------------------------------------------------------------------------
-- Query 6: Discover Foreign Keys & Composite FK Column Mappings (Column-Level)
-- pgAdmin: runnable as-is
-- Direction:
--   upstream_*   = Referenced (parent) table & column
--   downstream_* = Referencing (child) table & column
-- Technical notes:
--   1. unnest(c.conkey, c.confkey) WITH ORDINALITY pairs each referencing column
--      with its exact corresponding referenced column by position, preventing
--      Cartesian duplicates on composite foreign keys.
--   2. A single column may participate in multiple foreign key constraints.
--      All FK constraints are preserved in asset_dependencies (via
--      constraint_name + column_mappings), whereas asset_columns stores a
--      single-column indicator and primary FK summary.
-- ----------------------------------------------------------------------------
SELECT
    c.conname       AS fk_constraint_name,
    up_ns.nspname   AS upstream_schema,
    up_cls.relname  AS upstream_table,
    up_att.attname  AS upstream_column,
    dn_ns.nspname   AS downstream_schema,
    dn_cls.relname  AS downstream_table,
    dn_att.attname  AS downstream_column,
    k.ordinality    AS key_position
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
  AND up_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND dn_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
ORDER BY
    upstream_schema,
    upstream_table,
    downstream_schema,
    downstream_table,
    c.conname,
    k.ordinality;


-- ----------------------------------------------------------------------------
-- Query 7: Schema-Qualified Foreign Key Dependency Edges (Edge-Level for Lineage)
-- pgAdmin: runnable as-is
-- Output maps directly to datatrace_db.public.asset_dependencies:
--   upstream_schema.upstream_table -> downstream_schema.downstream_table
--   with column_mappings JSONB array for single or composite FKs.
-- ----------------------------------------------------------------------------
SELECT
    up_ns.nspname   AS upstream_schema,
    up_cls.relname  AS upstream_table,
    dn_ns.nspname   AS downstream_schema,
    dn_cls.relname  AS downstream_table,
    'FOREIGN_KEY'::text AS dependency_type,
    c.conname       AS constraint_name,
    jsonb_agg(
        jsonb_build_object(
            'upstream_column',   up_att.attname,
            'downstream_column', dn_att.attname,
            'position',          k.ordinality
        )
        ORDER BY k.ordinality
    ) AS column_mappings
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
  AND up_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND dn_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
GROUP BY
    c.oid,
    c.conname,
    up_ns.nspname,
    up_cls.relname,
    dn_ns.nspname,
    dn_cls.relname
ORDER BY
    upstream_schema,
    upstream_table,
    downstream_schema,
    downstream_table,
    c.conname;


-- ----------------------------------------------------------------------------
-- Query 8: Discover View Dependencies (Table/View -> Dependent View)
-- pgAdmin: runnable as-is
-- Behavior & Limitations:
--   - Uses pg_rewrite + pg_depend to find every table or view referenced by
--     a SQL view's _RETURN rule.
--   - Emits direction: upstream (referenced relation) -> downstream (view).
--   - Limitation: Tracks static SQL dependencies stored in pg_depend for views;
--     does NOT capture dynamic SQL inside PL/pgSQL functions/procedures or
--     external application queries.
-- ----------------------------------------------------------------------------
SELECT DISTINCT
    ref_ns.nspname   AS upstream_schema,
    ref_cls.relname  AS upstream_asset,
    CASE
        WHEN ref_cls.relkind IN ('r', 'p') THEN 'TABLE'
        WHEN ref_cls.relkind = 'v'         THEN 'VIEW'
    END AS upstream_asset_type,
    v_ns.nspname     AS downstream_schema,
    v_cls.relname    AS downstream_view,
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
  AND v_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND ref_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
ORDER BY
    upstream_schema,
    upstream_asset,
    downstream_schema,
    downstream_view;


-- ----------------------------------------------------------------------------
-- Query 9: Example Parameterized Query Pattern for Node.js (pg driver)
-- Do NOT run the commented block directly in pgAdmin because $1/$2 are
-- Node.js pg bind parameters. Shown here as the exact template for
-- backend/services/schemaDiscovery.js.
-- ----------------------------------------------------------------------------
/*
const result = await targetPool.query(
  `
  SELECT
      col.table_schema AS schema_name,
      col.table_name   AS asset_name,
      col.column_name,
      col.ordinal_position,
      col.data_type,
      col.udt_name,
      col.character_maximum_length,
      col.numeric_precision,
      col.numeric_scale,
      (col.is_nullable = 'YES') AS is_nullable,
      col.column_default
  FROM information_schema.columns col
  WHERE col.table_schema = $1
    AND col.table_name   = $2
  ORDER BY col.ordinal_position;
  `,
  [schemaName, assetName]
);
*/
