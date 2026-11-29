-- ============================================================================
-- DataTrace AI - Advanced Join & Analytical Queries (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as datatrace_app or PostgreSQL admin)
-- Tooling       : pgAdmin 4 Query Tool or psql
--
-- Purpose:
--   Demonstrates eight project-specific, read-only SQL queries covering all
--   core relational join patterns across DataTrace AI's internal metadata and
--   simulation history tables:
--     1. INNER JOIN        : Active assets and their column metadata
--     2. LEFT JOIN         : Active assets with or without downstream dependencies
--     3. RIGHT JOIN        : Registered data sources with or without active assets
--     4. FULL OUTER JOIN   : Comparing upstream vs. downstream dependency roles
--     5. SELF JOIN         : Upstream -> downstream asset dependency edges
--     6. Multi-table JOIN  : Proposed changes, risk assessments & impacted assets
--     7. JOIN + GROUP BY   : Source-wise metadata statistics (no join inflation)
--     8. JOIN + Aggregation: Historical risk & impact summary by source/change
--
-- Design & Security Guarantees:
--   - Strictly read-only (SELECT queries only; inserts zero test data).
--   - Safe to execute even when datatrace_db is completely empty (0 rows).
--   - Enforces source_id matching and active-record filtering on live metadata.
--   - Preserves historical snapshot columns on simulation/impact reports even
--     if live sources or assets were later deactivated or deleted.
--   - Never selects credential_env_key or database usernames.
-- ============================================================================


-- ============================================================================
-- Query 1: INNER JOIN — Active Assets and Column Metadata
-- Join Type : INNER JOIN (data_sources -> data_assets -> asset_columns)
-- Purpose   : Inspects the complete column catalog for every active TABLE and
--             VIEW across registered data sources.
-- Logic     : Uses INNER JOIN because only active assets that currently have
--             active discovered columns should appear in the column catalog.
-- Expected  : One row per active column ordered by source, schema, asset, and
--             ordinal_position. Returns 0 rows if no metadata is discovered yet.
-- ============================================================================
SELECT
    ds.source_id,
    ds.source_name,
    da.asset_id,
    da.schema_name,
    da.asset_name,
    da.asset_type,
    da.criticality,
    ac.ordinal_position,
    ac.column_name,
    ac.data_type,
    ac.is_nullable,
    ac.is_primary_key,
    ac.is_unique,
    ac.is_foreign_key,
    ac.fk_constraint_name,
    ac.referenced_schema,
    ac.referenced_table,
    ac.referenced_column
FROM public.data_sources ds
INNER JOIN public.data_assets da
    ON da.source_id = ds.source_id
INNER JOIN public.asset_columns ac
    ON ac.asset_id = da.asset_id
WHERE da.is_active = TRUE
  AND ac.is_active = TRUE
ORDER BY
    ds.source_name,
    da.schema_name,
    da.asset_name,
    ac.ordinal_position;


-- ============================================================================
-- Query 2: LEFT JOIN — Active Assets With or Without Downstream Dependencies
-- Join Type : LEFT JOIN (from active data_assets to active dependency edges)
-- Purpose   : Identifies which assets have downstream dependents (tables/views
--             that depend on them) and which assets are standalone/leaf nodes.
-- Logic     : Pre-filters asset_dependencies in a CTE (active_edges) so both
--             endpoints are guaranteed active and in the same source. A LEFT
--             JOIN preserves assets that have zero outgoing dependencies.
-- Expected  : Assets with downstream dependents appear once per dependency edge
--             with has_downstream_dependency = TRUE; leaf/standalone assets
--             appear once with NULL edge details and FALSE.
-- ============================================================================
WITH active_edges AS (
    SELECT
        ad.dependency_id,
        ad.source_id,
        ad.upstream_asset_id,
        ad.downstream_asset_id,
        dn_a.schema_name AS downstream_schema_name,
        dn_a.asset_name  AS downstream_asset_name,
        dn_a.asset_type  AS downstream_asset_type,
        ad.dependency_type,
        ad.constraint_name
    FROM public.asset_dependencies ad
    INNER JOIN public.data_assets dn_a
        ON dn_a.source_id = ad.source_id
       AND dn_a.asset_id  = ad.downstream_asset_id
    WHERE ad.is_active = TRUE
      AND dn_a.is_active = TRUE
)
SELECT
    ds.source_name,
    da.asset_id,
    da.schema_name,
    da.asset_name,
    da.asset_type,
    da.criticality,
    (ae.dependency_id IS NOT NULL) AS has_downstream_dependency,
    ae.dependency_id,
    ae.dependency_type,
    ae.constraint_name,
    ae.downstream_asset_id,
    ae.downstream_schema_name,
    ae.downstream_asset_name,
    ae.downstream_asset_type
