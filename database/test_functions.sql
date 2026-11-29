-- ============================================================================
-- DataTrace AI - Runtime Function Test Suite (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool (Execute Script / F5) or psql
--
-- Purpose:
--   Performs self-contained runtime tests of all four SQL functions defined in
--   database/functions.sql:
--     1. public.get_source_summary(INTEGER)
--     2. public.get_asset_dependencies(INTEGER, INTEGER)
--     3. public.get_downstream_assets(INTEGER, INTEGER)
--     4. public.get_risk_summary(INTEGER)
--
-- Safety Guarantees:
--   - Wrapped in BEGIN ... ROLLBACK so NO test records are ever persisted.
--   - Uses INSERT ... RETURNING for dynamic IDs (never hardcodes IDs).
--   - Uses temporary unique names scoped with pg_backend_pid() so existing
--     rows in datatrace_db are never modified or collided with.
--   - Does NOT reset or alter identity sequences.
--   - Switches to SET LOCAL ROLE datatrace_app before calling functions to
--     verify least-privilege SECURITY INVOKER execution permissions.
--
-- How to read results in pgAdmin 4:
--   Execute the entire script (F5) and open the "Messages" tab to view all
--   [PASS] notices. If any assertion fails, PostgreSQL raises an exception.
-- ============================================================================

BEGIN;

DO $$
DECLARE
    -- Unique suffix for temporary test data to prevent collisions
    v_tag                     TEXT := '__test_' || pg_backend_pid()::TEXT || '_';

    -- Temporary data sources
    v_src_main                INTEGER;
    v_src_empty               INTEGER;
    v_src_other               INTEGER;
    v_invalid_src_id          INTEGER;

    -- Temporary assets in v_src_main
    v_root                    INTEGER;
    v_child_a                 INTEGER;
    v_child_b                 INTEGER;
    v_diamond                 INTEGER;
    v_view_rep                INTEGER;
    v_cycle_x                 INTEGER;
    v_cycle_y                 INTEGER;
    v_inactive_asset          INTEGER;
    v_leaf_inactive_edge      INTEGER;

    -- Temporary assets in v_src_other (for cross-source isolation tests)
    v_other_a                 INTEGER;
    v_other_b                 INTEGER;
    v_invalid_asset_id        INTEGER;

    -- Temporary columns and changes for risk summary tests
    v_root_col_1              INTEGER;
    v_root_col_2              INTEGER;
    v_chg_low                 INTEGER;
    v_chg_med                 INTEGER;
    v_chg_high                INTEGER;

    -- Variables used to verify function outputs
    v_rec                     RECORD;
    v_row_count               INTEGER;
    v_upstream_count          INTEGER;
    v_downstream_count        INTEGER;
    v_self_count              INTEGER;
    v_hop_dist                INTEGER;
    v_impact_type             TEXT;
    v_distinct_count          INTEGER;
BEGIN
    -- ========================================================================
    -- STEP 1: Create Temporary Test Fixtures (Dynamic IDs via RETURNING)
    -- ========================================================================

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status
    )
    VALUES (
        v_tag || 'main_source', 'POSTGRESQL', 'localhost', 5432, 'test_target_main',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'CONNECTED'
    )
    RETURNING source_id INTO v_src_main;

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status
    )
    VALUES (
        v_tag || 'empty_source', 'POSTGRESQL', 'localhost', 5432, 'test_target_empty',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'PENDING'
    )
    RETURNING source_id INTO v_src_empty;

    INSERT INTO public.data_sources (
        source_name, db_engine, host, port, database_name, default_schema,
        db_username, credential_env_key, status
    )
    VALUES (
        v_tag || 'other_source', 'POSTGRESQL', 'localhost', 5432, 'test_target_other',
        'public', 'datatrace_reader', 'TARGET_DB_PASSWORD', 'CONNECTED'
    )
    RETURNING source_id INTO v_src_other;

    -- Pick guaranteed nonexistent IDs without hardcoding
    SELECT COALESCE(MAX(source_id), 0) + 99999 INTO v_invalid_src_id FROM public.data_sources;

    -- Insert assets in v_src_main (7 active TABLEs, 1 active VIEW, 1 inactive TABLE)
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'root_tbl', 'TABLE', 'HIGH', TRUE)
    RETURNING asset_id INTO v_root;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'child_a_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_child_a;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'child_b_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_child_b;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'diamond_tbl', 'TABLE', 'HIGH', TRUE)
    RETURNING asset_id INTO v_diamond;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'summary_view', 'VIEW', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_view_rep;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'cycle_x_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_cycle_x;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'cycle_y_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_cycle_y;

    INSERT INTO public.data_assets (
        source_id, schema_name, asset_name, asset_type, criticality, is_active, deactivated_at
    )
    VALUES (v_src_main, 'public', v_tag || 'inactive_tbl', 'TABLE', 'LOW', FALSE, NOW())
    RETURNING asset_id INTO v_inactive_asset;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'leaf_inactive_edge_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_leaf_inactive_edge;

    -- Insert assets in v_src_other for cross-source isolation tests
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_other, 'public', v_tag || 'other_a_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_other_a;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_other, 'public', v_tag || 'other_b_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_other_b;

    SELECT COALESCE(MAX(asset_id), 0) + 99999 INTO v_invalid_asset_id FROM public.data_assets;

    -- Insert columns in v_src_main:
    --   14 active columns across active assets + 1 inactive column on v_root
    --   + 1 active column on v_inactive_asset (must be ignored by source summary)
    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES (v_root, 'id', 1, 'integer', FALSE, TRUE, TRUE)
    RETURNING column_id INTO v_root_col_1;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES (v_root, 'code', 2, 'character varying', FALSE, TRUE)
    RETURNING column_id INTO v_root_col_2;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES (v_root, 'status', 3, 'character varying', TRUE, TRUE);

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active, deactivated_at)
    VALUES (v_root, 'deprecated_col', 4, 'text', TRUE, FALSE, NOW());

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active)
    VALUES
        (v_child_a, 'id', 1, 'integer', FALSE, TRUE, TRUE),
        (v_child_a, 'root_id', 2, 'integer', FALSE, FALSE, TRUE),
        (v_child_b, 'id', 1, 'integer', FALSE, TRUE, TRUE),
        (v_child_b, 'root_id', 2, 'integer', FALSE, FALSE, TRUE),
        (v_diamond, 'id', 1, 'integer', FALSE, TRUE, TRUE),
        (v_diamond, 'ref_id', 2, 'integer', FALSE, FALSE, TRUE),
        (v_view_rep, 'root_id', 1, 'integer', TRUE, FALSE, TRUE),
        (v_view_rep, 'summary_val', 2, 'integer', TRUE, FALSE, TRUE),
        (v_cycle_x, 'id', 1, 'integer', FALSE, TRUE, TRUE),
        (v_cycle_y, 'id', 1, 'integer', FALSE, TRUE, TRUE),
        (v_leaf_inactive_edge, 'id', 1, 'integer', FALSE, TRUE, TRUE),
        (v_inactive_asset, 'id', 1, 'integer', FALSE, TRUE, TRUE);

    -- Insert dependency graph in v_src_main (11 active edges with active endpoints):
    --   * Self-reference: v_root -> v_root
    --   * Direct edges: v_root -> v_child_a, v_root -> v_child_b, v_root -> v_view_rep
    --   * Diamond (hop 2 via two paths): v_child_a -> v_diamond, v_child_b -> v_diamond
    --   * Shortcut / multi-path (hop 3 to v_view_rep, which is already hop 1): v_diamond -> v_view_rep
    --   * Cycle: v_child_a -> v_cycle_x -> v_cycle_y -> v_cycle_x and v_cycle_y -> v_root
    INSERT INTO public.asset_dependencies (
        source_id, upstream_asset_id, downstream_asset_id, dependency_type, constraint_name, is_active
    )
    VALUES
        (v_src_main, v_root,    v_root,    'FOREIGN_KEY',    'fk_test_root_self', TRUE),
        (v_src_main, v_root,    v_child_a, 'FOREIGN_KEY',    'fk_test_root_a',    TRUE),
        (v_src_main, v_root,    v_child_b, 'FOREIGN_KEY',    'fk_test_root_b',    TRUE),
        (v_src_main, v_child_a, v_diamond, 'FOREIGN_KEY',    'fk_test_a_diamond', TRUE),
        (v_src_main, v_child_b, v_diamond, 'FOREIGN_KEY',    'fk_test_b_diamond', TRUE),
        (v_src_main, v_root,    v_view_rep,'VIEW_REFERENCE', NULL,                TRUE),
        (v_src_main, v_diamond, v_view_rep,'VIEW_REFERENCE', NULL,                TRUE),
        (v_src_main, v_child_a, v_cycle_x, 'FOREIGN_KEY',    'fk_test_a_cx',      TRUE),
        (v_src_main, v_cycle_x, v_cycle_y, 'FOREIGN_KEY',    'fk_test_cx_cy',     TRUE),
        (v_src_main, v_cycle_y, v_cycle_x, 'FOREIGN_KEY',    'fk_test_cy_cx',     TRUE),
        (v_src_main, v_cycle_y, v_root,    'MANUAL',         NULL,                TRUE),
        -- Inactive dependency (must be ignored by all functions)
        (v_src_main, v_root,    v_leaf_inactive_edge, 'FOREIGN_KEY', 'fk_test_inactive_edge', FALSE),
        -- Active dependency pointing to inactive asset (must be ignored by all functions)
        (v_src_main, v_root,    v_inactive_asset,     'FOREIGN_KEY', 'fk_test_to_inactive',   TRUE);

    -- Dependency in v_src_other (cross-source isolation check)
    INSERT INTO public.asset_dependencies (
        source_id, upstream_asset_id, downstream_asset_id, dependency_type, constraint_name, is_active
    )
    VALUES (v_src_other, v_other_a, v_other_b, 'FOREIGN_KEY', 'fk_test_other_ab', TRUE);

    -- Insert 3 temporary proposed_changes + risk_assessments (LOW, MEDIUM, HIGH)
    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_source', v_child_b, 'public',
        v_tag || 'child_b_tbl', NULL, 'notes', 'ADD_COLUMN',
        '{"data_type": "text", "is_nullable": true}'::jsonb
    )
    RETURNING change_id INTO v_chg_low;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_source', v_root, 'public',
        v_tag || 'root_tbl', v_root_col_2, 'code', 'RENAME_COLUMN',
        '{"new_column_name": "root_code"}'::jsonb
    )
    RETURNING change_id INTO v_chg_med;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_source', v_root, 'public',
        v_tag || 'root_tbl', v_root_col_1, 'id', 'DELETE_COLUMN',
        '{"previous_data_type": "integer", "is_nullable": false}'::jsonb
    )
    RETURNING change_id INTO v_chg_high;

    INSERT INTO public.risk_assessments (
        change_id, risk_score, risk_level, direct_impact_count,
        indirect_impact_count, total_impact_count, max_traversal_depth, summary
    )
    VALUES
        (v_chg_low,  25, 'LOW',    0, 0, 0, 0, 'Temporary LOW test assessment'),
        (v_chg_med,  55, 'MEDIUM', 3, 3, 6, 3, 'Temporary MEDIUM test assessment'),
        (v_chg_high, 90, 'HIGH',   3, 3, 6, 3, 'Temporary HIGH test assessment');

    -- ========================================================================
    -- STEP 2: Switch to datatrace_app Role (Verify SECURITY INVOKER Execution)
    -- ========================================================================
    SET LOCAL ROLE datatrace_app;

    IF current_user <> 'datatrace_app' THEN
        RAISE EXCEPTION '[FAIL] Expected current_user = datatrace_app, got %', current_user;
    END IF;
    RAISE NOTICE '[PASS] Role switched cleanly to datatrace_app via SET LOCAL ROLE';

    -- ========================================================================
    -- STEP 3: Test public.get_source_summary(p_source_id)
    -- ========================================================================

    -- 3A. Main source: active tables = 7, views = 1, columns = 14, deps = 11
    SELECT * INTO v_rec FROM public.get_source_summary(v_src_main);
    IF NOT FOUND THEN
        RAISE EXCEPTION '[FAIL] get_source_summary(v_src_main) returned no rows';
    END IF;
    IF v_rec.active_table_count <> 7
       OR v_rec.active_view_count <> 1
       OR v_rec.active_column_count <> 14
       OR v_rec.active_dependency_count <> 11 THEN
        RAISE EXCEPTION '[FAIL] get_source_summary(v_src_main) counts mismatch: tables=%, views=%, cols=%, deps=%',
            v_rec.active_table_count, v_rec.active_view_count,
            v_rec.active_column_count, v_rec.active_dependency_count;
    END IF;
    RAISE NOTICE '[PASS] get_source_summary(main): tables=7, views=1, columns=14, deps=11 (no join inflation; inactive excluded)';

    -- 3B. Empty source: returns 1 row with all counts = 0
    SELECT * INTO v_rec FROM public.get_source_summary(v_src_empty);
    IF NOT FOUND THEN
        RAISE EXCEPTION '[FAIL] get_source_summary(v_src_empty) returned no rows';
    END IF;
    IF v_rec.active_table_count <> 0
       OR v_rec.active_view_count <> 0
       OR v_rec.active_column_count <> 0
       OR v_rec.active_dependency_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] get_source_summary(v_src_empty) expected all zeros';
    END IF;
    RAISE NOTICE '[PASS] get_source_summary(empty): returned 1 row with 0 counts';

    -- 3C. Invalid source ID: returns 0 rows
    SELECT COUNT(*) INTO v_row_count FROM public.get_source_summary(v_invalid_src_id);
    IF v_row_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] get_source_summary(invalid) expected 0 rows, got %', v_row_count;
    END IF;
    RAISE NOTICE '[PASS] get_source_summary(invalid): returned 0 rows';

    -- ========================================================================
    -- STEP 4: Test public.get_asset_dependencies(p_source_id, p_asset_id)
    -- ========================================================================

    -- 4A. Direct upstream & downstream counts for v_root (2 upstream, 4 downstream)
    SELECT
        COUNT(*) FILTER (WHERE direction = 'UPSTREAM'),
        COUNT(*) FILTER (WHERE direction = 'DOWNSTREAM'),
        COUNT(*)
    INTO v_upstream_count, v_downstream_count, v_row_count
    FROM public.get_asset_dependencies(v_src_main, v_root);

    IF v_upstream_count <> 2 OR v_downstream_count <> 4 OR v_row_count <> 6 THEN
        RAISE EXCEPTION '[FAIL] get_asset_dependencies(main, root) expected UP=2, DOWN=4, total=6; got UP=%, DOWN=%, total=%',
            v_upstream_count, v_downstream_count, v_row_count;
    END IF;
    RAISE NOTICE '[PASS] get_asset_dependencies(main, root): UP=2, DOWN=4 (self-ref handled, inactive edge/asset excluded)';

    -- 4B. Inactive asset returns 0 rows
    SELECT COUNT(*) INTO v_row_count FROM public.get_asset_dependencies(v_src_main, v_inactive_asset);
    IF v_row_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] get_asset_dependencies(main, inactive_asset) expected 0 rows, got %', v_row_count;
    END IF;
    RAISE NOTICE '[PASS] get_asset_dependencies(inactive asset): returned 0 rows';

    -- 4C. Cross-source isolation (v_src_main cannot query v_other_a, and vice versa)
    SELECT COUNT(*) INTO v_row_count FROM public.get_asset_dependencies(v_src_main, v_other_a);
    IF v_row_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] Cross-source leak in get_asset_dependencies(main, other_a): % rows', v_row_count;
    END IF;

    SELECT COUNT(*) INTO v_row_count FROM public.get_asset_dependencies(v_src_other, v_root);
    IF v_row_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] Cross-source leak in get_asset_dependencies(other, root): % rows', v_row_count;
    END IF;
    RAISE NOTICE '[PASS] get_asset_dependencies cross-source isolation enforced';

    -- 4D. Invalid IDs return 0 rows
    SELECT COUNT(*) INTO v_row_count FROM public.get_asset_dependencies(v_invalid_src_id, v_invalid_asset_id);
    IF v_row_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] get_asset_dependencies(invalid) expected 0 rows, got %', v_row_count;
    END IF;
    RAISE NOTICE '[PASS] get_asset_dependencies(invalid IDs): returned 0 rows';

    -- ========================================================================
    -- STEP 5: Test public.get_downstream_assets(p_source_id, p_asset_id)
    -- ========================================================================

    -- 5A. Full downstream traversal from v_root:
    --   Expected unique assets = 6 (child_a, child_b, view_rep, diamond, cycle_x, cycle_y)
    --   v_root must be excluded; inactive asset and inactive edge must be excluded.
    SELECT COUNT(*), COUNT(DISTINCT asset_id)
    INTO v_row_count, v_distinct_count
    FROM public.get_downstream_assets(v_src_main, v_root);

    IF v_row_count <> 6 OR v_distinct_count <> 6 THEN
        RAISE EXCEPTION '[FAIL] get_downstream_assets(main, root) expected 6 unique rows, got rows=%, distinct=%',
            v_row_count, v_distinct_count;
    END IF;

    SELECT COUNT(*) INTO v_self_count
    FROM public.get_downstream_assets(v_src_main, v_root)
    WHERE asset_id IN (v_root, v_inactive_asset, v_leaf_inactive_edge);

    IF v_self_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] get_downstream_assets(main, root) leaked start, inactive, or inactive-edge asset';
    END IF;
    RAISE NOTICE '[PASS] get_downstream_assets(main, root): 6 unique downstream assets; start/inactive excluded';

    -- 5B. Diamond convergence check: v_diamond must appear once at hop_distance = 2 (INDIRECT)
    SELECT hop_distance, impact_type
    INTO v_hop_dist, v_impact_type
    FROM public.get_downstream_assets(v_src_main, v_root)
    WHERE asset_id = v_diamond;

    IF NOT FOUND OR v_hop_dist <> 2 OR v_impact_type <> 'INDIRECT' THEN
        RAISE EXCEPTION '[FAIL] Diamond shortest hop mismatch: hop=%, type=%', v_hop_dist, v_impact_type;
    END IF;
    RAISE NOTICE '[PASS] get_downstream_assets diamond path deduplicated at minimum hop_distance = 2 (INDIRECT)';

    -- 5C. Multiple-path shortest-hop check: v_view_rep (hop 1 direct AND hop 3 via diamond)
    SELECT hop_distance, impact_type
    INTO v_hop_dist, v_impact_type
    FROM public.get_downstream_assets(v_src_main, v_root)
    WHERE asset_id = v_view_rep;

    IF NOT FOUND OR v_hop_dist <> 1 OR v_impact_type <> 'DIRECT' THEN
        RAISE EXCEPTION '[FAIL] Shortcut shortest hop mismatch for view_rep: hop=%, type=%', v_hop_dist, v_impact_type;
    END IF;
    RAISE NOTICE '[PASS] get_downstream_assets multiple paths resolved to shortest hop_distance = 1 (DIRECT)';

    -- 5D. Cycle entry check: starting from v_cycle_x excludes v_cycle_x and reaches 6 assets
    SELECT COUNT(*), COUNT(*) FILTER (WHERE asset_id = v_cycle_x)
    INTO v_row_count, v_self_count
    FROM public.get_downstream_assets(v_src_main, v_cycle_x);

    IF v_row_count <> 6 OR v_self_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] Cycle traversal from cycle_x failed: rows=%, self_count=%', v_row_count, v_self_count;
    END IF;
    RAISE NOTICE '[PASS] get_downstream_assets(cycle_x): cycle terminated cleanly with start asset excluded';

    -- 5E. Cross-source isolation, inactive start asset, and invalid IDs
    SELECT COUNT(*) INTO v_row_count FROM public.get_downstream_assets(v_src_main, v_other_a);
    IF v_row_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] Cross-source leak in get_downstream_assets(main, other_a): % rows', v_row_count;
    END IF;

    SELECT COUNT(*) INTO v_row_count FROM public.get_downstream_assets(v_src_main, v_inactive_asset);
    IF v_row_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] Inactive start asset returned % rows in get_downstream_assets', v_row_count;
    END IF;

    SELECT COUNT(*) INTO v_row_count FROM public.get_downstream_assets(v_invalid_src_id, v_invalid_asset_id);
    IF v_row_count <> 0 THEN
        RAISE EXCEPTION '[FAIL] Invalid IDs returned % rows in get_downstream_assets', v_row_count;
    END IF;
    RAISE NOTICE '[PASS] get_downstream_assets cross-source, inactive, and invalid ID checks passed';

    -- ========================================================================
    -- STEP 6: Test public.get_risk_summary(p_source_id)
    -- ========================================================================

    -- 6A. Main source with LOW(25), MEDIUM(55), HIGH(90) => total=3, avg=56.67
    SELECT * INTO v_rec FROM public.get_risk_summary(v_src_main);
    IF NOT FOUND THEN
        RAISE EXCEPTION '[FAIL] get_risk_summary(v_src_main) returned no rows';
    END IF;
    IF v_rec.total_assessments <> 3
       OR v_rec.low_count <> 1
       OR v_rec.medium_count <> 1
       OR v_rec.high_count <> 1
       OR v_rec.average_risk_score <> 56.67 THEN
        RAISE EXCEPTION '[FAIL] get_risk_summary(v_src_main) mismatch: total=%, low=%, med=%, high=%, avg=%',
            v_rec.total_assessments, v_rec.low_count, v_rec.medium_count,
            v_rec.high_count, v_rec.average_risk_score;
    END IF;
    RAISE NOTICE '[PASS] get_risk_summary(main): total=3, LOW=1, MEDIUM=1, HIGH=1, avg=56.67';

    -- 6B. Empty source: 1 row with zero counts and average = 0.00
    SELECT * INTO v_rec FROM public.get_risk_summary(v_src_empty);
    IF NOT FOUND THEN
        RAISE EXCEPTION '[FAIL] get_risk_summary(v_src_empty) returned no rows';
    END IF;
    IF v_rec.total_assessments <> 0
       OR v_rec.low_count <> 0
       OR v_rec.medium_count <> 0
       OR v_rec.high_count <> 0
       OR v_rec.average_risk_score <> 0.00
       OR v_rec.latest_assessed_at IS NOT NULL THEN
        RAISE EXCEPTION '[FAIL] get_risk_summary(v_src_empty) expected zero summary';
    END IF;
    RAISE NOTICE '[PASS] get_risk_summary(empty): returned 1 zeroed summary row';

    -- 6C. Invalid source ID: 1 row with source_name IS NULL, zero counts, average = 0.00
    SELECT * INTO v_rec FROM public.get_risk_summary(v_invalid_src_id);
    IF NOT FOUND THEN
        RAISE EXCEPTION '[FAIL] get_risk_summary(invalid) returned no rows';
    END IF;
    IF v_rec.source_name IS NOT NULL
       OR v_rec.total_assessments <> 0
       OR v_rec.average_risk_score <> 0.00 THEN
        RAISE EXCEPTION '[FAIL] get_risk_summary(invalid) expected NULL source_name and 0 counts';
    END IF;
    RAISE NOTICE '[PASS] get_risk_summary(invalid): handled gracefully with 0 counts and NULL source_name';

    -- Restore session role before ending block
    RESET ROLE;
    RAISE NOTICE '[PASS] All runtime assertions for all 4 functions passed; rolling back temporary test data.';
END $$;

ROLLBACK;
