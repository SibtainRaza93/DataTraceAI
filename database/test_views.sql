-- ============================================================================
-- DataTrace AI - Automated Runtime Test Suite for views.sql (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool (Execute Script / F5) or psql
--
-- Purpose:
--   Comprehensively verifies all seven PostgreSQL views installed by
--   database/views.sql:
--     1. Installation & security (7 views, security_invoker=true, datatrace_app
--        SELECT-only privileges, zero PUBLIC privileges via aclexplode,
--        no credential fields in projections, write attempts rejected via
--        SQLSTATE 42501 privilege error or 55000 non-updatable view error)
--     2. public.v_source_overview
--     3. public.v_asset_catalog
--     4. public.v_data_lineage
--     5. public.v_simulation_history
--     6. public.v_impact_details
--     7. public.v_risk_dashboard
--     8. public.v_audit_history
--
-- Safety & Rollback Behavior:
--   - Wrapped in BEGIN ... ROLLBACK so zero test records persist.
--   - Uses dynamic IDs via INSERT ... RETURNING and pg_backend_pid()-scoped
--     names to avoid colliding with or modifying any existing rows.
--   - Complies with strict triggers in database/triggers.sql by inserting
--     active references before deactivating or deleting metadata.
--   - Note: PostgreSQL GENERATED ALWAYS AS IDENTITY sequences may still
--     advance even though the transaction is rolled back (standard PG behavior).
-- ============================================================================

BEGIN;

DO $$
DECLARE
    v_tag                     TEXT := '__test_views_' || pg_backend_pid()::TEXT || '_';

    -- Verification scratch variables
    v_cnt                     INTEGER;
    v_cnt_2                   INTEGER;
    v_cnt_3                   INTEGER;
    v_sqlstate                TEXT;
    v_err_msg                 TEXT;
    v_rec                     RECORD;

    -- Sources
    v_src_main                INTEGER;
    v_src_empty               INTEGER;
    v_src_other               INTEGER;
    v_src_deleted             INTEGER;

    -- Assets
    v_root                    INTEGER;
    v_bridge                  INTEGER;
    v_self_ref                INTEGER;
    v_leaf                    INTEGER;
    v_view_rep                INTEGER;
    v_inact_asset             INTEGER;
    v_purged_asset            INTEGER;
    v_leaf_inact_edge         INTEGER;
    v_other_a                 INTEGER;
    v_other_b                 INTEGER;
    v_del_src_tbl             INTEGER;

    -- Columns
    v_col_root_pk             INTEGER;
    v_col_bridge_pk           INTEGER;
    v_col_inact               INTEGER;
    v_col_del_src             INTEGER;

    -- Dependencies
    v_dep_rb                  INTEGER;

    -- Simulations & Assessments
    v_chg_pending             INTEGER;
    v_chg_add_low             INTEGER;
    v_chg_del_med             INTEGER;
    v_chg_del_high            INTEGER;
    v_chg_inact_tgt           INTEGER;
    v_chg_del_src             INTEGER;

    v_ra_low                  INTEGER;
    v_ra_med                  INTEGER;
    v_ra_high                 INTEGER;
    v_ra_del_src              INTEGER;

    -- Audit logs
    v_log_main                INTEGER;
    v_log_del_src             INTEGER;

    -- Per-item uniqueness counters for multi-row view checks
    v_seen_1                  INTEGER := 0;
    v_seen_2                  INTEGER := 0;
    v_seen_3                  INTEGER := 0;
    v_seen_4                  INTEGER := 0;
    v_seen_5                  INTEGER := 0;
    v_seen_6                  INTEGER := 0;
BEGIN
    -- ========================================================================
    -- STEP 0: Guard Execution Database
    -- ========================================================================
    IF current_database() IS DISTINCT FROM 'datatrace_db' THEN
        RAISE EXCEPTION '[FAIL] database/test_views.sql must execute in datatrace_db, current database is %',
            current_database();
    END IF;
    RAISE NOTICE '[PASS] Confirmed execution database is datatrace_db';

    -- ========================================================================
    -- STEP 1: Installation, Security & Projection Checks (Catalog Inspection)
    -- ========================================================================
    SELECT COUNT(*)
    INTO v_cnt
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'v'
      AND c.relname IN (
          'v_source_overview',
          'v_asset_catalog',
          'v_data_lineage',
          'v_simulation_history',
          'v_impact_details',
          'v_risk_dashboard',
          'v_audit_history'
      )
      AND 'security_invoker=true' = ANY(c.reloptions);

    IF v_cnt IS DISTINCT FROM 7 THEN
        RAISE EXCEPTION '[FAIL] Expected 7 views with security_invoker=true, found %', v_cnt;
    END IF;

    -- Verify datatrace_app has strictly SELECT (no write/DDL) and PUBLIC has none
    SELECT
        COUNT(*) FILTER (
            WHERE has_table_privilege('datatrace_app', c.oid, 'SELECT')     = TRUE
              AND has_table_privilege('datatrace_app', c.oid, 'INSERT')     = FALSE
              AND has_table_privilege('datatrace_app', c.oid, 'UPDATE')     = FALSE
              AND has_table_privilege('datatrace_app', c.oid, 'DELETE')     = FALSE
              AND has_table_privilege('datatrace_app', c.oid, 'TRUNCATE')   = FALSE
              AND has_table_privilege('datatrace_app', c.oid, 'REFERENCES') = FALSE
              AND has_table_privilege('datatrace_app', c.oid, 'TRIGGER')    = FALSE
        ),
        COUNT(*) FILTER (
            WHERE NOT EXISTS (
                SELECT 1
                FROM pg_catalog.aclexplode(
                    COALESCE(c.relacl, pg_catalog.acldefault('r', c.relowner))
                ) AS acl
                WHERE acl.grantee = 0
            )
        )
    INTO v_cnt, v_cnt_2
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'v'
      AND c.relname IN (
          'v_source_overview',
          'v_asset_catalog',
          'v_data_lineage',
          'v_simulation_history',
          'v_impact_details',
          'v_risk_dashboard',
          'v_audit_history'
      );

    IF v_cnt IS DISTINCT FROM 7 OR v_cnt_2 IS DISTINCT FROM 7 THEN
        RAISE EXCEPTION '[FAIL] View privilege verification failed: app_select_only=%, no_public=%',
            v_cnt, v_cnt_2;
    END IF;

    -- Verify credential fields are absent from all 7 view projections
    SELECT COUNT(*)
    INTO v_cnt
    FROM information_schema.columns col
    WHERE col.table_schema = 'public'
      AND col.table_name IN (
          'v_source_overview',
          'v_asset_catalog',
          'v_data_lineage',
          'v_simulation_history',
          'v_impact_details',
          'v_risk_dashboard',
          'v_audit_history'
      )
      AND (
          col.column_name IN ('credential_env_key', 'db_username', 'password')
          OR col.column_name ILIKE '%password%'
          OR col.column_name ILIKE '%secret%'
      );

    IF v_cnt IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION '[FAIL] Sensitive credential column exposed in view projections (count=%)', v_cnt;
    END IF;
    RAISE NOTICE '[PASS] All 7 views verified (security_invoker=true, SELECT-only for datatrace_app, 0 PUBLIC grants, no credential fields)';

    -- ========================================================================
    -- STEP 2: Build Trigger-Compliant Test Fixtures Under datatrace_app
    -- ========================================================================
    SET LOCAL ROLE datatrace_app;

    IF current_user IS DISTINCT FROM 'datatrace_app' THEN
        RAISE EXCEPTION '[FAIL] Expected current_user = datatrace_app, got %', current_user;
    END IF;

    -- 2A. Register 4 sources (main, empty, other, deleted)
    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status, last_discovered_at
    )
    VALUES (
        v_tag || 'main_src', 'POSTGRESQL', 'localhost', 5432, 'views_main_db',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'CONNECTED', NOW()
    )
    RETURNING source_id INTO v_src_main;

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status
    )
    VALUES (
        v_tag || 'empty_src', 'POSTGRESQL', 'localhost', 5432, 'views_empty_db',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'PENDING'
    )
    RETURNING source_id INTO v_src_empty;

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status, last_discovered_at
    )
    VALUES (
        v_tag || 'other_src', 'POSTGRESQL', 'localhost', 5432, 'views_other_db',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'CONNECTED', NOW()
    )
    RETURNING source_id INTO v_src_other;

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status, last_discovered_at
    )
    VALUES (
        v_tag || 'deleted_src', 'POSTGRESQL', 'localhost', 5432, 'views_deleted_db',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'CONNECTED', NOW()
    )
    RETURNING source_id INTO v_src_deleted;

    -- 2B. Create assets (v_inact_asset and v_purged_asset start ACTIVE)
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'root_tbl', 'TABLE', 'HIGH', TRUE)
    RETURNING asset_id INTO v_root;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'bridge_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_bridge;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'self_ref_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_self_ref;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'leaf_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_leaf;

    -- Active VIEW with 0 columns (tests v_asset_catalog zero-column visibility)
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'summary_view', 'VIEW', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_view_rep;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'inact_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_inact_asset;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'purged_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_purged_asset;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'leaf_inact_edge_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_leaf_inact_edge;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_other, 'public', v_tag || 'other_a_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_other_a;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_other, 'public', v_tag || 'other_b_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_other_b;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_deleted, 'public', v_tag || 'del_src_tbl', 'TABLE', 'HIGH', TRUE)
    RETURNING asset_id INTO v_del_src_tbl;

    -- 2C. Create columns:
    --   v_root: 3 active (1 PK, 1 UNIQUE, 0 FK) + 1 inactive
    --   v_bridge: 2 active (1 PK, 1 FK)
    --   v_self_ref: 2 active (1 PK, 1 FK)
    --   v_leaf: 2 active (1 PK, 1 FK)
    --   v_leaf_inact_edge: 1 active (1 PK)
    --   v_view_rep: 0 columns
    --   Total active columns on active main assets (after deactivation) = 10
    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES (v_root, 'id', 1, 'integer', FALSE, TRUE, TRUE)
    RETURNING column_id INTO v_col_root_pk;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_unique, is_active)
    VALUES (v_root, 'code', 2, 'character varying', FALSE, TRUE, TRUE);

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES (v_root, 'notes', 3, 'text', TRUE, TRUE);

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active, deactivated_at)
    VALUES (v_root, 'old_col', 4, 'text', TRUE, FALSE, NOW());

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES (v_bridge, 'id', 1, 'integer', FALSE, TRUE, TRUE)
    RETURNING column_id INTO v_col_bridge_pk;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_foreign_key, is_active)
    VALUES (v_bridge, 'root_id', 2, 'integer', FALSE, TRUE, TRUE);

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_foreign_key, is_active)
    VALUES
        (v_self_ref, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE),
        (v_self_ref, 'parent_id', 2, 'integer', TRUE, FALSE, TRUE, TRUE),
        (v_leaf, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE),
        (v_leaf, 'bridge_id', 2, 'integer', FALSE, FALSE, TRUE, TRUE),
        (v_leaf_inact_edge, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE),
        (v_other_a, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE),
        (v_other_b, 'id', 1, 'integer', FALSE, TRUE, FALSE, TRUE);

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES (v_inact_asset, 'id', 1, 'integer', FALSE, TRUE, TRUE)
    RETURNING column_id INTO v_col_inact;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES (v_del_src_tbl, 'amount', 1, 'numeric', FALSE, TRUE)
    RETURNING column_id INTO v_col_del_src;

    -- 2D. Create dependencies (4 valid active edges in v_src_main after deactivation):
    INSERT INTO public.asset_dependencies (
        source_id, upstream_asset_id, downstream_asset_id, dependency_type,
        constraint_name, column_mappings, is_active
    )
    VALUES (
        v_src_main, v_root, v_bridge, 'FOREIGN_KEY', 'fk_tv_rb',
        '[{"upstream_column":"id","downstream_column":"root_id","position":1}]'::jsonb, TRUE
    )
    RETURNING dependency_id INTO v_dep_rb;

    INSERT INTO public.asset_dependencies (
        source_id, upstream_asset_id, downstream_asset_id, dependency_type, constraint_name, is_active
    )
    VALUES
        (v_src_main, v_bridge,   v_leaf,            'FOREIGN_KEY',    'fk_tv_bl',       TRUE),
        (v_src_main, v_bridge,   v_view_rep,        'VIEW_REFERENCE', NULL,             TRUE),
        (v_src_main, v_self_ref, v_self_ref,        'FOREIGN_KEY',    'fk_tv_self',     TRUE),
        (v_src_main, v_root,     v_leaf_inact_edge, 'FOREIGN_KEY',    'fk_tv_inact_e',  FALSE),
        (v_src_main, v_root,     v_inact_asset,     'FOREIGN_KEY',    'fk_tv_to_inact', TRUE),
        (v_src_other, v_other_a, v_other_b,         'FOREIGN_KEY',    'fk_tv_other_ab', TRUE);

    -- 2E. Create simulations (assessed + unassessed + zero-impact + unequal impacts)
    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, status
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_leaf, 'public',
        v_tag || 'leaf_tbl', NULL, 'pending_col', 'ADD_COLUMN', 'PENDING'
    )
    RETURNING change_id INTO v_chg_pending;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, status
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_root, 'public',
        v_tag || 'root_tbl', NULL, 'note_col', 'ADD_COLUMN', 'ANALYZED'
    )
    RETURNING change_id INTO v_chg_add_low;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, status
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_bridge, 'public',
        v_tag || 'bridge_tbl', v_col_bridge_pk, 'id', 'DELETE_COLUMN', 'ANALYZED'
    )
    RETURNING change_id INTO v_chg_del_med;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, status
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_root, 'public',
        v_tag || 'root_tbl', v_col_root_pk, 'id', 'DELETE_COLUMN', 'ANALYZED'
    )
    RETURNING change_id INTO v_chg_del_high;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, status
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_inact_asset, 'public',
        v_tag || 'inact_tbl', v_col_inact, 'id', 'RENAME_COLUMN', 'PENDING'
    )
    RETURNING change_id INTO v_chg_inact_tgt;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, status
    )
    VALUES (
        v_src_deleted, v_tag || 'deleted_src', v_del_src_tbl, 'public',
        v_tag || 'del_src_tbl', v_col_del_src, 'amount', 'MODIFY_TYPE', 'ANALYZED'
    )
    RETURNING change_id INTO v_chg_del_src;

    -- Assessments: main_src has LOW(35, 0 imp), MEDIUM(65, 2 imp), HIGH(95, 4 imp) -> avg=65.00
    INSERT INTO public.risk_assessments (
        change_id, risk_score, risk_level, direct_impact_count,
        indirect_impact_count, total_impact_count, max_traversal_depth, summary
    )
    VALUES (v_chg_add_low, 35, 'LOW', 0, 0, 0, 0, 'Zero-impact LOW assessment')
    RETURNING assessment_id INTO v_ra_low;

    INSERT INTO public.risk_assessments (
        change_id, risk_score, risk_level, direct_impact_count,
        indirect_impact_count, total_impact_count, max_traversal_depth, summary
    )
    VALUES (v_chg_del_med, 65, 'MEDIUM', 1, 1, 2, 2, 'Two-impact MEDIUM assessment')
    RETURNING assessment_id INTO v_ra_med;

    INSERT INTO public.risk_assessments (
        change_id, risk_score, risk_level, direct_impact_count,
        indirect_impact_count, total_impact_count, max_traversal_depth, summary
    )
    VALUES (v_chg_del_high, 95, 'HIGH', 2, 2, 4, 2, 'Four-impact HIGH assessment')
    RETURNING assessment_id INTO v_ra_high;

    INSERT INTO public.risk_assessments (
        change_id, risk_score, risk_level, direct_impact_count,
        indirect_impact_count, total_impact_count, max_traversal_depth, summary
    )
    VALUES (v_chg_del_src, 70, 'HIGH', 1, 0, 1, 1, 'Deleted-source HIGH assessment')
    RETURNING assessment_id INTO v_ra_del_src;

    -- Impacted assets (all active and same-source at insertion time)
    INSERT INTO public.impacted_assets (
        assessment_id, asset_id, asset_schema_name, asset_name,
        asset_type_snapshot, criticality_snapshot, impact_type, hop_distance,
        dependency_path, impact_reason
    )
    VALUES
        -- 2 impacts on v_ra_med (1 ACTIVE, 1 soon-to-be INACTIVE)
        (v_ra_med,     v_leaf,         'public', v_tag || 'leaf_tbl',    'TABLE', 'LOW',    'DIRECT',   1, '["bridge","leaf"]'::jsonb,       'Direct FK'),
        (v_ra_med,     v_inact_asset,  'public', v_tag || 'inact_tbl',   'TABLE', 'LOW',    'INDIRECT', 2, '["bridge","leaf","inact"]'::jsonb,'Indirect test'),
        -- 4 impacts on v_ra_high (3 ACTIVE, 1 soon-to-be MISSING)
        (v_ra_high,    v_bridge,       'public', v_tag || 'bridge_tbl',  'TABLE', 'MEDIUM', 'DIRECT',   1, '["root","bridge"]'::jsonb,       'Direct FK'),
        (v_ra_high,    v_view_rep,     'public', v_tag || 'summary_view','VIEW',  'MEDIUM', 'DIRECT',   1, '["root","view"]'::jsonb,         'Direct view'),
        (v_ra_high,    v_leaf,         'public', v_tag || 'leaf_tbl',    'TABLE', 'LOW',    'INDIRECT', 2, '["root","bridge","leaf"]'::jsonb,'Indirect FK'),
        (v_ra_high,    v_purged_asset, 'public', v_tag || 'purged_tbl',  'TABLE', 'LOW',    'INDIRECT', 2, '["root","purged"]'::jsonb,       'Soon-deleted asset'),
        -- 1 impact on v_ra_del_src (soon-to-be MISSING via source delete)
        (v_ra_del_src, v_del_src_tbl,  'public', v_tag || 'del_src_tbl', 'TABLE', 'HIGH',   'DIRECT',   1, '["del_src_tbl"]'::jsonb,         'Deleted source impact');

    -- 2F. Audit log entries (main + deleted source)
    INSERT INTO public.audit_logs (
        source_id, event_type, entity_type, entity_id, actor, action_summary, details
    )
    VALUES (
        v_src_main, 'DISCOVERY_COMPLETED', 'DATA_SOURCE', v_src_main, 'datatrace_app',
        'Main source discovery log', '{"assets": 6}'::jsonb
    )
    RETURNING log_id INTO v_log_main;

    INSERT INTO public.audit_logs (
        source_id, event_type, entity_type, entity_id, actor, action_summary, details
    )
    VALUES (
        v_src_deleted, 'SIMULATION_EXECUTED', 'PROPOSED_CHANGE', v_chg_del_src, 'datatrace_app',
        'Deleted source audit log', '{"risk": 70}'::jsonb
    )
    RETURNING log_id INTO v_log_del_src;

    -- 2G. Perform deactivation & deletions AFTER simulation/impact creation
    UPDATE public.data_assets
    SET is_active = FALSE, deactivated_at = NOW()
    WHERE asset_id = v_inact_asset;

    DELETE FROM public.data_assets  WHERE asset_id  = v_purged_asset;
    DELETE FROM public.data_sources WHERE source_id = v_src_deleted;

    -- ========================================================================
    -- STEP 3: Test Actual SELECT Access & Write Rejections (42501 or 55000)
    -- Note: Join/aggregate views are non-updatable in PostgreSQL, so the
    -- rewriter may raise SQLSTATE 55000 (cannot insert/update/delete view)
    -- before executor privilege checks raise SQLSTATE 42501. Both confirm
    -- writes are rejected, alongside STEP 1's strict catalog ACL assertions.
    -- ========================================================================
    PERFORM 1 FROM public.v_source_overview    LIMIT 1;
    PERFORM 1 FROM public.v_asset_catalog      LIMIT 1;
    PERFORM 1 FROM public.v_data_lineage       LIMIT 1;
    PERFORM 1 FROM public.v_simulation_history LIMIT 1;
    PERFORM 1 FROM public.v_impact_details     LIMIT 1;
    PERFORM 1 FROM public.v_risk_dashboard     LIMIT 1;
    PERFORM 1 FROM public.v_audit_history      LIMIT 1;

    BEGIN
        INSERT INTO public.v_audit_history (event_type, entity_type, actor, action_summary)
        VALUES ('X', 'Y', 'app', 'unauth');
        RAISE EXCEPTION '[FAIL] INSERT on v_audit_history unexpectedly succeeded';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF NOT (
            v_sqlstate = '42501'
            OR (v_sqlstate = '55000' AND v_err_msg ILIKE '%cannot insert into%v_audit_history%')
        ) THEN
            RAISE EXCEPTION '[FAIL] Expected 42501 or 55000 on v_audit_history INSERT, got % (%)',
                v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        UPDATE public.v_simulation_history SET change_status = 'ARCHIVED' WHERE change_id = v_chg_add_low;
        RAISE EXCEPTION '[FAIL] UPDATE on v_simulation_history unexpectedly succeeded';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF NOT (
            v_sqlstate = '42501'
            OR (v_sqlstate = '55000' AND v_err_msg ILIKE '%cannot update%v_simulation_history%')
        ) THEN
            RAISE EXCEPTION '[FAIL] Expected 42501 or 55000 on v_simulation_history UPDATE, got % (%)',
                v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        DELETE FROM public.v_data_lineage WHERE dependency_id = v_dep_rb;
        RAISE EXCEPTION '[FAIL] DELETE on v_data_lineage unexpectedly succeeded';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF NOT (
            v_sqlstate = '42501'
            OR (v_sqlstate = '55000' AND v_err_msg ILIKE '%cannot delete from%v_data_lineage%')
        ) THEN
            RAISE EXCEPTION '[FAIL] Expected 42501 or 55000 on v_data_lineage DELETE, got % (%)',
                v_sqlstate, v_err_msg;
        END IF;
    END;
    RAISE NOTICE '[PASS] datatrace_app SELECT succeeded on all 7 views; write attempts rejected (SQLSTATE 42501 privilege or 55000 non-updatable view)';

    -- ========================================================================
    -- STEP 4: Functional Tests for All 7 Views
    -- ========================================================================

    -- 4.1 v_source_overview (main + empty)
    SELECT * INTO STRICT v_rec FROM public.v_source_overview WHERE source_id = v_src_main;
    IF v_rec.active_table_count IS DISTINCT FROM 5
       OR v_rec.active_view_count IS DISTINCT FROM 1
       OR v_rec.active_column_count IS DISTINCT FROM 10
       OR v_rec.active_dependency_count IS DISTINCT FROM 4 THEN
        RAISE EXCEPTION '[FAIL] v_source_overview(main): tbl=%, vw=%, col=%, dep=%',
            v_rec.active_table_count, v_rec.active_view_count,
            v_rec.active_column_count, v_rec.active_dependency_count;
    END IF;

    SELECT * INTO STRICT v_rec FROM public.v_source_overview WHERE source_id = v_src_empty;
    IF v_rec.active_table_count IS DISTINCT FROM 0
       OR v_rec.active_view_count IS DISTINCT FROM 0
       OR v_rec.active_column_count IS DISTINCT FROM 0
       OR v_rec.active_dependency_count IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION '[FAIL] v_source_overview(empty) expected all zeros';
    END IF;
    RAISE NOTICE '[PASS] v_source_overview verified (exact counts, empty source zeroed, inactive excluded, no join multiplication)';

    -- 4.2 v_asset_catalog (active only, zero-col view visible, PK/FK/unique stats)
    SELECT COUNT(*) INTO v_cnt FROM public.v_asset_catalog WHERE source_id = v_src_main;
    IF v_cnt IS DISTINCT FROM 6 THEN
        RAISE EXCEPTION '[FAIL] v_asset_catalog(main) expected 6 active assets, got %', v_cnt;
    END IF;

    SELECT * INTO STRICT v_rec FROM public.v_asset_catalog WHERE asset_id = v_root;
    IF v_rec.active_column_count IS DISTINCT FROM 3
       OR v_rec.primary_key_count IS DISTINCT FROM 1
       OR v_rec.unique_column_count IS DISTINCT FROM 1
       OR v_rec.foreign_key_count IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION '[FAIL] v_asset_catalog(root) stats mismatch';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.v_asset_catalog WHERE asset_id = v_view_rep;
    IF v_rec.active_column_count IS DISTINCT FROM 0
       OR v_rec.asset_type IS DISTINCT FROM 'VIEW' THEN
        RAISE EXCEPTION '[FAIL] v_asset_catalog(summary_view) zero-column asset check failed';
    END IF;

    SELECT COUNT(*) INTO v_cnt FROM public.v_asset_catalog WHERE asset_id = v_inact_asset;
    IF v_cnt IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION '[FAIL] v_asset_catalog leaked inactive asset';
    END IF;
    RAISE NOTICE '[PASS] v_asset_catalog verified (active only, PK/FK/unique counts, zero-column asset preserved)';

    -- 4.3 v_data_lineage (isolation, active endpoints, self-reference)
    v_cnt := 0;
    v_seen_1 := 0;
    v_seen_2 := 0;
    v_seen_3 := 0;
    v_seen_4 := 0;
    FOR v_rec IN
        SELECT * FROM public.v_data_lineage WHERE source_id = v_src_main
    LOOP
        v_cnt := v_cnt + 1;
        IF v_rec.upstream_asset_id = v_root AND v_rec.downstream_asset_id = v_bridge THEN
            v_seen_1 := v_seen_1 + 1;
            IF v_rec.is_self_reference IS DISTINCT FROM FALSE
               OR jsonb_array_length(v_rec.column_mappings) IS DISTINCT FROM 1 THEN
                RAISE EXCEPTION '[FAIL] v_data_lineage root->bridge attributes invalid';
            END IF;
        ELSIF v_rec.upstream_asset_id = v_bridge AND v_rec.downstream_asset_id = v_leaf THEN
            v_seen_2 := v_seen_2 + 1;
        ELSIF v_rec.upstream_asset_id = v_bridge AND v_rec.downstream_asset_id = v_view_rep THEN
            v_seen_3 := v_seen_3 + 1;
            IF v_rec.dependency_type IS DISTINCT FROM 'VIEW_REFERENCE' THEN
                RAISE EXCEPTION '[FAIL] v_data_lineage bridge->view type mismatch';
            END IF;
        ELSIF v_rec.upstream_asset_id = v_self_ref AND v_rec.downstream_asset_id = v_self_ref THEN
            v_seen_4 := v_seen_4 + 1;
            IF v_rec.is_self_reference IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION '[FAIL] v_data_lineage self-reference flag invalid';
            END IF;
        ELSE
            RAISE EXCEPTION '[FAIL] v_data_lineage returned unexpected/inactive edge %', v_rec.dependency_id;
        END IF;
    END LOOP;

    IF v_cnt IS DISTINCT FROM 4
       OR v_seen_1 IS DISTINCT FROM 1
       OR v_seen_2 IS DISTINCT FROM 1
       OR v_seen_3 IS DISTINCT FROM 1
       OR v_seen_4 IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION '[FAIL] v_data_lineage edge counts mismatch: total=%, e=%,%,%,%',
            v_cnt, v_seen_1, v_seen_2, v_seen_3, v_seen_4;
    END IF;

    SELECT COUNT(*) INTO v_cnt FROM public.v_data_lineage WHERE source_id = v_src_other;
    IF v_cnt IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION '[FAIL] v_data_lineage(other_src) expected 1 isolated edge, got %', v_cnt;
    END IF;
    RAISE NOTICE '[PASS] v_data_lineage verified (4 active source-isolated edges, self-ref preserved, inactive excluded)';

    -- 4.4 v_simulation_history (assessed/unassessed, ACTIVE/INACTIVE/MISSING, deleted source)
    SELECT * INTO STRICT v_rec FROM public.v_simulation_history WHERE change_id = v_chg_pending;
    IF v_rec.is_assessed IS DISTINCT FROM FALSE
       OR v_rec.assessment_id IS NOT NULL
       OR v_rec.target_asset_live_status IS DISTINCT FROM 'ACTIVE' THEN
        RAISE EXCEPTION '[FAIL] v_simulation_history unassessed check failed';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.v_simulation_history WHERE change_id = v_chg_del_high;
    IF v_rec.is_assessed IS DISTINCT FROM TRUE
       OR v_rec.risk_score IS DISTINCT FROM 95
       OR v_rec.risk_level IS DISTINCT FROM 'HIGH'
       OR v_rec.total_impact_count IS DISTINCT FROM 4
       OR v_rec.target_asset_live_status IS DISTINCT FROM 'ACTIVE' THEN
        RAISE EXCEPTION '[FAIL] v_simulation_history HIGH assessed check failed';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.v_simulation_history WHERE change_id = v_chg_inact_tgt;
    IF v_rec.target_asset_live_status IS DISTINCT FROM 'INACTIVE'
       OR v_rec.target_asset_name IS DISTINCT FROM (v_tag || 'inact_tbl') THEN
        RAISE EXCEPTION '[FAIL] v_simulation_history INACTIVE target check failed';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.v_simulation_history WHERE change_id = v_chg_del_src;
    IF v_rec.source_id IS NOT NULL
       OR v_rec.current_source_name IS NOT NULL
       OR v_rec.source_exists IS DISTINCT FROM FALSE
       OR v_rec.source_name_snapshot IS DISTINCT FROM (v_tag || 'deleted_src')
       OR v_rec.target_asset_live_status IS DISTINCT FROM 'MISSING'
       OR v_rec.risk_score IS DISTINCT FROM 70 THEN
        RAISE EXCEPTION '[FAIL] v_simulation_history deleted-source snapshot check failed';
    END IF;
    RAISE NOTICE '[PASS] v_simulation_history verified (assessed/unassessed, scores, snapshots, ACTIVE/INACTIVE/MISSING)';

    -- 4.5 v_impact_details (ACTIVE, INACTIVE, MISSING impacted states + deleted source)
    SELECT COUNT(*) INTO v_cnt
    FROM public.v_impact_details
    WHERE change_id IN (v_chg_del_med, v_chg_del_high, v_chg_del_src);
    IF v_cnt IS DISTINCT FROM 7 THEN
        RAISE EXCEPTION '[FAIL] v_impact_details expected 7 impact rows, got %', v_cnt;
    END IF;

    SELECT * INTO STRICT v_rec
    FROM public.v_impact_details
    WHERE assessment_id = v_ra_med AND impacted_asset_id = v_leaf;
    IF v_rec.impact_type IS DISTINCT FROM 'DIRECT'
       OR v_rec.hop_distance IS DISTINCT FROM 1
       OR v_rec.dependency_path IS DISTINCT FROM '["bridge","leaf"]'::jsonb
       OR v_rec.impact_reason IS DISTINCT FROM 'Direct FK'
       OR v_rec.criticality_snapshot IS DISTINCT FROM 'LOW'
       OR v_rec.impacted_asset_live_status IS DISTINCT FROM 'ACTIVE' THEN
        RAISE EXCEPTION '[FAIL] v_impact_details ACTIVE row mismatch';
    END IF;

    SELECT * INTO STRICT v_rec
    FROM public.v_impact_details
    WHERE assessment_id = v_ra_med AND impacted_asset_id = v_inact_asset;
    IF v_rec.impact_type IS DISTINCT FROM 'INDIRECT'
       OR v_rec.hop_distance IS DISTINCT FROM 2
       OR v_rec.impacted_asset_live_status IS DISTINCT FROM 'INACTIVE' THEN
        RAISE EXCEPTION '[FAIL] v_impact_details INACTIVE row mismatch';
    END IF;

    SELECT * INTO STRICT v_rec
    FROM public.v_impact_details
    WHERE assessment_id = v_ra_high AND impacted_asset_name = (v_tag || 'purged_tbl');
    IF v_rec.impacted_asset_id IS NOT NULL
       OR v_rec.impacted_asset_live_status IS DISTINCT FROM 'MISSING'
       OR v_rec.criticality_snapshot IS DISTINCT FROM 'LOW' THEN
        RAISE EXCEPTION '[FAIL] v_impact_details MISSING purged-asset row mismatch';
    END IF;

    SELECT * INTO STRICT v_rec
    FROM public.v_impact_details
    WHERE assessment_id = v_ra_del_src;
    IF v_rec.source_exists IS DISTINCT FROM FALSE
       OR v_rec.source_name_snapshot IS DISTINCT FROM (v_tag || 'deleted_src')
       OR v_rec.impacted_asset_live_status IS DISTINCT FROM 'MISSING'
       OR v_rec.criticality_snapshot IS DISTINCT FROM 'HIGH' THEN
        RAISE EXCEPTION '[FAIL] v_impact_details deleted-source row mismatch';
    END IF;
    RAISE NOTICE '[PASS] v_impact_details verified (direct/indirect, hops, paths, snapshots, ACTIVE/INACTIVE/MISSING)';

    -- 4.6 v_risk_dashboard (un-inflated stats, empty source = 0, deleted source preserved)
    SELECT * INTO STRICT v_rec FROM public.v_risk_dashboard WHERE source_id = v_src_main;
    IF v_rec.total_assessments IS DISTINCT FROM 3
       OR v_rec.low_risk_count IS DISTINCT FROM 1
       OR v_rec.medium_risk_count IS DISTINCT FROM 1
       OR v_rec.high_risk_count IS DISTINCT FROM 1
       OR v_rec.avg_risk_score IS DISTINCT FROM 65.00
       OR v_rec.max_risk_score IS DISTINCT FROM 95
       OR v_rec.stored_direct_impact_total IS DISTINCT FROM 3
       OR v_rec.stored_indirect_impact_total IS DISTINCT FROM 3
       OR v_rec.stored_total_impact_total IS DISTINCT FROM 6
       OR v_rec.max_traversal_depth_observed IS DISTINCT FROM 2 THEN
        RAISE EXCEPTION '[FAIL] v_risk_dashboard(main) mismatch: total=%, avg=%, stored=%',
            v_rec.total_assessments, v_rec.avg_risk_score, v_rec.stored_total_impact_total;
    END IF;

    SELECT * INTO STRICT v_rec FROM public.v_risk_dashboard WHERE source_id = v_src_empty;
    IF v_rec.total_assessments IS DISTINCT FROM 0
       OR v_rec.avg_risk_score IS DISTINCT FROM 0.00
       OR v_rec.stored_total_impact_total IS DISTINCT FROM 0
       OR v_rec.latest_assessed_at IS NOT NULL THEN
        RAISE EXCEPTION '[FAIL] v_risk_dashboard(empty) expected zero counts';
    END IF;

    SELECT * INTO STRICT v_rec
    FROM public.v_risk_dashboard
    WHERE source_id IS NULL AND source_name = (v_tag || 'deleted_src');
    IF v_rec.source_exists IS DISTINCT FROM FALSE
       OR v_rec.total_assessments IS DISTINCT FROM 1
       OR v_rec.high_risk_count IS DISTINCT FROM 1
       OR v_rec.avg_risk_score IS DISTINCT FROM 70.00 THEN
        RAISE EXCEPTION '[FAIL] v_risk_dashboard(deleted_src) mismatch';
    END IF;
    RAISE NOTICE '[PASS] v_risk_dashboard verified (avg=65.00 un-inflated across 0/2/4 impacts, empty=0, deleted source visible)';

    -- 4.7 v_audit_history (live + deleted source preserved)
    SELECT * INTO STRICT v_rec FROM public.v_audit_history WHERE log_id = v_log_main;
    IF v_rec.source_id IS DISTINCT FROM v_src_main
       OR v_rec.current_source_name IS DISTINCT FROM (v_tag || 'main_src')
       OR v_rec.source_exists IS DISTINCT FROM TRUE
       OR v_rec.event_type IS DISTINCT FROM 'DISCOVERY_COMPLETED' THEN
        RAISE EXCEPTION '[FAIL] v_audit_history(main) mismatch';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.v_audit_history WHERE log_id = v_log_del_src;
    IF v_rec.source_id IS NOT NULL
       OR v_rec.current_source_name IS NOT NULL
       OR v_rec.source_exists IS DISTINCT FROM FALSE
       OR v_rec.action_summary IS DISTINCT FROM 'Deleted source audit log' THEN
        RAISE EXCEPTION '[FAIL] v_audit_history(deleted_src) preservation failed';
    END IF;
    RAISE NOTICE '[PASS] v_audit_history verified (live source details and post-deletion audit preservation)';

    RESET ROLE;
    RAISE NOTICE '[PASS] All automated view tests passed; rolling back temporary test data.';
END $$;

ROLLBACK;