FROM public.data_assets da
INNER JOIN public.data_sources ds
    ON ds.source_id = da.source_id
LEFT JOIN active_edges ae
    ON ae.source_id = da.source_id
   AND ae.upstream_asset_id = da.asset_id
WHERE da.is_active = TRUE
ORDER BY
    ds.source_name,
    da.schema_name,
    da.asset_name,
    ae.downstream_schema_name NULLS LAST,
    ae.downstream_asset_name NULLS LAST;


-- ============================================================================
-- Query 3: RIGHT JOIN — Data Sources With or Without Discovered Assets
-- Join Type : RIGHT JOIN (data_assets RIGHT JOIN data_sources)
-- Purpose   : Lists every registered data source on the right side, including
--             newly registered sources that have zero discovered active assets.
-- Logic     : Placing "da.is_active = TRUE" inside the ON clause (not WHERE)
--             is critical: filtering nullable left-table columns in WHERE
--             would collapse the RIGHT JOIN into an INNER JOIN and hide empty
--             sources.
-- Expected  : One row per active asset per source, plus one row with NULL
--             asset columns for any data source that has no active assets yet.
-- ============================================================================
SELECT
    ds.source_id,
    ds.source_name,
    ds.database_name,
    ds.default_schema,
    ds.status            AS source_status,
    ds.last_discovered_at,
    da.asset_id,
    da.schema_name,
    da.asset_name,
    da.asset_type,
    da.criticality,
    (da.asset_id IS NOT NULL) AS has_discovered_asset
FROM public.data_assets da
RIGHT JOIN public.data_sources ds
    ON ds.source_id = da.source_id
   AND da.is_active = TRUE
ORDER BY
    ds.source_name,
    da.schema_name NULLS LAST,
    da.asset_name NULLS LAST;


-- ============================================================================
-- Query 4: FULL OUTER JOIN — Upstream vs. Downstream Dependency Participation
-- Join Type : FULL OUTER JOIN (upstream_roles FULL OUTER JOIN downstream_roles)
-- Purpose   : Compares which active assets act as upstream parents (referenced
--             by other assets), downstream dependents (referencing others), or
--             both (intermediate bridge entities).
-- Logic     : Aggregates active dependency edges separately by upstream role
--             and downstream role (requiring both endpoints active), then pairs
--             them with FULL OUTER JOIN on (source_id, asset_id) so root-only
--             and leaf-only assets are both retained.
-- Expected  : One row per active asset participating in at least one active
--             dependency, classified as UPSTREAM_ONLY (ROOT),
--             DOWNSTREAM_ONLY (LEAF), or BOTH_UPSTREAM_AND_DOWNSTREAM.
-- ============================================================================
WITH active_valid_edges AS (
    SELECT
        ad.source_id,
        ad.upstream_asset_id,
        ad.downstream_asset_id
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
),
upstream_roles AS (
    SELECT
        source_id,
        upstream_asset_id AS asset_id,
        COUNT(*)::INTEGER AS outbound_downstream_edges
    FROM active_valid_edges
    GROUP BY source_id, upstream_asset_id
),
downstream_roles AS (
    SELECT
        source_id,
        downstream_asset_id AS asset_id,
        COUNT(*)::INTEGER AS inbound_upstream_edges
    FROM active_valid_edges
    GROUP BY source_id, downstream_asset_id
)
SELECT
    ds.source_id,
    ds.source_name,
    da.asset_id,
    da.schema_name,
    da.asset_name,
    da.asset_type,
    COALESCE(u.outbound_downstream_edges, 0) AS outbound_downstream_edges,
    COALESCE(d.inbound_upstream_edges, 0)    AS inbound_upstream_edges,
    CASE
        WHEN u.asset_id IS NOT NULL AND d.asset_id IS NOT NULL THEN 'BOTH_UPSTREAM_AND_DOWNSTREAM'
        WHEN u.asset_id IS NOT NULL                            THEN 'UPSTREAM_ONLY (ROOT)'
        ELSE                                                        'DOWNSTREAM_ONLY (LEAF)'
    END AS dependency_participation_role
FROM upstream_roles u
FULL OUTER JOIN downstream_roles d
    ON d.source_id = u.source_id
   AND d.asset_id  = u.asset_id
