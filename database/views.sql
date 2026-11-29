-- ============================================================================
-- DataTrace AI - Application Reporting Views (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool or psql
--
-- Views defined in this script (all WITH (security_invoker = true)):
--   1. public.v_source_overview
--   2. public.v_asset_catalog
--   3. public.v_data_lineage
--   4. public.v_simulation_history
--   5. public.v_impact_details
--   6. public.v_risk_dashboard
--   7. public.v_audit_history
--
-- Security & Design Notes:
--   - Uses PostgreSQL 15+ security_invoker = true so all underlying table
--     privileges are checked as the querying user (e.g., datatrace_app).
--   - Explicitly revokes PUBLIC privileges and revokes INSERT, UPDATE, DELETE,
--     TRUNCATE, REFERENCES, and TRIGGER from datatrace_app on every view so
--     that existing ALTER DEFAULT PRIVILEGES (... ON TABLES TO datatrace_app)
--     cannot leave write privileges on these views.
--   - Grants strictly SELECT to datatrace_app.
--   - Never exposes credential_env_key or database usernames.
--   - Uses explicit column projections (no SELECT *).
--   - Safe to query when datatrace_db is empty (returns 0 rows cleanly).
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0. Database Safety Guard
-- Abort immediately before installing or altering any views if executed outside
-- datatrace_db (for example, in ecommerce_db or postgres).
-- ============================================================================
DO $$
BEGIN
    IF current_database() IS DISTINCT FROM 'datatrace_db' THEN
        RAISE EXCEPTION 'database/views.sql must execute in datatrace_db, current database is %',
            current_database();
    END IF;
END $$;


-- ============================================================================
-- 1. public.v_source_overview
-- Purpose:
--   Displays registered data source metadata alongside active table, view,
--   column, and dependency counts. Preserves newly registered/empty sources
--   (0 counts) and avoids join multiplication via pre-aggregated CTEs.
-- ============================================================================
CREATE OR REPLACE VIEW public.v_source_overview
WITH (security_invoker = true) AS
WITH asset_stats AS (
    SELECT
        da.source_id,
        COUNT(*) FILTER (WHERE da.asset_type = 'TABLE')::INTEGER AS active_table_count,
        COUNT(*) FILTER (WHERE da.asset_type = 'VIEW')::INTEGER  AS active_view_count
    FROM public.data_assets da
    WHERE da.is_active = TRUE
    GROUP BY da.source_id
),
column_stats AS (
    SELECT
        da.source_id,
        COUNT(*)::INTEGER AS active_column_count
    FROM public.asset_columns ac
    INNER JOIN public.data_assets da
        ON da.asset_id = ac.asset_id
    WHERE da.is_active = TRUE
      AND ac.is_active = TRUE
    GROUP BY da.source_id
),
dep_stats AS (
    SELECT
        ad.source_id,
        COUNT(*)::INTEGER AS active_dependency_count
    FROM public.asset_dependencies ad
    INNER JOIN public.data_assets up_a
        ON up_a.source_id = ad.source_id
       AND up_a.asset_id  = ad.upstream_asset_id
    INNER JOIN public.data_assets dn_a
        ON dn_a.source_id = ad.source_id
       AND dn_a.asset_id  = ad.downstream_asset_id
    WHERE ad.is_active = TRUE
      AND up_a.is_active = TRUE
      AND dn_a.is_active = TRUE
    GROUP BY ad.source_id
)
SELECT
    ds.source_id,
    ds.source_name,
    ds.description,
    ds.db_engine,
    ds.host,
    ds.port,
    ds.database_name,
    ds.default_schema,
    ds.ssl_mode,
    ds.is_read_only,
    ds.status,
    ds.last_connected_at,
    ds.last_discovered_at,
    ds.created_at,
    ds.updated_at,
    COALESCE(ast.active_table_count, 0)      AS active_table_count,
    COALESCE(ast.active_view_count, 0)       AS active_view_count,
    COALESCE(cs.active_column_count, 0)      AS active_column_count,
    COALESCE(dps.active_dependency_count, 0) AS active_dependency_count
FROM public.data_sources ds
LEFT JOIN asset_stats ast
    ON ast.source_id = ds.source_id
LEFT JOIN column_stats cs
    ON cs.source_id = ds.source_id
LEFT JOIN dep_stats dps
    ON dps.source_id = ds.source_id;


-- ============================================================================
-- 2. public.v_asset_catalog
-- Purpose:
--   Lists all active discovered TABLE and VIEW assets enriched with source
--   information, criticality, and active column/PK/FK/unique statistics.
-- ============================================================================
CREATE OR REPLACE VIEW public.v_asset_catalog
WITH (security_invoker = true) AS
WITH col_stats AS (
    SELECT
        ac.asset_id,
        COUNT(*)::INTEGER                                         AS active_column_count,
        COUNT(*) FILTER (WHERE ac.is_primary_key = TRUE)::INTEGER AS primary_key_count,
        COUNT(*) FILTER (WHERE ac.is_foreign_key = TRUE)::INTEGER AS foreign_key_count,
        COUNT(*) FILTER (WHERE ac.is_unique = TRUE)::INTEGER      AS unique_column_count
    FROM public.asset_columns ac
    WHERE ac.is_active = TRUE
    GROUP BY ac.asset_id
)
SELECT
    da.asset_id,
    da.source_id,
    ds.source_name,
    ds.database_name,
    ds.status                                  AS source_status,
    da.schema_name,
    da.asset_name,
    da.schema_name || '.' || da.asset_name     AS qualified_asset_name,
    da.asset_type,
    da.criticality,
    da.description,
    da.discovered_at,
    da.last_seen_at,
    da.updated_at,
    COALESCE(cs.active_column_count, 0)        AS active_column_count,
    COALESCE(cs.primary_key_count, 0)          AS primary_key_count,
    COALESCE(cs.foreign_key_count, 0)          AS foreign_key_count,
    COALESCE(cs.unique_column_count, 0)        AS unique_column_count
FROM public.data_assets da
INNER JOIN public.data_sources ds
    ON ds.source_id = da.source_id
LEFT JOIN col_stats cs
    ON cs.asset_id = da.asset_id
WHERE da.is_active = TRUE;


-- ============================================================================
-- 3. public.v_data_lineage
-- Purpose:
--   Exposes active, source-isolated dependency edges (upstream -> downstream)
--   where both endpoints are active, preserving valid self-references.
-- ============================================================================
CREATE OR REPLACE VIEW public.v_data_lineage
WITH (security_invoker = true) AS
SELECT
    ad.dependency_id,
    ad.source_id,
    ds.source_name,
    up_a.asset_id                                  AS upstream_asset_id,
    up_a.schema_name                               AS upstream_schema_name,
    up_a.asset_name                                AS upstream_asset_name,
    up_a.schema_name || '.' || up_a.asset_name     AS upstream_qualified_name,
    up_a.asset_type                                AS upstream_asset_type,
    up_a.criticality                               AS upstream_criticality,
    dn_a.asset_id                                  AS downstream_asset_id,
    dn_a.schema_name                               AS downstream_schema_name,
    dn_a.asset_name                                AS downstream_asset_name,
    dn_a.schema_name || '.' || dn_a.asset_name     AS downstream_qualified_name,
    dn_a.asset_type                                AS downstream_asset_type,
    dn_a.criticality                               AS downstream_criticality,
    ad.dependency_type,
    ad.constraint_name,
    ad.confidence_level,
    ad.column_mappings,
    ad.description,
    (up_a.asset_id = dn_a.asset_id)                AS is_self_reference,
    ad.last_seen_at,
    ad.updated_at
FROM public.asset_dependencies ad
INNER JOIN public.data_assets up_a
    ON up_a.source_id = ad.source_id
   AND up_a.asset_id  = ad.upstream_asset_id
INNER JOIN public.data_assets dn_a
    ON dn_a.source_id = ad.source_id
   AND dn_a.asset_id  = ad.downstream_asset_id
INNER JOIN public.data_sources ds
    ON ds.source_id = ad.source_id
WHERE ad.is_active = TRUE
  AND up_a.is_active = TRUE
  AND dn_a.is_active = TRUE;


-- ============================================================================
-- 4. public.v_simulation_history
-- Purpose:
--   Provides a complete simulation history feed joining proposed_changes with
--   optional risk_assessments (preserving unassessed/pending simulations) and
--   optional live source/asset lookups (preserving deleted-source history).
-- ============================================================================
CREATE OR REPLACE VIEW public.v_simulation_history
WITH (security_invoker = true) AS
SELECT
    pc.change_id,
    pc.source_id,
    pc.source_name_snapshot,
    ds.source_name                                AS current_source_name,
    (ds.source_id IS NOT NULL)                    AS source_exists,
    pc.target_asset_id,
    pc.target_schema_name,
    pc.target_asset_name,
    pc.target_column_id,
    pc.target_column_name,
    pc.change_type,
    pc.change_details,
    pc.rationale,
    pc.proposed_by,
    pc.status                                     AS change_status,
    pc.created_at                                 AS proposed_at,
    CASE
        WHEN live_target.asset_id IS NULL THEN 'MISSING'
        WHEN live_target.is_active = TRUE  THEN 'ACTIVE'
        ELSE                                    'INACTIVE'
    END                                           AS target_asset_live_status,
    ra.assessment_id,
    (ra.assessment_id IS NOT NULL)                AS is_assessed,
    ra.risk_score,
    ra.risk_level,
    ra.direct_impact_count,
    ra.indirect_impact_count,
    ra.total_impact_count,
    ra.max_traversal_depth,
    ra.score_breakdown,
    ra.recommendations,
    ra.summary                                    AS assessment_summary,
    ra.assessed_at
FROM public.proposed_changes pc
LEFT JOIN public.risk_assessments ra
    ON ra.change_id = pc.change_id
LEFT JOIN public.data_sources ds
    ON ds.source_id = pc.source_id
LEFT JOIN public.data_assets live_target
    ON live_target.asset_id  = pc.target_asset_id
   AND live_target.source_id = pc.source_id;


-- ============================================================================
-- 5. public.v_impact_details
-- Purpose:
--   Lists historical impacted assets per simulation with hop distance,
--   dependency path, impact reason, criticality snapshot, and live asset state
--   (ACTIVE, INACTIVE, or MISSING).
-- ============================================================================
CREATE OR REPLACE VIEW public.v_impact_details
WITH (security_invoker = true) AS
SELECT
    ia.impact_id,
    ia.assessment_id,
    pc.change_id,
    pc.source_id,
    pc.source_name_snapshot,
    ds.source_name                                        AS current_source_name,
    (ds.source_id IS NOT NULL)                            AS source_exists,
    pc.target_schema_name,
    pc.target_asset_name,
    pc.target_column_name,
    pc.change_type,
    ra.risk_score,
    ra.risk_level,
    ia.asset_id                                           AS impacted_asset_id,
    ia.asset_schema_name                                  AS impacted_schema_name,
    ia.asset_name                                         AS impacted_asset_name,
    ia.asset_schema_name || '.' || ia.asset_name          AS impacted_qualified_name,
    ia.asset_type_snapshot,
    ia.criticality_snapshot,
    ia.impact_type,
    ia.hop_distance,
    ia.dependency_path,
    ia.impact_reason,
    CASE
        WHEN live_impact.asset_id IS NULL THEN 'MISSING'
        WHEN live_impact.is_active = TRUE  THEN 'ACTIVE'
        ELSE                                    'INACTIVE'
    END                                                   AS impacted_asset_live_status,
    ia.created_at                                         AS recorded_at
FROM public.impacted_assets ia
INNER JOIN public.risk_assessments ra
    ON ra.assessment_id = ia.assessment_id
INNER JOIN public.proposed_changes pc
    ON pc.change_id = ra.change_id
LEFT JOIN public.data_sources ds
    ON ds.source_id = pc.source_id
LEFT JOIN public.data_assets live_impact
    ON live_impact.asset_id  = ia.asset_id
   AND live_impact.source_id = pc.source_id;


-- ============================================================================
-- 6. public.v_risk_dashboard
-- Purpose:
--   Summarizes stored risk assessments per source (assessment counts,
--   LOW/MEDIUM/HIGH distributions, avg/max risk scores, and stored impact
--   totals) without joining impacted_assets (preventing aggregation inflation).
--   Existing sources with 0 assessments are also included with 0 counts.
-- Limitation:
--   If multiple distinct data sources were deleted (causing pc.source_id to
--   become NULL via ON DELETE SET NULL) and those deleted sources shared the
--   same historical source_name_snapshot, their historical assessments are
--   grouped together because their original source_id values no longer exist.
-- ============================================================================
CREATE OR REPLACE VIEW public.v_risk_dashboard
WITH (security_invoker = true) AS
WITH per_source_assessments AS (
    SELECT
        pc.source_id,
        COALESCE(ds.source_name, pc.source_name_snapshot)               AS source_name,
        (ds.source_id IS NOT NULL)                                      AS source_exists,
        COUNT(ra.assessment_id)::INTEGER                                AS total_assessments,
        COUNT(*) FILTER (WHERE ra.risk_level = 'LOW')::INTEGER          AS low_risk_count,
        COUNT(*) FILTER (WHERE ra.risk_level = 'MEDIUM')::INTEGER       AS medium_risk_count,
        COUNT(*) FILTER (WHERE ra.risk_level = 'HIGH')::INTEGER         AS high_risk_count,
        ROUND(AVG(ra.risk_score), 2)::NUMERIC(5, 2)                     AS avg_risk_score,
        MAX(ra.risk_score)::INTEGER                                     AS max_risk_score,
        SUM(ra.direct_impact_count)::INTEGER                            AS stored_direct_impact_total,
        SUM(ra.indirect_impact_count)::INTEGER                          AS stored_indirect_impact_total,
        SUM(ra.total_impact_count)::INTEGER                             AS stored_total_impact_total,
        MAX(ra.max_traversal_depth)::INTEGER                            AS max_traversal_depth_observed,
        MAX(ra.assessed_at)                                             AS latest_assessed_at
    FROM public.proposed_changes pc
    INNER JOIN public.risk_assessments ra
        ON ra.change_id = pc.change_id
    LEFT JOIN public.data_sources ds
        ON ds.source_id = pc.source_id
    GROUP BY
        pc.source_id,
        COALESCE(ds.source_name, pc.source_name_snapshot),
        (ds.source_id IS NOT NULL)
)
SELECT
    psa.source_id,
    psa.source_name,
    psa.source_exists,
    psa.total_assessments,
    psa.low_risk_count,
    psa.medium_risk_count,
    psa.high_risk_count,
    psa.avg_risk_score,
    psa.max_risk_score,
    psa.stored_direct_impact_total,
    psa.stored_indirect_impact_total,
    psa.stored_total_impact_total,
    psa.max_traversal_depth_observed,
    psa.latest_assessed_at
FROM per_source_assessments psa

UNION ALL

SELECT
    ds.source_id,
    ds.source_name,
    TRUE                         AS source_exists,
    0::INTEGER                   AS total_assessments,
    0::INTEGER                   AS low_risk_count,
    0::INTEGER                   AS medium_risk_count,
    0::INTEGER                   AS high_risk_count,
    0.00::NUMERIC(5, 2)          AS avg_risk_score,
    0::INTEGER                   AS max_risk_score,
    0::INTEGER                   AS stored_direct_impact_total,
    0::INTEGER                   AS stored_indirect_impact_total,
    0::INTEGER                   AS stored_total_impact_total,
    0::INTEGER                   AS max_traversal_depth_observed,
    NULL::TIMESTAMPTZ            AS latest_assessed_at
FROM public.data_sources ds
WHERE NOT EXISTS (
    SELECT 1
    FROM per_source_assessments psa
    WHERE psa.source_id = ds.source_id
);


-- ============================================================================
-- 7. public.v_audit_history
-- Purpose:
--   Exposes append-only audit events, actors, timestamps, summaries, and
--   available source details. Uses LEFT JOIN so audit entries remain visible
--   even after a source is deleted (source_id becomes NULL via ON DELETE SET NULL).
-- Limitation:
--   public.audit_logs does not store a separate source_name_snapshot column,
--   so after a data_sources row is deleted, current_source_name and
--   database_name are NULL while the audit log record itself remains intact.
-- ============================================================================
CREATE OR REPLACE VIEW public.v_audit_history
WITH (security_invoker = true) AS
SELECT
    al.log_id,
    al.source_id,
    ds.source_name             AS current_source_name,
    ds.database_name,
    (ds.source_id IS NOT NULL) AS source_exists,
    al.event_type,
    al.entity_type,
    al.entity_id,
    al.actor,
    al.action_summary,
    al.details,
    al.created_at
FROM public.audit_logs al
LEFT JOIN public.data_sources ds
    ON ds.source_id = al.source_id;


-- ============================================================================
-- Least-Privilege View Permissions
-- Note: database/roles.sql granted ALTER DEFAULT PRIVILEGES ON TABLES to
-- datatrace_app (SELECT, INSERT, UPDATE, DELETE), which PostgreSQL applies to
-- newly created views as well. We explicitly revoke all write/DDL privileges
-- from datatrace_app and PUBLIC on every view and grant strictly SELECT.
-- ============================================================================
REVOKE ALL ON public.v_source_overview FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.v_source_overview FROM datatrace_app;
GRANT SELECT ON public.v_source_overview TO datatrace_app;

REVOKE ALL ON public.v_asset_catalog FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.v_asset_catalog FROM datatrace_app;
GRANT SELECT ON public.v_asset_catalog TO datatrace_app;

REVOKE ALL ON public.v_data_lineage FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.v_data_lineage FROM datatrace_app;
GRANT SELECT ON public.v_data_lineage TO datatrace_app;

REVOKE ALL ON public.v_simulation_history FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.v_simulation_history FROM datatrace_app;
GRANT SELECT ON public.v_simulation_history TO datatrace_app;

REVOKE ALL ON public.v_impact_details FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.v_impact_details FROM datatrace_app;
GRANT SELECT ON public.v_impact_details TO datatrace_app;

REVOKE ALL ON public.v_risk_dashboard FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.v_risk_dashboard FROM datatrace_app;
GRANT SELECT ON public.v_risk_dashboard TO datatrace_app;

REVOKE ALL ON public.v_audit_history FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.v_audit_history FROM datatrace_app;
GRANT SELECT ON public.v_audit_history TO datatrace_app;

COMMIT;


-- ============================================================================
-- Example SELECT Queries & Verification Checks (Run in datatrace_db)
-- ============================================================================
--
-- 1) Example view queries (safe on empty or populated datatrace_db):
--    SELECT * FROM public.v_source_overview ORDER BY source_name;
--    SELECT * FROM public.v_asset_catalog ORDER BY source_name, qualified_asset_name;
--    SELECT * FROM public.v_data_lineage ORDER BY source_name, upstream_qualified_name, downstream_qualified_name;
--    SELECT * FROM public.v_simulation_history ORDER BY proposed_at DESC, change_id DESC;
--    SELECT * FROM public.v_impact_details ORDER BY assessment_id DESC, hop_distance ASC;
--    SELECT * FROM public.v_risk_dashboard ORDER BY source_name;
--    SELECT * FROM public.v_audit_history ORDER BY created_at DESC, log_id DESC;
--
-- 2) Verify all 7 views exist with security_invoker = true:
--    SELECT
--        c.relname    AS view_name,
--        c.relkind,
--        c.reloptions AS view_options
--    FROM pg_catalog.pg_class c
--    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
--    WHERE n.nspname = 'public'
--      AND c.relkind = 'v'
--      AND c.relname IN (
--          'v_source_overview',
--          'v_asset_catalog',
--          'v_data_lineage',
--          'v_simulation_history',
--          'v_impact_details',
--          'v_risk_dashboard',
--          'v_audit_history'
--      )
--    ORDER BY c.relname;
--
-- 3) Verify datatrace_app has strictly SELECT (no INSERT/UPDATE/DELETE) and
--    PUBLIC has zero privileges on all 7 views:
--    SELECT
--        c.relname AS view_name,
--        has_table_privilege('datatrace_app', c.oid, 'SELECT') AS app_select,
--        has_table_privilege('datatrace_app', c.oid, 'INSERT') AS app_insert,
--        has_table_privilege('datatrace_app', c.oid, 'UPDATE') AS app_update,
--        has_table_privilege('datatrace_app', c.oid, 'DELETE') AS app_delete,
--        EXISTS (
--            SELECT 1
--            FROM pg_catalog.aclexplode(
--                COALESCE(c.relacl, pg_catalog.acldefault('r', c.relowner))
--            ) AS acl
--            WHERE acl.grantee = 0
--        ) AS public_has_any_privilege
--    FROM pg_catalog.pg_class c
--    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
--    WHERE n.nspname = 'public'
--      AND c.relkind = 'v'
--      AND c.relname LIKE 'v_%'
--    ORDER BY c.relname;
