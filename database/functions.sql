-- ============================================================================
-- DataTrace AI - Application Database Functions (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool or psql
--
-- Functions defined in this script:
--   1. public.get_source_summary(p_source_id INTEGER)
--   2. public.get_asset_dependencies(p_source_id INTEGER, p_asset_id INTEGER)
--   3. public.get_downstream_assets(p_source_id INTEGER, p_asset_id INTEGER)
--   4. public.get_risk_summary(p_source_id INTEGER)
--
-- Security & Design Notes:
--   - All functions are read-only and marked STABLE (results depend on current
--     table snapshots and do not modify database state).
--   - All functions use SECURITY INVOKER so PostgreSQL enforces the caller's
--     own permissions (e.g., datatrace_app) rather than elevating privileges.
--   - Default PUBLIC execute permissions are revoked; EXECUTE is granted only
--     to datatrace_app for each exact function signature.
--   - All object references are schema-qualified (public.*).
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. public.get_source_summary(p_source_id INTEGER)
-- Purpose:
--   Returns registered source metadata along with counts of active tables,
--   active views, active columns (on active assets), and active dependencies
--   (where both upstream and downstream endpoint assets are active).
--
-- Why scalar subqueries instead of multi-table JOINs?
--   Joining one source to many assets, many columns, and many dependencies in
--   a single SELECT creates a Cartesian product that inflates COUNT(*) totals.
--   Computing each metric in its own scalar subquery guarantees exact counts.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_source_summary(p_source_id INTEGER)
RETURNS TABLE (
    source_id                INTEGER,
    source_name              VARCHAR(120),
    db_engine                VARCHAR(30),
    host                     VARCHAR(255),
    port                     INTEGER,
    database_name            VARCHAR(120),
    default_schema           VARCHAR(120),
    status                   VARCHAR(20),
    last_connected_at        TIMESTAMPTZ,
    last_discovered_at       TIMESTAMPTZ,
    active_table_count       INTEGER,
    active_view_count        INTEGER,
    active_column_count      INTEGER,
    active_dependency_count  INTEGER
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
    SELECT
        ds.source_id,
        ds.source_name,
        ds.db_engine,
        ds.host,
        ds.port,
        ds.database_name,
        ds.default_schema,
        ds.status,
        ds.last_connected_at,
        ds.last_discovered_at,
        (
            SELECT COUNT(*)::INTEGER
            FROM public.data_assets da
            WHERE da.source_id = ds.source_id
              AND da.is_active = TRUE
              AND da.asset_type = 'TABLE'
        ) AS active_table_count,
        (
            SELECT COUNT(*)::INTEGER
            FROM public.data_assets da
            WHERE da.source_id = ds.source_id
              AND da.is_active = TRUE
              AND da.asset_type = 'VIEW'
        ) AS active_view_count,
        (
            SELECT COUNT(*)::INTEGER
            FROM public.asset_columns ac
            JOIN public.data_assets da
              ON da.asset_id = ac.asset_id
            WHERE da.source_id = ds.source_id
              AND da.is_active = TRUE
              AND ac.is_active = TRUE
        ) AS active_column_count,
        (
            SELECT COUNT(*)::INTEGER
            FROM public.asset_dependencies ad
            JOIN public.data_assets up_a
              ON up_a.source_id = ad.source_id
             AND up_a.asset_id = ad.upstream_asset_id
            JOIN public.data_assets dn_a
              ON dn_a.source_id = ad.source_id
             AND dn_a.asset_id = ad.downstream_asset_id
            WHERE ad.source_id = ds.source_id
              AND ad.is_active = TRUE
              AND up_a.is_active = TRUE
              AND dn_a.is_active = TRUE
        ) AS active_dependency_count
    FROM public.data_sources ds
    WHERE ds.source_id = p_source_id;
$$;


-- ============================================================================
-- 2. public.get_asset_dependencies(p_source_id INTEGER, p_asset_id INTEGER)
-- Purpose:
--   Returns all direct (1-hop) active UPSTREAM and DOWNSTREAM dependencies
--   for a given active asset within the specified source.
--
-- Direction meaning (relative to p_asset_id):
--   - 'UPSTREAM'   : p_asset_id depends on the returned upstream asset
--                    (ad.downstream_asset_id = p_asset_id).
--   - 'DOWNSTREAM' : the returned downstream asset depends on p_asset_id
--                    (ad.upstream_asset_id = p_asset_id).
--
-- Source isolation:
--   Checks source_id on asset_dependencies and both joined data_assets rows.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_asset_dependencies(
    p_source_id INTEGER,
    p_asset_id  INTEGER
)
RETURNS TABLE (
    dependency_id           INTEGER,
    direction               VARCHAR(12),
    related_asset_id        INTEGER,
    related_schema_name     VARCHAR(120),
    related_asset_name      VARCHAR(120),
    related_asset_type      VARCHAR(20),
    related_criticality     VARCHAR(10),
    upstream_asset_id       INTEGER,
    upstream_schema_name    VARCHAR(120),
    upstream_asset_name     VARCHAR(120),
    downstream_asset_id     INTEGER,
    downstream_schema_name  VARCHAR(120),
    downstream_asset_name   VARCHAR(120),
    dependency_type         VARCHAR(20),
    constraint_name         VARCHAR(120),
    confidence_level        VARCHAR(20),
    column_mappings         JSONB
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
    -- Direct UPSTREAM dependencies (assets that p_asset_id depends on)
    SELECT
        ad.dependency_id,
        'UPSTREAM'::VARCHAR(12)    AS direction,
        up_a.asset_id              AS related_asset_id,
        up_a.schema_name           AS related_schema_name,
        up_a.asset_name            AS related_asset_name,
        up_a.asset_type            AS related_asset_type,
        up_a.criticality           AS related_criticality,
        up_a.asset_id              AS upstream_asset_id,
        up_a.schema_name           AS upstream_schema_name,
        up_a.asset_name            AS upstream_asset_name,
        dn_a.asset_id              AS downstream_asset_id,
        dn_a.schema_name           AS downstream_schema_name,
        dn_a.asset_name            AS downstream_asset_name,
        ad.dependency_type,
        ad.constraint_name,
        ad.confidence_level,
        ad.column_mappings
    FROM public.asset_dependencies ad
    JOIN public.data_assets up_a
      ON up_a.source_id = ad.source_id
     AND up_a.asset_id = ad.upstream_asset_id
    JOIN public.data_assets dn_a
      ON dn_a.source_id = ad.source_id
     AND dn_a.asset_id = ad.downstream_asset_id
    WHERE ad.source_id = p_source_id
      AND ad.downstream_asset_id = p_asset_id
      AND ad.is_active = TRUE
      AND up_a.is_active = TRUE
      AND dn_a.is_active = TRUE

    UNION ALL

    -- Direct DOWNSTREAM dependencies (assets that depend on p_asset_id)
    SELECT
        ad.dependency_id,
        'DOWNSTREAM'::VARCHAR(12)  AS direction,
        dn_a.asset_id              AS related_asset_id,
        dn_a.schema_name           AS related_schema_name,
        dn_a.asset_name            AS related_asset_name,
        dn_a.asset_type            AS related_asset_type,
        dn_a.criticality           AS related_criticality,
        up_a.asset_id              AS upstream_asset_id,
        up_a.schema_name           AS upstream_schema_name,
        up_a.asset_name            AS upstream_asset_name,
        dn_a.asset_id              AS downstream_asset_id,
        dn_a.schema_name           AS downstream_schema_name,
        dn_a.asset_name            AS downstream_asset_name,
        ad.dependency_type,
        ad.constraint_name,
        ad.confidence_level,
        ad.column_mappings
    FROM public.asset_dependencies ad
    JOIN public.data_assets up_a
      ON up_a.source_id = ad.source_id
     AND up_a.asset_id = ad.upstream_asset_id
    JOIN public.data_assets dn_a
      ON dn_a.source_id = ad.source_id
     AND dn_a.asset_id = ad.downstream_asset_id
    WHERE ad.source_id = p_source_id
      AND ad.upstream_asset_id = p_asset_id
      AND ad.is_active = TRUE
      AND up_a.is_active = TRUE
      AND dn_a.is_active = TRUE

    ORDER BY
        direction,
        related_schema_name,
        related_asset_name,
        dependency_type,
        dependency_id;
$$;


-- ============================================================================
-- 3. public.get_downstream_assets(p_source_id INTEGER, p_asset_id INTEGER)
-- Purpose:
--   Supplementary SQL validation and demonstration utility that performs a
--   cycle-safe Breadth-First Search (BFS) downstream from p_asset_id.
--   (Complements, and does NOT replace, the Node.js backend BFS engine.)
--
-- Why iterative level-by-level BFS instead of unbounded path recursion?
--   In graphs with diamond paths (multiple paths reaching the same asset),
--   naive path-tracking recursive CTEs enumerate every path separately, which
--   can grow exponentially. Level-by-level BFS with a global visited array
--   visits each downstream asset at most once, guarantees minimum hop_distance,
--   handles self-references and cycles safely, and excludes the start asset.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_downstream_assets(
    p_source_id INTEGER,
    p_asset_id  INTEGER
)
RETURNS TABLE (
    asset_id      INTEGER,
    schema_name   VARCHAR(120),
    asset_name    VARCHAR(120),
    asset_type    VARCHAR(20),
    criticality   VARCHAR(10),
    hop_distance  INTEGER,
    impact_type   VARCHAR(10)
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
    v_visited       INTEGER[];
    v_frontier      INTEGER[];
    v_next_frontier INTEGER[];
    v_depth         INTEGER := 0;
BEGIN
    -- Return empty result set for NULL inputs, missing assets, inactive assets,
    -- or assets that do not belong to p_source_id.
    IF p_source_id IS NULL OR p_asset_id IS NULL THEN
        RETURN;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.data_assets da
        WHERE da.source_id = p_source_id
          AND da.asset_id = p_asset_id
          AND da.is_active = TRUE
    ) THEN
        RETURN;
    END IF;

    -- Seed visited and frontier with the starting asset so it is excluded
    -- from results even if a self-reference or multi-hop cycle loops back.
    v_visited  := ARRAY[p_asset_id];
    v_frontier := ARRAY[p_asset_id];

    WHILE COALESCE(cardinality(v_frontier), 0) > 0 LOOP
        v_depth := v_depth + 1;

        -- Discover the deduplicated set of unvisited active downstream assets
        -- reachable in one additional hop from the current frontier.
        SELECT COALESCE(array_agg(DISTINCT ad.downstream_asset_id), ARRAY[]::INTEGER[])
        INTO v_next_frontier
        FROM public.asset_dependencies ad
        JOIN public.data_assets up_a
          ON up_a.source_id = ad.source_id
         AND up_a.asset_id = ad.upstream_asset_id
        JOIN public.data_assets dn_a
          ON dn_a.source_id = ad.source_id
         AND dn_a.asset_id = ad.downstream_asset_id
        WHERE ad.source_id = p_source_id
          AND ad.is_active = TRUE
          AND up_a.is_active = TRUE
          AND dn_a.is_active = TRUE
          AND ad.upstream_asset_id = ANY(v_frontier)
          AND NOT (ad.downstream_asset_id = ANY(v_visited));

        EXIT WHEN COALESCE(cardinality(v_next_frontier), 0) = 0;

        v_visited := v_visited || v_next_frontier;

        RETURN QUERY
        SELECT
            da.asset_id,
            da.schema_name,
            da.asset_name,
            da.asset_type,
            da.criticality,
            v_depth AS hop_distance,
            CASE
                WHEN v_depth = 1 THEN 'DIRECT'::VARCHAR(10)
                ELSE 'INDIRECT'::VARCHAR(10)
            END AS impact_type
        FROM public.data_assets da
        WHERE da.source_id = p_source_id
          AND da.is_active = TRUE
          AND da.asset_id = ANY(v_next_frontier)
        ORDER BY da.schema_name, da.asset_name;

        v_frontier := v_next_frontier;
    END LOOP;
END;
$$;


-- ============================================================================
-- 4. public.get_risk_summary(p_source_id INTEGER)
-- Purpose:
--   Summarizes stored risk assessments for a given source without modifying or
--   recalculating stored risk_score / risk_level values.
--
-- Empty result set handling:
--   Aggregating without GROUP BY ensures PostgreSQL always returns 1 summary
--   row with zero counts (0) and average_risk_score = 0.00 when a source has
--   no recorded assessments or when p_source_id does not match any source.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_risk_summary(p_source_id INTEGER)
RETURNS TABLE (
    source_id           INTEGER,
    source_name         VARCHAR(120),
    total_assessments   INTEGER,
    low_count           INTEGER,
    medium_count        INTEGER,
    high_count          INTEGER,
    average_risk_score  NUMERIC(5, 2),
    latest_assessed_at  TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
    SELECT
        p_source_id AS source_id,
        (
            SELECT ds.source_name
            FROM public.data_sources ds
            WHERE ds.source_id = p_source_id
        ) AS source_name,
        COUNT(ra.assessment_id)::INTEGER                            AS total_assessments,
        COUNT(*) FILTER (WHERE ra.risk_level = 'LOW')::INTEGER      AS low_count,
        COUNT(*) FILTER (WHERE ra.risk_level = 'MEDIUM')::INTEGER   AS medium_count,
        COUNT(*) FILTER (WHERE ra.risk_level = 'HIGH')::INTEGER     AS high_count,
        COALESCE(ROUND(AVG(ra.risk_score), 2), 0.00)::NUMERIC(5, 2) AS average_risk_score,
        MAX(ra.assessed_at)                                         AS latest_assessed_at
    FROM public.proposed_changes pc
    JOIN public.risk_assessments ra
      ON ra.change_id = pc.change_id
    WHERE pc.source_id = p_source_id;
$$;


-- ============================================================================
-- Function Execution Permissions (Least Privilege)
-- Revoke default PUBLIC execute access and grant only to datatrace_app.
-- ============================================================================
REVOKE ALL ON FUNCTION public.get_source_summary(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_source_summary(INTEGER) TO datatrace_app;

REVOKE ALL ON FUNCTION public.get_asset_dependencies(INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_asset_dependencies(INTEGER, INTEGER) TO datatrace_app;

REVOKE ALL ON FUNCTION public.get_downstream_assets(INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_downstream_assets(INTEGER, INTEGER) TO datatrace_app;

REVOKE ALL ON FUNCTION public.get_risk_summary(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_risk_summary(INTEGER) TO datatrace_app;

COMMIT;


-- ============================================================================
-- Commented Example Calls & Expected Edge-Case Behavior (Run in datatrace_db)
-- ============================================================================
--
-- 1) Source summary (valid source vs. empty/missing source):
--    SELECT * FROM public.get_source_summary(1);
--    -- Expected when source_id = 1 exists with no discovered assets yet:
--    --   1 row with source metadata and active_*_count = 0.
--    SELECT * FROM public.get_source_summary(99999);
--    -- Expected when source_id = 99999 does not exist:
--    --   0 rows returned.
--
-- 2) Direct asset dependencies (source-isolated, active-only):
--    SELECT * FROM public.get_asset_dependencies(1, 1);
--    -- Expected: returns direct 'UPSTREAM' and 'DOWNSTREAM' edges for asset 1
--    --   in source 1. If asset 1 belongs to another source or is inactive,
--    --   0 rows are returned. Self-references appear once as 'UPSTREAM' and
--    --   once as 'DOWNSTREAM'.
--
-- 3) Cycle-safe downstream traversal (cycles, self-references, multiple paths):
--    SELECT * FROM public.get_downstream_assets(1, 1);
--    -- Expected:
--    --   * Self-reference (A -> A) or cycle (A -> B -> A): A is excluded from
--    --     the results and traversal terminates without infinite loops.
--    --   * Multiple paths (A -> D at depth 1 and A -> B -> D at depth 2):
--    --     D appears once with hop_distance = 1 and impact_type = 'DIRECT'.
--    --   * Multi-hop diamond (A -> B -> E and A -> C -> E):
--    --     E appears once with hop_distance = 2 and impact_type = 'INDIRECT'.
--    --   * Invalid source/asset ID or inactive asset: 0 rows returned.
--
-- 4) Risk assessment summary (populated vs. empty source):
--    SELECT * FROM public.get_risk_summary(1);
--    -- Expected when no assessments exist yet (or invalid source_id = 99999):
--    --   1 row with total_assessments = 0, low_count = 0, medium_count = 0,
--    --   high_count = 0, average_risk_score = 0.00, latest_assessed_at = NULL.
--
-- 5) Permission verification query (verify EXECUTE grants in datatrace_db):
--    SELECT
--        p.proname AS function_name,
--        pg_catalog.pg_get_function_identity_arguments(p.oid) AS args,
--        p.prosecdef AS is_security_definer,
--        p.provolatile AS volatility,
--        has_function_privilege('datatrace_app', p.oid, 'EXECUTE') AS app_can_execute,
--        has_function_privilege('PUBLIC', p.oid, 'EXECUTE') AS public_can_execute
--    FROM pg_catalog.pg_proc p
--    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname = 'public'
--      AND p.proname IN (
--          'get_source_summary',
--          'get_asset_dependencies',
--          'get_downstream_assets',
--          'get_risk_summary'
--      )
--    ORDER BY p.proname;