INNER JOIN public.data_assets da
    ON da.source_id = COALESCE(u.source_id, d.source_id)
   AND da.asset_id  = COALESCE(u.asset_id, d.asset_id)
INNER JOIN public.data_sources ds
    ON ds.source_id = da.source_id
WHERE da.is_active = TRUE
ORDER BY
    ds.source_name,
    dependency_participation_role,
    da.schema_name,
    da.asset_name;


-- ============================================================================
-- Query 5: SELF JOIN — Upstream and Downstream Asset Relationships
-- Join Type : SELF JOIN (data_assets joined twice: up_a and dn_a)
-- Purpose   : Resolves numeric upstream_asset_id and downstream_asset_id keys
--             into human-readable lineage edges (Parent -> Dependent).
-- Logic     : Joins public.data_assets twice through public.asset_dependencies
--             while enforcing matching source_id on both sides and filtering
--             out inactive edges or deactivated assets. Flags self-references.
-- Expected  : One row per active structural or manual dependency edge within a
--             source (e.g., customers -> orders, orders -> order_items).
-- ============================================================================
SELECT
    ds.source_id,
    ds.source_name,
    ad.dependency_id,
    up_a.asset_id                                  AS upstream_asset_id,
    up_a.schema_name || '.' || up_a.asset_name     AS upstream_qualified_name,
    up_a.asset_type                                AS upstream_type,
    up_a.criticality                               AS upstream_criticality,
    dn_a.asset_id                                  AS downstream_asset_id,
    dn_a.schema_name || '.' || dn_a.asset_name     AS downstream_qualified_name,
    dn_a.asset_type                                AS downstream_type,
    dn_a.criticality                               AS downstream_criticality,
    ad.dependency_type,
    ad.constraint_name,
    ad.confidence_level,
    (up_a.asset_id = dn_a.asset_id)                AS is_self_reference,
    ad.column_mappings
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
  AND dn_a.is_active = TRUE
ORDER BY
    ds.source_name,
    upstream_qualified_name,
    downstream_qualified_name,
    ad.dependency_type;


-- ============================================================================
-- Query 6: Multi-Table JOIN — Proposed Changes, Risk Assessments & Impacts
-- Join Type : Multi-table INNER + LEFT JOINs across simulation & live tables
-- Purpose   : Produces an audit-ready historical report linking each simulated
--             change, its computed risk score/level, and each impacted asset.
-- Logic     : Uses LEFT JOIN to impacted_assets because low-impact simulations
--             (such as ADD_COLUMN) may have 0 impacted assets. Uses LEFT JOIN
--             to data_sources and data_assets (scoped by source_id) so
--             historical snapshot columns remain intact even when live sources
--             or assets are deleted, while distinguishing ACTIVE, INACTIVE,
--             and MISSING live assets.
-- Expected  : Detailed simulation-to-impact rows ordered from most recent
--             assessment to oldest, then by hop_distance.
-- ============================================================================
SELECT
    pc.change_id,
    pc.source_id,
    pc.source_name_snapshot,
    ds.source_name                                    AS current_source_name,
    (ds.source_id IS NOT NULL)                        AS source_exists,
    pc.target_schema_name,
    pc.target_asset_name,
    pc.target_column_name,
    pc.change_type,
    pc.change_details,
    pc.proposed_by,
    pc.created_at                                     AS proposed_at,
    CASE
        WHEN live_target.asset_id IS NULL THEN 'MISSING'
        WHEN live_target.is_active = TRUE  THEN 'ACTIVE'
        ELSE                                    'INACTIVE'
    END                                               AS target_asset_live_status,
    ra.assessment_id,
    ra.risk_score,
    ra.risk_level,
    ra.direct_impact_count,
    ra.indirect_impact_count,
    ra.total_impact_count,
    ra.max_traversal_depth,
    ra.assessed_at,
    ia.impact_id,
    ia.asset_schema_name                              AS impacted_schema_name,
    ia.asset_name                                     AS impacted_asset_name,
    ia.asset_type_snapshot                            AS impacted_asset_type,
    ia.criticality_snapshot                           AS impacted_criticality_snapshot,
    ia.impact_type,
    ia.hop_distance,
    ia.dependency_path,
    CASE
        WHEN ia.impact_id IS NULL         THEN NULL
        WHEN live_impact.asset_id IS NULL THEN 'MISSING'
        WHEN live_impact.is_active = TRUE THEN 'ACTIVE'
        ELSE                                   'INACTIVE'
    END                                               AS impacted_asset_live_status
FROM public.proposed_changes pc
INNER JOIN public.risk_assessments ra
    ON ra.change_id = pc.change_id
