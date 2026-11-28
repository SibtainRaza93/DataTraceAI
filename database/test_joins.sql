-- ============================================================================
-- DataTrace AI - Automated Runtime Test Suite for joins.sql (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool (Execute Script / F5) or psql
--
-- Purpose:
--   Tests all eight actual query implementations from database/joins.sql
--   inside a single rolled-back transaction:
--     1. Query 1 (INNER JOIN)       : Active assets & column metadata
--     2. Query 2 (LEFT JOIN)        : Assets with/without downstream edges
--     3. Query 3 (RIGHT JOIN)       : Sources with/without active assets
--     4. Query 4 (FULL OUTER JOIN)  : Upstream-only, downstream-only, combined
--     5. Query 5 (SELF JOIN)        : Upstream -> downstream & self-references
--     6. Query 6 (Multi-table JOIN) : Snapshots, zero-impact, ACTIVE/INACTIVE/MISSING
--     7. Query 7 (JOIN + GROUP BY)  : Source-wise metadata stats (no inflation)
--     8. Query 8 (JOIN + Agg)       : Risk averages & stored vs. derived totals
--
-- Safety & Rollback Behavior:
--   - Wrapped in BEGIN ... ROLLBACK so zero test rows are persisted.
--   - Uses INSERT ... RETURNING for dynamic IDs and pg_backend_pid()-scoped
--     names to avoid colliding with or modifying any existing rows.
--   - Switches to SET LOCAL ROLE datatrace_app before executing all query
--     assertions to verify least-privilege execution permissions.
--   - Note: PostgreSQL GENERATED ALWAYS AS IDENTITY sequences may still
--     advance even though the transaction is rolled back (standard PG behavior).
-- ============================================================================

BEGIN;

DO $$
DECLARE
    v_tag                     TEXT := '__test_joins_' || pg_backend_pid()::TEXT || '_';

    -- Sources
    v_src_main                INTEGER;
    v_src_empty               INTEGER;
    v_src_other               INTEGER;
    v_src_deleted             INTEGER;

    -- Assets in v_src_main
    v_root_pure               INTEGER;
    v_bridge                  INTEGER;
    v_self_ref_tbl            INTEGER;
    v_leaf                    INTEGER;
    v_view_rep                INTEGER;
    v_standalone              INTEGER;
    v_inactive_asset          INTEGER;
    v_leaf_inactive_edge      INTEGER;
    v_purged_asset            INTEGER;

    -- Assets in v_src_other and v_src_deleted
    v_other_a                 INTEGER;
    v_other_b                 INTEGER;
    v_del_src_asset           INTEGER;

    -- Columns
    v_col_root_pk             INTEGER;
    v_col_bridge_pk           INTEGER;
    v_col_inactive_pk         INTEGER;
    v_col_del_src_amt         INTEGER;

    -- Proposed changes
    v_chg_add_0               INTEGER;
    v_chg_del_1               INTEGER;
    v_chg_del_2               INTEGER;
    v_chg_inact_tgt           INTEGER;
    v_chg_del_src             INTEGER;

    -- Assertion scratch variables
    v_rec                     RECORD;
    v_cnt                     INTEGER;
    v_cnt_2                   INTEGER;
    v_cnt_3                   INTEGER;
    v_cnt_4                   INTEGER;

    -- Per-item presence counters (prevent missing/duplicate false passes)
    v_q4_root_cnt             INTEGER := 0;
    v_q4_bridge_cnt           INTEGER := 0;
    v_q4_self_cnt             INTEGER := 0;
    v_q4_leaf_cnt             INTEGER := 0;
    v_q4_view_cnt             INTEGER := 0;

    v_q6_add_0_cnt            INTEGER := 0;
    v_q6_del_1_cnt            INTEGER := 0;
    v_q6_del_2_cnt            INTEGER := 0;
    v_q6_inact_cnt            INTEGER := 0;
    v_q6_del_src_cnt          INTEGER := 0;

    v_q8_main_cnt             INTEGER := 0;
    v_q8_del_cnt              INTEGER := 0;
BEGIN
    -- ========================================================================
    -- STEP 0: Guard Execution Database
    -- ========================================================================
    IF current_database() IS DISTINCT FROM 'datatrace_db' THEN
        RAISE EXCEPTION '[FAIL] database/test_joins.sql must execute in datatrace_db, current database is %', current_database();
    END IF;
    RAISE NOTICE '[PASS] Confirmed execution database is datatrace_db';

    -- ========================================================================
    -- STEP 1: Build Temporary Test Fixtures (Dynamic IDs via RETURNING)
    -- ========================================================================

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status, last_discovered_at
    )
    VALUES (
        v_tag || 'main_source', 'POSTGRESQL', 'localhost', 5432, 'test_joins_main',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'CONNECTED', NOW()
    )
    RETURNING source_id INTO v_src_main;

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status
    )
    VALUES (
        v_tag || 'empty_source', 'POSTGRESQL', 'localhost', 5432, 'test_joins_empty',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'PENDING'
    )
    RETURNING source_id INTO v_src_empty;

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status, last_discovered_at
    )
    VALUES (
        v_tag || 'other_source', 'POSTGRESQL', 'localhost', 5432, 'test_joins_other',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'CONNECTED', NOW()
    )
    RETURNING source_id INTO v_src_other;

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status
    )
    VALUES (
        v_tag || 'deleted_source', 'POSTGRESQL', 'localhost', 5432, 'test_joins_deleted',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'CONNECTED'
    )
    RETURNING source_id INTO v_src_deleted;

    -- Assets in v_src_main (6 active TABLEs, 1 active VIEW, 1 inactive TABLE,
    -- plus 1 temporary asset v_purged_asset that will be deleted before assertions)
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'root_pure_tbl', 'TABLE', 'HIGH', TRUE)
    RETURNING asset_id INTO v_root_pure;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'bridge_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_bridge;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'self_ref_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_self_ref_tbl;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'leaf_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_leaf;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'summary_view', 'VIEW', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_view_rep;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'standalone_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_standalone;

    -- Create v_inactive_asset initially ACTIVE so strict simulation triggers
    -- allow seeding a simulation before it is later soft-deactivated.
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'inactive_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_inactive_asset;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'leaf_inactive_edge_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_leaf_inactive_edge;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'purged_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_purged_asset;

    -- Assets in v_src_other and v_src_deleted
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_other, 'public', v_tag || 'other_a_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_other_a;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_other, 'public', v_tag || 'other_b_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_other_b;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_deleted, 'public', v_tag || 'del_src_tbl', 'TABLE', 'HIGH', TRUE)
    RETURNING asset_id INTO v_del_src_asset;

    -- Columns in v_src_main: 13 active columns on active assets + 1 inactive col + 1 col on inactive asset
    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES (v_root_pure, 'id', 1, 'integer', FALSE, TRUE, TRUE)
    RETURNING column_id INTO v_col_root_pk;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES
        (v_root_pure, 'code', 2, 'character varying', FALSE, TRUE),
        (v_root_pure, 'notes', 3, 'text', TRUE, TRUE);

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active, deactivated_at)
    VALUES (v_root_pure, 'old_col', 4, 'text', TRUE, FALSE, NOW());

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES (v_bridge, 'id', 1, 'integer', FALSE, TRUE, TRUE)
    RETURNING column_id INTO v_col_bridge_pk;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_foreign_key, is_active)
    VALUES (v_bridge, 'root_id', 2, 'integer', FALSE, TRUE, TRUE);

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_foreign_key, is_active)
    VALUES
        (v_self_ref_tbl, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE),
        (v_self_ref_tbl, 'parent_id', 2, 'integer', TRUE, FALSE, TRUE, TRUE),
        (v_leaf, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE),
        (v_leaf, 'bridge_id', 2, 'integer', FALSE, FALSE, TRUE, TRUE),
        (v_view_rep, 'bridge_id', 1, 'integer', TRUE, FALSE, FALSE, TRUE),
        (v_view_rep, 'leaf_count', 2, 'integer', TRUE, FALSE, FALSE, TRUE),
        (v_standalone, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE),
        (v_leaf_inactive_edge, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE);

    -- Active columns for v_inactive_asset and v_del_src_asset (needed by strict triggers)
    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES (v_inactive_asset, 'id', 1, 'integer', FALSE, TRUE, TRUE)
    RETURNING column_id INTO v_col_inactive_pk;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, numeric_precision, numeric_scale, is_nullable, is_active)
    VALUES (v_del_src_asset, 'amount', 1, 'numeric', 10, 2, FALSE, TRUE)
    RETURNING column_id INTO v_col_del_src_amt;

    -- Columns in v_src_other (2 active columns)
    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES
        (v_other_a, 'id', 1, 'integer', FALSE, TRUE, TRUE),
        (v_other_b, 'id', 1, 'integer', FALSE, TRUE, TRUE);

    -- Dependencies in v_src_main (5 active valid edges: 4 FK + 1 VIEW_REFERENCE):
    --   v_root_pure    -> v_bridge         (FK)
    --   v_root_pure    -> v_self_ref_tbl   (FK)
    --   v_self_ref_tbl -> v_self_ref_tbl   (FK self-reference)
    --   v_bridge       -> v_leaf           (FK)
    --   v_bridge       -> v_view_rep       (VIEW_REFERENCE)
    INSERT INTO public.asset_dependencies (
        source_id, upstream_asset_id, downstream_asset_id, dependency_type, constraint_name, is_active
    )
    VALUES
        (v_src_main, v_root_pure,    v_bridge,             'FOREIGN_KEY',    'fk_tj_root_bridge',   TRUE),
        (v_src_main, v_root_pure,    v_self_ref_tbl,       'FOREIGN_KEY',    'fk_tj_root_selfref',  TRUE),
        (v_src_main, v_self_ref_tbl, v_self_ref_tbl,       'FOREIGN_KEY',    'fk_tj_self_loop',     TRUE),
        (v_src_main, v_bridge,       v_leaf,               'FOREIGN_KEY',    'fk_tj_bridge_leaf',   TRUE),
        (v_src_main, v_bridge,       v_view_rep,           'VIEW_REFERENCE', NULL,                  TRUE),
        -- Inactive edge (must be excluded)
        (v_src_main, v_root_pure,    v_leaf_inactive_edge, 'FOREIGN_KEY',    'fk_tj_inactive_edge', FALSE),
        -- Active edge to inactive asset (must be excluded)
        (v_src_main, v_root_pure,    v_inactive_asset,     'FOREIGN_KEY',    'fk_tj_to_inactive',   TRUE);

    -- Dependency in v_src_other
    INSERT INTO public.asset_dependencies (
        source_id, upstream_asset_id, downstream_asset_id, dependency_type, constraint_name, is_active
    )
    VALUES (v_src_other, v_other_a, v_other_b, 'FOREIGN_KEY', 'fk_tj_other_ab', TRUE);

    -- Proposed changes & risk assessments in v_src_main:
    --   1) ADD_COLUMN    on v_leaf         : score 10 (LOW),  0 impacted_assets rows
    --   2) DELETE_COLUMN on v_bridge       : score 80 (HIGH), 2 impacted_assets rows
    --   3) DELETE_COLUMN on v_root_pure    : score 95 (HIGH), 4 impacted_assets rows
    --   4) RENAME_COLUMN on v_inactive_asset: score 45 (MEDIUM), 1 impacted_assets row (v_purged_asset -> MISSING)
    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_source', v_leaf, 'public',
        v_tag || 'leaf_tbl', NULL, 'extra_note', 'ADD_COLUMN',
        '{"data_type": "text", "is_nullable": true}'::jsonb
    )
    RETURNING change_id INTO v_chg_add_0;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_source', v_bridge, 'public',
        v_tag || 'bridge_tbl', v_col_bridge_pk, 'id', 'DELETE_COLUMN',
        '{"previous_data_type": "integer"}'::jsonb
    )
    RETURNING change_id INTO v_chg_del_1;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_source', v_root_pure, 'public',
        v_tag || 'root_pure_tbl', v_col_root_pk, 'id', 'DELETE_COLUMN',
        '{"previous_data_type": "integer"}'::jsonb
    )
    RETURNING change_id INTO v_chg_del_2;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_source', v_inactive_asset, 'public',
        v_tag || 'inactive_tbl', v_col_inactive_pk, 'id', 'RENAME_COLUMN',
        '{"new_column_name": "inactive_id"}'::jsonb
    )
    RETURNING change_id INTO v_chg_inact_tgt;

    -- Proposed change on v_src_deleted (source will be deleted next to test ON DELETE SET NULL)
    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_deleted, v_tag || 'deleted_source', v_del_src_asset, 'public',
        v_tag || 'del_src_tbl', v_col_del_src_amt, 'amount', 'MODIFY_TYPE',
        '{"old_data_type": "numeric(10,2)", "new_data_type": "numeric(12,2)"}'::jsonb
    )
    RETURNING change_id INTO v_chg_del_src;

    WITH ins_ra AS (
        INSERT INTO public.risk_assessments (
            change_id, risk_score, risk_level, direct_impact_count,
            indirect_impact_count, total_impact_count, max_traversal_depth, summary
        )
        VALUES
            (v_chg_add_0,     10, 'LOW',    0, 0, 0, 0, 'Test LOW zero-impact simulation'),
            (v_chg_del_1,     80, 'HIGH',   2, 0, 2, 1, 'Test HIGH 2-impact simulation'),
            (v_chg_del_2,     95, 'HIGH',   2, 2, 4, 2, 'Test HIGH 4-impact simulation'),
            (v_chg_inact_tgt, 45, 'MEDIUM', 1, 0, 1, 1, 'Test MEDIUM inactive/missing asset simulation'),
            (v_chg_del_src,   60, 'MEDIUM', 1, 0, 1, 1, 'Test MEDIUM deleted source simulation')
        RETURNING assessment_id, change_id
    )
    INSERT INTO public.impacted_assets (
        assessment_id, asset_id, asset_schema_name, asset_name,
        asset_type_snapshot, criticality_snapshot, impact_type, hop_distance,
        dependency_path, impact_reason
    )
    SELECT ra.assessment_id, v.asset_id, 'public', v.asset_name, v.atype, v.crit, v.itype, v.hop, v.dpath, 'Test impact'
    FROM ins_ra ra
    JOIN (
        VALUES
            -- 2 impacts for v_chg_del_1
            (v_chg_del_1, v_leaf,         v_tag || 'leaf_tbl',     'TABLE', 'LOW',    'DIRECT',   1, '["bridge","leaf"]'::jsonb),
            (v_chg_del_1, v_view_rep,     v_tag || 'summary_view', 'VIEW',  'MEDIUM', 'DIRECT',   1, '["bridge","view"]'::jsonb),
            -- 4 impacts for v_chg_del_2 (includes 1 HIGH criticality snapshot on bridge)
            (v_chg_del_2, v_bridge,       v_tag || 'bridge_tbl',   'TABLE', 'HIGH',   'DIRECT',   1, '["root","bridge"]'::jsonb),
            (v_chg_del_2, v_self_ref_tbl, v_tag || 'self_ref_tbl', 'TABLE', 'LOW',    'DIRECT',   1, '["root","self_ref"]'::jsonb),
            (v_chg_del_2, v_leaf,         v_tag || 'leaf_tbl',     'TABLE', 'LOW',    'INDIRECT', 2, '["root","bridge","leaf"]'::jsonb),
            (v_chg_del_2, v_view_rep,     v_tag || 'summary_view', 'VIEW',  'MEDIUM', 'INDIRECT', 2, '["root","bridge","view"]'::jsonb),
            -- 1 impact for v_chg_inact_tgt (v_purged_asset will be deleted -> MISSING)
            (v_chg_inact_tgt, v_purged_asset,  v_tag || 'purged_tbl',  'TABLE', 'LOW',  'DIRECT', 1, '["inactive","purged"]'::jsonb),
            -- 1 impact for v_chg_del_src (source will be deleted -> MISSING)
            (v_chg_del_src,   v_del_src_asset, v_tag || 'del_src_tbl', 'TABLE', 'HIGH', 'DIRECT', 1, '["del_src"]'::jsonb)
    ) AS v(chg_id, asset_id, asset_name, atype, crit, itype, hop, dpath)
      ON v.chg_id = ra.change_id;

    -- Soft-deactivate v_inactive_asset, delete v_purged_asset, and delete v_src_deleted
    -- AFTER simulation and impact records exist so strict triggers pass on INSERT
    -- and INACTIVE / MISSING / ON DELETE SET NULL historical cases remain tested.
    UPDATE public.data_assets
    SET is_active      = FALSE,
        deactivated_at = NOW()
    WHERE asset_id = v_inactive_asset;

    DELETE FROM public.data_assets  WHERE asset_id  = v_purged_asset;
    DELETE FROM public.data_sources WHERE source_id = v_src_deleted;

    -- ========================================================================
    -- STEP 2: Switch to datatrace_app via SET LOCAL ROLE
    -- ========================================================================
    SET LOCAL ROLE datatrace_app;

    IF current_user <> 'datatrace_app' THEN
        RAISE EXCEPTION '[FAIL] Expected current_user = datatrace_app, got %', current_user;
    END IF;
    RAISE NOTICE '[PASS] Switched to datatrace_app via SET LOCAL ROLE';

    -- ========================================================================
    -- STEP 3: Test Query 1 (INNER JOIN — Assets & Column Metadata)
    -- ========================================================================
    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE q1.asset_id = v_inactive_asset OR q1.column_name = 'old_col')
    INTO v_cnt, v_cnt_2
    FROM (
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
            ac.ordinal_position
    ) AS q1
    WHERE q1.source_id = v_src_main;

    IF v_cnt <> 13 OR v_cnt_2 <> 0 THEN
        RAISE EXCEPTION '[FAIL] Query 1 (INNER JOIN): expected 13 active cols and 0 inactive, got cnt=%, inactive=%', v_cnt, v_cnt_2;
    END IF;
    RAISE NOTICE '[PASS] Query 1 (INNER JOIN): returned 13 active columns for main source; inactive assets/columns excluded';

    -- ========================================================================
    -- STEP 4: Test Query 2 (LEFT JOIN — Assets With/Without Dependencies)
    -- ========================================================================
    SELECT
        COUNT(*) FILTER (WHERE q2.asset_id = v_standalone AND q2.has_downstream_dependency = FALSE AND q2.dependency_id IS NULL),
        COUNT(*) FILTER (WHERE q2.asset_id = v_leaf_inactive_edge AND q2.has_downstream_dependency = FALSE),
        COUNT(*) FILTER (WHERE q2.asset_id = v_inactive_asset),
        COUNT(*) FILTER (WHERE q2.asset_id = v_root_pure AND q2.has_downstream_dependency = TRUE)
    INTO v_cnt, v_cnt_2, v_cnt_3, v_cnt_4
    FROM (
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
            ae.downstream_asset_name NULLS LAST
    ) AS q2
    WHERE q2.source_name = v_tag || 'main_source';

    IF v_cnt <> 1 OR v_cnt_2 <> 1 OR v_cnt_3 <> 0 OR v_cnt_4 <> 2 THEN
        RAISE EXCEPTION '[FAIL] Query 2 (LEFT JOIN): standalone=%, leaf_inact=%, inact=%, root_down=%',
            v_cnt, v_cnt_2, v_cnt_3, v_cnt_4;
    END IF;
    RAISE NOTICE '[PASS] Query 2 (LEFT JOIN): preserved standalone assets without dependencies and filtered inactive edges/assets';

    -- ========================================================================
    -- STEP 5: Test Query 3 (RIGHT JOIN — Sources With/Without Active Assets)
    -- ========================================================================
    SELECT
        COUNT(*) FILTER (WHERE q3.source_id = v_src_empty AND q3.asset_id IS NULL AND q3.has_discovered_asset = FALSE),
        COUNT(*) FILTER (WHERE q3.source_id = v_src_main AND q3.has_discovered_asset = TRUE),
        COUNT(*) FILTER (WHERE q3.asset_id = v_inactive_asset)
    INTO v_cnt, v_cnt_2, v_cnt_3
    FROM (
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
            da.asset_name NULLS LAST
    ) AS q3
    WHERE q3.source_id IN (v_src_main, v_src_empty);

    IF v_cnt <> 1 OR v_cnt_2 <> 7 OR v_cnt_3 <> 0 THEN
        RAISE EXCEPTION '[FAIL] Query 3 (RIGHT JOIN): expected empty=1, main=7, inact=0; got empty=%, main=%, inact=%',
            v_cnt, v_cnt_2, v_cnt_3;
    END IF;
    RAISE NOTICE '[PASS] Query 3 (RIGHT JOIN): preserved empty source (asset_id IS NULL) and 7 active main assets';

    -- ========================================================================
    -- STEP 6: Test Query 4 (FULL OUTER JOIN — Upstream/Downstream Roles)
    -- ========================================================================
    v_cnt := 0;
    FOR v_rec IN
        SELECT *
        FROM (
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
                da.asset_name
        ) AS q4
        WHERE q4.source_id = v_src_main
    LOOP
        v_cnt := v_cnt + 1;
        IF v_rec.asset_id = v_root_pure THEN
            v_q4_root_cnt := v_q4_root_cnt + 1;
            IF v_rec.dependency_participation_role IS DISTINCT FROM 'UPSTREAM_ONLY (ROOT)'
               OR v_rec.outbound_downstream_edges IS DISTINCT FROM 2
               OR v_rec.inbound_upstream_edges IS DISTINCT FROM 0 THEN
                RAISE EXCEPTION '[FAIL] Query 4 root_pure mismatch: role=%, out=%, in=%',
                    v_rec.dependency_participation_role, v_rec.outbound_downstream_edges, v_rec.inbound_upstream_edges;
            END IF;
        ELSIF v_rec.asset_id = v_bridge THEN
            v_q4_bridge_cnt := v_q4_bridge_cnt + 1;
            IF v_rec.dependency_participation_role IS DISTINCT FROM 'BOTH_UPSTREAM_AND_DOWNSTREAM'
               OR v_rec.outbound_downstream_edges IS DISTINCT FROM 2
               OR v_rec.inbound_upstream_edges IS DISTINCT FROM 1 THEN
                RAISE EXCEPTION '[FAIL] Query 4 bridge mismatch: role=%, out=%, in=%',
                    v_rec.dependency_participation_role, v_rec.outbound_downstream_edges, v_rec.inbound_upstream_edges;
            END IF;
        ELSIF v_rec.asset_id = v_self_ref_tbl THEN
            v_q4_self_cnt := v_q4_self_cnt + 1;
            IF v_rec.dependency_participation_role IS DISTINCT FROM 'BOTH_UPSTREAM_AND_DOWNSTREAM'
               OR v_rec.outbound_downstream_edges IS DISTINCT FROM 1
               OR v_rec.inbound_upstream_edges IS DISTINCT FROM 2 THEN
                RAISE EXCEPTION '[FAIL] Query 4 self_ref mismatch: role=%, out=%, in=%',
                    v_rec.dependency_participation_role, v_rec.outbound_downstream_edges, v_rec.inbound_upstream_edges;
            END IF;
        ELSIF v_rec.asset_id = v_leaf THEN
            v_q4_leaf_cnt := v_q4_leaf_cnt + 1;
            IF v_rec.dependency_participation_role IS DISTINCT FROM 'DOWNSTREAM_ONLY (LEAF)'
               OR v_rec.outbound_downstream_edges IS DISTINCT FROM 0
               OR v_rec.inbound_upstream_edges IS DISTINCT FROM 1 THEN
                RAISE EXCEPTION '[FAIL] Query 4 leaf mismatch: role=%, out=%, in=%',
                    v_rec.dependency_participation_role, v_rec.outbound_downstream_edges, v_rec.inbound_upstream_edges;
            END IF;
        ELSIF v_rec.asset_id = v_view_rep THEN
            v_q4_view_cnt := v_q4_view_cnt + 1;
            IF v_rec.dependency_participation_role IS DISTINCT FROM 'DOWNSTREAM_ONLY (LEAF)'
               OR v_rec.outbound_downstream_edges IS DISTINCT FROM 0
               OR v_rec.inbound_upstream_edges IS DISTINCT FROM 1 THEN
                RAISE EXCEPTION '[FAIL] Query 4 view_rep mismatch: role=%, out=%, in=%',
                    v_rec.dependency_participation_role, v_rec.outbound_downstream_edges, v_rec.inbound_upstream_edges;
            END IF;
        ELSE
            RAISE EXCEPTION '[FAIL] Query 4: unexpected asset_id=% in dependency roles', v_rec.asset_id;
        END IF;
    END LOOP;

    IF v_cnt IS DISTINCT FROM 5
       OR v_q4_root_cnt IS DISTINCT FROM 1
       OR v_q4_bridge_cnt IS DISTINCT FROM 1
       OR v_q4_self_cnt IS DISTINCT FROM 1
       OR v_q4_leaf_cnt IS DISTINCT FROM 1
       OR v_q4_view_cnt IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION '[FAIL] Query 4 (FULL OUTER JOIN) count mismatch: total=%, root=%, bridge=%, self=%, leaf=%, view=%',
            v_cnt, v_q4_root_cnt, v_q4_bridge_cnt, v_q4_self_cnt, v_q4_leaf_cnt, v_q4_view_cnt;
    END IF;
    RAISE NOTICE '[PASS] Query 4 (FULL OUTER JOIN): verified exact 1-each UPSTREAM_ONLY, DOWNSTREAM_ONLY, and BOTH roles';

    -- ========================================================================
    -- STEP 7: Test Query 5 (SELF JOIN — Lineage Edges & Self-References)
    -- ========================================================================
    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE q5.is_self_reference = TRUE AND q5.upstream_asset_id = v_self_ref_tbl),
        COUNT(*) FILTER (WHERE q5.upstream_asset_id IN (v_other_a, v_other_b) OR q5.downstream_asset_id IN (v_other_a, v_other_b))
    INTO v_cnt, v_cnt_2, v_cnt_3
    FROM (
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
            ad.dependency_type
    ) AS q5
    WHERE q5.source_id = v_src_main;

    IF v_cnt <> 5 OR v_cnt_2 <> 1 OR v_cnt_3 <> 0 THEN
        RAISE EXCEPTION '[FAIL] Query 5 (SELF JOIN): expected edges=5, self=1, cross=0; got edges=%, self=%, cross=%',
            v_cnt, v_cnt_2, v_cnt_3;
    END IF;
    RAISE NOTICE '[PASS] Query 5 (SELF JOIN): verified 5 active source-isolated edges including 1 self-reference';

    -- ========================================================================
    -- STEP 8: Test Query 6 (Multi-Table JOIN — Snapshots & Live States)
    -- ========================================================================
    v_cnt := 0;
    FOR v_rec IN
        SELECT *
        FROM (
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
                ia.asset_name ASC NULLS LAST
        ) AS q6
        WHERE q6.change_id IN (v_chg_add_0, v_chg_del_1, v_chg_del_2, v_chg_inact_tgt, v_chg_del_src)
    LOOP
        v_cnt := v_cnt + 1;
        IF v_rec.change_id = v_chg_add_0 THEN
            v_q6_add_0_cnt := v_q6_add_0_cnt + 1;
            IF v_rec.source_id IS DISTINCT FROM v_src_main
               OR v_rec.source_name_snapshot IS DISTINCT FROM (v_tag || 'main_source')
               OR v_rec.current_source_name IS DISTINCT FROM (v_tag || 'main_source')
               OR v_rec.source_exists IS DISTINCT FROM TRUE
               OR v_rec.target_asset_live_status IS DISTINCT FROM 'ACTIVE'
               OR v_rec.impact_id IS NOT NULL
               OR v_rec.impacted_asset_live_status IS NOT NULL THEN
                RAISE EXCEPTION '[FAIL] Query 6 zero-impact check failed';
            END IF;
        ELSIF v_rec.change_id = v_chg_del_1 THEN
            v_q6_del_1_cnt := v_q6_del_1_cnt + 1;
            IF v_rec.source_id IS DISTINCT FROM v_src_main
               OR v_rec.target_asset_live_status IS DISTINCT FROM 'ACTIVE'
               OR v_rec.impacted_asset_live_status IS DISTINCT FROM 'ACTIVE' THEN
                RAISE EXCEPTION '[FAIL] Query 6 del_1 live status check failed';
            END IF;
        ELSIF v_rec.change_id = v_chg_del_2 THEN
            v_q6_del_2_cnt := v_q6_del_2_cnt + 1;
            IF v_rec.source_id IS DISTINCT FROM v_src_main
               OR v_rec.target_asset_live_status IS DISTINCT FROM 'ACTIVE'
               OR v_rec.impacted_asset_live_status IS DISTINCT FROM 'ACTIVE' THEN
                RAISE EXCEPTION '[FAIL] Query 6 del_2 live status check failed';
            END IF;
        ELSIF v_rec.change_id = v_chg_inact_tgt THEN
            v_q6_inact_cnt := v_q6_inact_cnt + 1;
            IF v_rec.source_id IS DISTINCT FROM v_src_main
               OR v_rec.target_asset_live_status IS DISTINCT FROM 'INACTIVE'
               OR v_rec.impacted_asset_live_status IS DISTINCT FROM 'MISSING' THEN
                RAISE EXCEPTION '[FAIL] Query 6 inactive/missing distinction failed: tgt=%, imp=%',
                    v_rec.target_asset_live_status, v_rec.impacted_asset_live_status;
            END IF;
        ELSIF v_rec.change_id = v_chg_del_src THEN
            v_q6_del_src_cnt := v_q6_del_src_cnt + 1;
            IF v_rec.source_id IS NOT NULL
               OR v_rec.current_source_name IS NOT NULL
               OR v_rec.source_exists IS DISTINCT FROM FALSE
               OR v_rec.source_name_snapshot IS DISTINCT FROM (v_tag || 'deleted_source')
               OR v_rec.target_asset_live_status IS DISTINCT FROM 'MISSING'
               OR v_rec.impacted_asset_live_status IS DISTINCT FROM 'MISSING' THEN
                RAISE EXCEPTION '[FAIL] Query 6 deleted-source snapshot preservation failed';
            END IF;
        ELSE
            RAISE EXCEPTION '[FAIL] Query 6 unexpected change_id=%', v_rec.change_id;
        END IF;
    END LOOP;

    -- Total rows = 1 (add_0) + 2 (del_1) + 4 (del_2) + 1 (inact_tgt) + 1 (del_src) = 9
    IF v_cnt IS DISTINCT FROM 9
       OR v_q6_add_0_cnt IS DISTINCT FROM 1
       OR v_q6_del_1_cnt IS DISTINCT FROM 2
       OR v_q6_del_2_cnt IS DISTINCT FROM 4
       OR v_q6_inact_cnt IS DISTINCT FROM 1
       OR v_q6_del_src_cnt IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION '[FAIL] Query 6 (Multi-table JOIN) row count mismatch: total=%, add0=%, del1=%, del2=%, inact=%, delsrc=%',
            v_cnt, v_q6_add_0_cnt, v_q6_del_1_cnt, v_q6_del_2_cnt, v_q6_inact_cnt, v_q6_del_src_cnt;
    END IF;
    RAISE NOTICE '[PASS] Query 6 (Multi-table JOIN): verified exact row counts, snapshots, zero-impact row, ACTIVE/INACTIVE/MISSING distinction';

    -- ========================================================================
    -- STEP 9: Test Query 7 (JOIN + GROUP BY — Source-Wise Metadata Stats)
    -- ========================================================================
    SELECT * INTO STRICT v_rec
    FROM (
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
        ORDER BY ds.source_name
    ) AS q7
    WHERE q7.source_id = v_src_main;

    IF v_rec.active_tables IS DISTINCT FROM 6
       OR v_rec.active_views IS DISTINCT FROM 1
       OR v_rec.high_criticality_assets IS DISTINCT FROM 1
       OR v_rec.medium_criticality_assets IS DISTINCT FROM 2
       OR v_rec.low_criticality_assets IS DISTINCT FROM 4
       OR v_rec.active_columns IS DISTINCT FROM 13
       OR v_rec.pk_columns IS DISTINCT FROM 6
       OR v_rec.fk_columns IS DISTINCT FROM 3
       OR v_rec.active_dependencies IS DISTINCT FROM 5
       OR v_rec.fk_dependencies IS DISTINCT FROM 4
       OR v_rec.view_dependencies IS DISTINCT FROM 1
       OR v_rec.manual_dependencies IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION '[FAIL] Query 7 (JOIN + GROUP BY) main counts mismatch: tbl=%, vw=%, col=%, dep=%',
            v_rec.active_tables, v_rec.active_views, v_rec.active_columns, v_rec.active_dependencies;
    END IF;

    -- Verify empty source returns strictly 1 row with all metadata counts = 0
    SELECT * INTO STRICT v_rec
    FROM (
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
        ORDER BY ds.source_name
    ) AS q7_empty
    WHERE q7_empty.source_id = v_src_empty;

    IF v_rec.active_tables IS DISTINCT FROM 0
       OR v_rec.active_views IS DISTINCT FROM 0
       OR v_rec.high_criticality_assets IS DISTINCT FROM 0
       OR v_rec.medium_criticality_assets IS DISTINCT FROM 0
       OR v_rec.low_criticality_assets IS DISTINCT FROM 0
       OR v_rec.active_columns IS DISTINCT FROM 0
       OR v_rec.pk_columns IS DISTINCT FROM 0
       OR v_rec.fk_columns IS DISTINCT FROM 0
       OR v_rec.active_dependencies IS DISTINCT FROM 0
       OR v_rec.fk_dependencies IS DISTINCT FROM 0
       OR v_rec.view_dependencies IS DISTINCT FROM 0
       OR v_rec.manual_dependencies IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION '[FAIL] Query 7 (JOIN + GROUP BY) empty source expected all zero counts';
    END IF;
    RAISE NOTICE '[PASS] Query 7 (JOIN + GROUP BY): exact main and zeroed empty-source stats verified (STRICT, no join multiplication)';

    -- ========================================================================
    -- STEP 10: Test Query 8 (JOIN + Aggregation — Risk & Impact Reporting)
    -- ========================================================================
    -- Verify both (v_src_main, DELETE_COLUMN) and deleted-source MODIFY_TYPE
    -- using the exact verbatim Query 8 implementation.
    v_cnt := 0;
    FOR v_rec IN
        SELECT *
        FROM (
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
                pc.change_type
        ) AS q8
        WHERE (q8.source_id = v_src_main AND q8.change_type = 'DELETE_COLUMN')
           OR (q8.source_name = v_tag || 'deleted_source' AND q8.change_type = 'MODIFY_TYPE')
    LOOP
        v_cnt := v_cnt + 1;
        IF v_rec.source_id = v_src_main AND v_rec.change_type = 'DELETE_COLUMN' THEN
            v_q8_main_cnt := v_q8_main_cnt + 1;
            IF v_rec.source_name IS DISTINCT FROM (v_tag || 'main_source')
               OR v_rec.source_exists IS DISTINCT FROM TRUE
               OR v_rec.simulation_count IS DISTINCT FROM 2
               OR v_rec.low_risk_count IS DISTINCT FROM 0
               OR v_rec.medium_risk_count IS DISTINCT FROM 0
               OR v_rec.high_risk_count IS DISTINCT FROM 2
               OR v_rec.avg_risk_score IS DISTINCT FROM 87.50
               OR v_rec.max_risk_score IS DISTINCT FROM 95
               OR v_rec.stored_direct_impact_total IS DISTINCT FROM 4
               OR v_rec.stored_indirect_impact_total IS DISTINCT FROM 2
               OR v_rec.stored_total_impact_total IS DISTINCT FROM 6
               OR v_rec.stored_max_traversal_depth IS DISTINCT FROM 2
               OR v_rec.derived_direct_impact_rows IS DISTINCT FROM 4
               OR v_rec.derived_indirect_impact_rows IS DISTINCT FROM 2
               OR v_rec.derived_total_impact_rows IS DISTINCT FROM 6
               OR v_rec.derived_high_criticality_impacts IS DISTINCT FROM 1
               OR v_rec.derived_max_hop_observed IS DISTINCT FROM 2 THEN
                RAISE EXCEPTION '[FAIL] Query 8 (main DELETE_COLUMN) failed: sim=%, avg=%, stored_tot=%, derived_tot=%',
                    v_rec.simulation_count, v_rec.avg_risk_score,
                    v_rec.stored_total_impact_total, v_rec.derived_total_impact_rows;
            END IF;
        ELSIF v_rec.source_name = v_tag || 'deleted_source' AND v_rec.change_type = 'MODIFY_TYPE' THEN
            v_q8_del_cnt := v_q8_del_cnt + 1;
            IF v_rec.source_id IS NOT NULL
               OR v_rec.source_exists IS DISTINCT FROM FALSE
               OR v_rec.simulation_count IS DISTINCT FROM 1
               OR v_rec.low_risk_count IS DISTINCT FROM 0
               OR v_rec.medium_risk_count IS DISTINCT FROM 1
               OR v_rec.high_risk_count IS DISTINCT FROM 0
               OR v_rec.avg_risk_score IS DISTINCT FROM 60.00
               OR v_rec.stored_total_impact_total IS DISTINCT FROM 1
               OR v_rec.derived_total_impact_rows IS DISTINCT FROM 1 THEN
                RAISE EXCEPTION '[FAIL] Query 8 deleted-source historical aggregation failed';
            END IF;
        ELSE
            RAISE EXCEPTION '[FAIL] Query 8 unexpected aggregate row';
        END IF;
    END LOOP;

    IF v_cnt IS DISTINCT FROM 2
       OR v_q8_main_cnt IS DISTINCT FROM 1
       OR v_q8_del_cnt IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION '[FAIL] Query 8 aggregate row count mismatch: total=%, main=%, del=%',
            v_cnt, v_q8_main_cnt, v_q8_del_cnt;
    END IF;

    RAISE NOTICE '[PASS] Query 8 (JOIN + Aggregation): verified un-inflated avg_risk_score=87.50, stored vs. derived totals, and deleted-source history';

    RESET ROLE;
    RAISE NOTICE '[PASS] All automated runtime tests for database/joins.sql passed; rolling back temporary test fixtures.';
END $$;

ROLLBACK;