LEFT JOIN public.impacted_assets ia
    ON ia.assessment_id = ra.assessment_id
LEFT JOIN public.data_sources ds
    ON ds.source_id = pc.source_id
LEFT JOIN public.data_assets live_target
    ON live_target.asset_id  = pc.target_asset_id
   AND live_target.source_id = pc.source_id
LEFT JOIN public.data_assets live_impact
    ON live_impact.asset_id  = ia.asset_id
   AND live_impact.source_id = pc.source_id
ORDER BY
    ra.assessed_at DESC,
    pc.change_id DESC,
    ia.hop_distance ASC NULLS LAST,
    ia.asset_name ASC NULLS LAST;


-- ============================================================================
-- Query 7: JOIN with GROUP BY — Source-Wise Metadata Statistics
-- Join Type : CTEs with GROUP BY + LEFT JOIN to public.data_sources
-- Purpose   : Generates a comprehensive per-source inventory dashboard across
--             all registered sources (tables, views, criticality breakdown,
--             columns, PK/FK counts, and dependency breakdown by type).
-- Logic     : Pre-aggregates assets, columns, and dependencies separately per
--             source_id before LEFT JOINing onto data_sources. Pre-aggregating
--             completely prevents join multiplication between columns and edges.
--             (Unlike get_source_summary(), this covers all sources at once.)
-- Expected  : Exactly one row per registered data source, with zero counts for
--             sources that have not yet run discovery.
-- ============================================================================
WITH asset_stats AS (
    SELECT
        da.source_id,
        COUNT(*) FILTER (WHERE da.asset_type = 'TABLE')::INTEGER AS active_tables,
        COUNT(*) FILTER (WHERE da.asset_type = 'VIEW')::INTEGER  AS active_views,
        COUNT(*) FILTER (WHERE da.criticality = 'HIGH')::INTEGER   AS high_criticality_assets,
        COUNT(*) FILTER (WHERE da.criticality = 'MEDIUM')::INTEGER AS medium_criticality_assets,
        COUNT(*) FILTER (WHERE da.criticality = 'LOW')::INTEGER    AS low_criticality_assets
    FROM public.data_assets da
    WHERE da.is_active = TRUE
    GROUP BY da.source_id
),
column_stats AS (
    SELECT
        da.source_id,
        COUNT(*)::INTEGER                                         AS active_columns,
        COUNT(*) FILTER (WHERE ac.is_primary_key = TRUE)::INTEGER AS pk_columns,
        COUNT(*) FILTER (WHERE ac.is_foreign_key = TRUE)::INTEGER AS fk_columns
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
        COUNT(*)::INTEGER                                                 AS active_dependencies,
        COUNT(*) FILTER (WHERE ad.dependency_type = 'FOREIGN_KEY')::INTEGER    AS fk_dependencies,
        COUNT(*) FILTER (WHERE ad.dependency_type = 'VIEW_REFERENCE')::INTEGER AS view_dependencies,
        COUNT(*) FILTER (WHERE ad.dependency_type = 'MANUAL')::INTEGER         AS manual_dependencies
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
    ds.db_engine,
    ds.database_name,
    ds.status,
    ds.last_discovered_at,
    COALESCE(ast.active_tables, 0)             AS active_tables,
    COALESCE(ast.active_views, 0)              AS active_views,
    COALESCE(ast.high_criticality_assets, 0)   AS high_criticality_assets,
    COALESCE(ast.medium_criticality_assets, 0) AS medium_criticality_assets,
    COALESCE(ast.low_criticality_assets, 0)    AS low_criticality_assets,
    COALESCE(cs.active_columns, 0)             AS active_columns,
    COALESCE(cs.pk_columns, 0)                 AS pk_columns,
    COALESCE(cs.fk_columns, 0)                 AS fk_columns,
    COALESCE(dps.active_dependencies, 0)       AS active_dependencies,
    COALESCE(dps.fk_dependencies, 0)           AS fk_dependencies,
    COALESCE(dps.view_dependencies, 0)         AS view_dependencies,
    COALESCE(dps.manual_dependencies, 0)       AS manual_dependencies
FROM public.data_sources ds
LEFT JOIN asset_stats ast
    ON ast.source_id = ds.source_id
LEFT JOIN column_stats cs
    ON cs.source_id = ds.source_id
LEFT JOIN dep_stats dps
    ON dps.source_id = ds.source_id
ORDER BY ds.source_name;


-- ============================================================================
-- Query 8: JOIN with Aggregation — Historical Risk and Impact Reporting
-- Join Type : Pre-aggregated CTE + INNER/LEFT JOINs + GROUP BY
-- Purpose   : Summarizes simulation history, risk distribution, average/max
--             risk scores, stored assessment totals, and derived impacted_assets
--             counts grouped by source and change_type.
-- Logic     : Pre-aggregates impacted_assets per assessment_id in a CTE before
--             joining to risk_assessments so AVG(ra.risk_score) and stored
--             totals are never weighted multiple times by join multiplication.
--             Preserves pc.source_id grouping for existing sources and falls
--             back to pc.source_name_snapshot for deleted sources.
--             Distinguishes stored risk_assessments totals (stored_*) from
--             counts derived from impacted_assets detail rows (derived_*).
-- Limitation: If multiple distinct data sources were deleted (causing
--             pc.source_id to become NULL via ON DELETE SET NULL) and those
--             deleted sources shared the exact same historical
--             source_name_snapshot, their records will be grouped together
--             because their original source_id values are no longer available.
-- Expected  : One summary row per (source, change_type) pair with exact
--             simulation counts and impact totals. Returns 0 rows if empty.
-- ============================================================================
WITH impact_per_assessment AS (
    SELECT
        ia.assessment_id,
        COUNT(*)::INTEGER                                                   AS derived_total_impacts,
        COUNT(*) FILTER (WHERE ia.impact_type = 'DIRECT')::INTEGER          AS derived_direct_impacts,
        COUNT(*) FILTER (WHERE ia.impact_type = 'INDIRECT')::INTEGER        AS derived_indirect_impacts,
        COUNT(*) FILTER (WHERE ia.criticality_snapshot = 'HIGH')::INTEGER   AS derived_high_criticality_impacts,
        COALESCE(MAX(ia.hop_distance), 0)::INTEGER                          AS derived_max_hop
    FROM public.impacted_assets ia
    GROUP BY ia.assessment_id
)
SELECT
    pc.source_id,
    COALESCE(ds.source_name, pc.source_name_snapshot)               AS source_name,
    (ds.source_id IS NOT NULL)                                      AS source_exists,
    pc.change_type,
    COUNT(ra.assessment_id)::INTEGER                                AS simulation_count,
    COUNT(*) FILTER (WHERE ra.risk_level = 'LOW')::INTEGER          AS low_risk_count,
    COUNT(*) FILTER (WHERE ra.risk_level = 'MEDIUM')::INTEGER       AS medium_risk_count,
    COUNT(*) FILTER (WHERE ra.risk_level = 'HIGH')::INTEGER         AS high_risk_count,
    ROUND(AVG(ra.risk_score), 2)::NUMERIC(5, 2)                     AS avg_risk_score,
    MAX(ra.risk_score)::INTEGER                                     AS max_risk_score,
    -- Stored summary totals from risk_assessments
    SUM(ra.direct_impact_count)::INTEGER                            AS stored_direct_impact_total,
    SUM(ra.indirect_impact_count)::INTEGER                          AS stored_indirect_impact_total,
    SUM(ra.total_impact_count)::INTEGER                             AS stored_total_impact_total,
    MAX(ra.max_traversal_depth)::INTEGER                            AS stored_max_traversal_depth,
    -- Derived detail counts from impacted_assets
    SUM(COALESCE(ipa.derived_direct_impacts, 0))::INTEGER           AS derived_direct_impact_rows,
    SUM(COALESCE(ipa.derived_indirect_impacts, 0))::INTEGER         AS derived_indirect_impact_rows,
    SUM(COALESCE(ipa.derived_total_impacts, 0))::INTEGER            AS derived_total_impact_rows,
    SUM(COALESCE(ipa.derived_high_criticality_impacts, 0))::INTEGER AS derived_high_criticality_impacts,
    MAX(COALESCE(ipa.derived_max_hop, 0))::INTEGER                  AS derived_max_hop_observed,
    MAX(ra.assessed_at)                                             AS latest_assessed_at
FROM public.proposed_changes pc
INNER JOIN public.risk_assessments ra
    ON ra.change_id = pc.change_id
LEFT JOIN impact_per_assessment ipa
    ON ipa.assessment_id = ra.assessment_id
LEFT JOIN public.data_sources ds
    ON ds.source_id = pc.source_id
GROUP BY
    pc.source_id,
    COALESCE(ds.source_name, pc.source_name_snapshot),
    (ds.source_id IS NOT NULL),
    pc.change_type
ORDER BY
    source_name,
    pc.source_id NULLS LAST,
    avg_risk_score DESC,
    pc.change_type;
