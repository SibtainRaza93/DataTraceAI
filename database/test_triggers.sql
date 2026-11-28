-- ============================================================================
-- DataTrace AI - Automated Runtime Test Suite for triggers.sql (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool (Execute Script / F5) or psql
--
-- Purpose:
--   Comprehensively verifies all 5 trigger functions and 11 triggers installed
--   by database/triggers.sql:
--     1. Installation verification (names, counts, enabled status,
--        SECURITY INVOKER, and revoked PUBLIC execute privileges)
--     2. Automatic updated_at maintenance on all 4 metadata tables
--     3. Append-only audit_logs protection (both datatrace_app 42501 privileges
--        and admin-level trigger enforcement, plus ON DELETE SET NULL)
--     4. Strict proposed_changes integrity (all 4 change types + negative cases)
--     5. Strict impacted_assets integrity (positive + negative cases)
--     6. Parent ownership protection (data_assets, asset_columns, risk_assessments)
--     7. Historical preservation (status updates after deactivation + separate
--        column, asset, and source deletion cleanup)
--
-- Safety & Rollback Behavior:
--   - Wrapped in BEGIN ... ROLLBACK so zero test records remain.
--   - Uses SET LOCAL ROLE datatrace_app for application-level tests and
--     RESET ROLE for administrator-level trigger tests.
--   - Note: PostgreSQL GENERATED ALWAYS AS IDENTITY sequences may still
--     advance even though the transaction is rolled back (standard PG behavior).
-- ============================================================================

BEGIN;

DO $$
DECLARE
    v_tag                     TEXT := '__test_trg_' || pg_backend_pid()::TEXT || '_';

    -- Verification counters
    v_trg_count               INTEGER;
    v_fn_count                INTEGER;
    v_distinct_fn_used        INTEGER;
    v_sqlstate                TEXT;
    v_err_msg                 TEXT;

    -- Sources
    v_src_main                INTEGER;
    v_src_other               INTEGER;
    v_src_audit_del           INTEGER;
    v_src_hist_del            INTEGER;

    -- Assets
    v_root                    INTEGER;
    v_child                   INTEGER;
    v_inactive_asset          INTEGER;
    v_other_asset             INTEGER;
    v_asset_hist_col_del      INTEGER;
    v_asset_hist_ast_del      INTEGER;
    v_asset_hist_src_del      INTEGER;
    v_asset_hist_deact        INTEGER;

    -- Columns
    v_root_col                INTEGER;
    v_root_inactive_col       INTEGER;
    v_child_col               INTEGER;
    v_col_hist_col_del        INTEGER;
    v_col_hist_ast_del        INTEGER;
    v_col_hist_src_del        INTEGER;
    v_col_hist_deact          INTEGER;

    -- Dependencies
    v_dep_main                INTEGER;

    -- Backdated timestamps for updated_at tests
    v_backdated_ts            TIMESTAMPTZ := NOW() - INTERVAL '5 minutes';
    v_ts_after                TIMESTAMPTZ;

    -- Audit logs
    v_log_app                 INTEGER;
    v_log_del_src             INTEGER;
    v_log_hist_src            INTEGER;
    v_log_snapshot            RECORD;

    -- Proposed changes & Risk assessments & Impacted assets
    v_chg_add                 INTEGER;
    v_chg_del                 INTEGER;
    v_chg_ren                 INTEGER;
    v_chg_mod                 INTEGER;
    v_chg_hist_deact          INTEGER;
    v_chg_col_del             INTEGER;
    v_chg_ast_del             INTEGER;
    v_chg_src_del             INTEGER;

    v_ra_del                  INTEGER;
    v_ra_col_del              INTEGER;
    v_ra_ast_del              INTEGER;
    v_ra_src_del              INTEGER;

    v_imp_del                 INTEGER;
    v_imp_ast_del             INTEGER;
    v_imp_src_del             INTEGER;
    v_rec                     RECORD;
BEGIN
    -- ========================================================================
    -- STEP 0: Guard Execution Database
    -- ========================================================================
    IF current_database() IS DISTINCT FROM 'datatrace_db' THEN
        RAISE EXCEPTION '[FAIL] database/test_triggers.sql must execute in datatrace_db, current database is %',
            current_database();
    END IF;
    RAISE NOTICE '[PASS] Confirmed execution database is datatrace_db';

    -- ========================================================================
    -- STEP 1: Verify Trigger & Function Installation (11 Triggers, 5 Functions)
    -- ========================================================================
    SELECT
        COUNT(*),
        COUNT(DISTINCT t.tgfoid)
    INTO v_trg_count, v_distinct_fn_used
    FROM pg_catalog.pg_trigger t
    JOIN pg_catalog.pg_class c     ON c.oid = t.tgrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND NOT t.tgisinternal
      AND t.tgname IN (
          'trg_data_sources_set_updated_at',
          'trg_data_assets_set_updated_at',
          'trg_asset_columns_set_updated_at',
          'trg_asset_dependencies_set_updated_at',
          'trg_audit_logs_prevent_update_delete',
          'trg_audit_logs_prevent_truncate',
          'trg_proposed_changes_validate_integrity',
          'trg_impacted_assets_validate_integrity',
          'trg_data_assets_prevent_source_reassignment',
          'trg_asset_columns_prevent_asset_reassignment',
          'trg_risk_assessments_prevent_change_reassignment'
      )
      AND t.tgenabled IN ('O', 'A');

    IF v_trg_count IS DISTINCT FROM 11 OR v_distinct_fn_used IS DISTINCT FROM 5 THEN
        RAISE EXCEPTION '[FAIL] Expected 11 enabled triggers using 5 distinct functions, got triggers=%, functions=%',
            v_trg_count, v_distinct_fn_used;
    END IF;

    SELECT COUNT(*)
    INTO v_fn_count
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
          'trg_set_updated_at',
          'trg_protect_audit_logs',
          'trg_validate_proposed_change_integrity',
          'trg_validate_impacted_asset_integrity',
          'trg_prevent_ownership_reassignment'
      )
      AND p.prosecdef = FALSE
      AND NOT EXISTS (
          SELECT 1
          FROM pg_catalog.aclexplode(
              COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))
          ) AS acl
          WHERE acl.grantee = 0
            AND acl.privilege_type = 'EXECUTE'
      );

    IF v_fn_count IS DISTINCT FROM 5 THEN
        RAISE EXCEPTION '[FAIL] Expected 5 SECURITY INVOKER trigger functions with PUBLIC EXECUTE revoked, got %',
            v_fn_count;
    END IF;
    RAISE NOTICE '[PASS] Installation verified: 11 enabled triggers and 5 SECURITY INVOKER functions (PUBLIC EXECUTE revoked)';

    -- ========================================================================
    -- STEP 2: Timestamp Maintenance Tests (Backdated updated_at -> NOW())
    -- ========================================================================
    SET LOCAL ROLE datatrace_app;

    INSERT INTO public.data_sources (
        source_name, host, port, database_name, db_username, credential_env_key,
        created_at, updated_at
    )
    VALUES (
        v_tag || 'main_src', 'localhost', 5432, 'trg_test_main', 'datatrace_reader',
        'TARGET_DB_PASSWORD', v_backdated_ts, v_backdated_ts
    )
    RETURNING source_id INTO v_src_main;

    INSERT INTO public.data_sources (
        source_name, host, port, database_name, db_username, credential_env_key
    )
    VALUES (
        v_tag || 'other_src', 'localhost', 5432, 'trg_test_other', 'datatrace_reader',
        'TARGET_DB_PASSWORD'
    )
    RETURNING source_id INTO v_src_other;

    INSERT INTO public.data_assets (
        source_id, schema_name, asset_name, asset_type, criticality, is_active,
        created_at, updated_at
    )
    VALUES (
        v_src_main, 'public', v_tag || 'root_tbl', 'TABLE', 'HIGH', TRUE,
        v_backdated_ts, v_backdated_ts
    )
    RETURNING asset_id INTO v_root;

    INSERT INTO public.data_assets (
        source_id, schema_name, asset_name, asset_type, criticality, is_active
    )
    VALUES
        (v_src_main,  'public', v_tag || 'child_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_child;

    INSERT INTO public.data_assets (
        source_id, schema_name, asset_name, asset_type, criticality, is_active, deactivated_at
    )
    VALUES
        (v_src_main, 'public', v_tag || 'inactive_tbl', 'TABLE', 'LOW', FALSE, NOW())
    RETURNING asset_id INTO v_inactive_asset;

    INSERT INTO public.data_assets (
        source_id, schema_name, asset_name, asset_type, criticality, is_active
    )
    VALUES
        (v_src_other, 'public', v_tag || 'other_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_other_asset;

    INSERT INTO public.asset_columns (
        asset_id, column_name, ordinal_position, data_type, is_nullable, is_primary_key, is_active,
        created_at, updated_at
    )
    VALUES (
        v_root, 'id', 1, 'integer', FALSE, TRUE, TRUE,
        v_backdated_ts, v_backdated_ts
    )
    RETURNING column_id INTO v_root_col;

    INSERT INTO public.asset_columns (
        asset_id, column_name, ordinal_position, data_type, is_nullable, is_active, deactivated_at
    )
    VALUES (
        v_root, 'inactive_col', 2, 'text', TRUE, FALSE, NOW()
    )
    RETURNING column_id INTO v_root_inactive_col;

    INSERT INTO public.asset_columns (
        asset_id, column_name, ordinal_position, data_type, is_nullable, is_active
    )
    VALUES (
        v_child, 'root_id', 1, 'integer', FALSE, TRUE
    )
    RETURNING column_id INTO v_child_col;

    INSERT INTO public.asset_dependencies (
        source_id, upstream_asset_id, downstream_asset_id, dependency_type,
        constraint_name, is_active, created_at, updated_at
    )
    VALUES (
        v_src_main, v_root, v_child, 'FOREIGN_KEY', 'fk_trg_test_rc',
        TRUE, v_backdated_ts, v_backdated_ts
    )
    RETURNING dependency_id INTO v_dep_main;

    -- Trigger BEFORE UPDATE on all 4 metadata tables and verify updated_at = NOW()
    UPDATE public.data_sources SET description = 'ts check' WHERE source_id = v_src_main RETURNING updated_at INTO v_ts_after;
    IF v_ts_after IS DISTINCT FROM NOW() OR NOT (v_ts_after > v_backdated_ts) THEN
        RAISE EXCEPTION '[FAIL] data_sources.updated_at did not advance to NOW(): got %', v_ts_after;
    END IF;

    UPDATE public.data_assets SET description = 'ts check' WHERE asset_id = v_root RETURNING updated_at INTO v_ts_after;
    IF v_ts_after IS DISTINCT FROM NOW() OR NOT (v_ts_after > v_backdated_ts) THEN
        RAISE EXCEPTION '[FAIL] data_assets.updated_at did not advance to NOW(): got %', v_ts_after;
    END IF;

    UPDATE public.asset_columns SET column_default = '0' WHERE column_id = v_root_col RETURNING updated_at INTO v_ts_after;
    IF v_ts_after IS DISTINCT FROM NOW() OR NOT (v_ts_after > v_backdated_ts) THEN
        RAISE EXCEPTION '[FAIL] asset_columns.updated_at did not advance to NOW(): got %', v_ts_after;
    END IF;

    UPDATE public.asset_dependencies SET description = 'ts check' WHERE dependency_id = v_dep_main RETURNING updated_at INTO v_ts_after;
    IF v_ts_after IS DISTINCT FROM NOW() OR NOT (v_ts_after > v_backdated_ts) THEN
        RAISE EXCEPTION '[FAIL] asset_dependencies.updated_at did not advance to NOW(): got %', v_ts_after;
    END IF;
    RAISE NOTICE '[PASS] Timestamp triggers advanced updated_at to NOW() on all 4 metadata tables';

    -- ========================================================================
    -- STEP 3: Audit Log Protection Tests (datatrace_app 42501 + Admin Trigger)
    -- ========================================================================
    INSERT INTO public.audit_logs (
        source_id, event_type, entity_type, entity_id, actor, action_summary, details
    )
    VALUES (
        v_src_main, 'TEST_EVENT', 'DATA_SOURCE', v_src_main, 'datatrace_app',
        'Valid append-only audit entry', '{"ok": true}'::jsonb
    )
    RETURNING log_id INTO v_log_app;

    -- 3A. Application-layer privilege enforcement (datatrace_app -> SQLSTATE 42501)
    BEGIN
        UPDATE public.audit_logs SET action_summary = 'app tamper' WHERE log_id = v_log_app;
        RAISE EXCEPTION '[FAIL] datatrace_app UPDATE on audit_logs should have failed';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM '42501' THEN
            RAISE EXCEPTION '[FAIL] Expected 42501 on app audit UPDATE, got % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        DELETE FROM public.audit_logs WHERE log_id = v_log_app;
        RAISE EXCEPTION '[FAIL] datatrace_app DELETE on audit_logs should have failed';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM '42501' THEN
            RAISE EXCEPTION '[FAIL] Expected 42501 on app audit DELETE, got % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        TRUNCATE TABLE public.audit_logs;
        RAISE EXCEPTION '[FAIL] datatrace_app TRUNCATE on audit_logs should have failed';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM '42501' THEN
            RAISE EXCEPTION '[FAIL] Expected 42501 on app audit TRUNCATE, got % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;
    RAISE NOTICE '[PASS] audit_logs privilege enforcement passed for datatrace_app (SQLSTATE 42501 on UPDATE/DELETE/TRUNCATE)';

    -- 3B. Admin-level trigger enforcement (RESET ROLE -> SQLSTATE P0001)
    RESET ROLE;

    BEGIN
        UPDATE public.audit_logs SET action_summary = 'admin tamper' WHERE log_id = v_log_app;
        RAISE EXCEPTION '[FAIL] Admin direct UPDATE on audit_logs should be blocked by trigger';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%audit_logs is append-only: direct UPDATE is prohibited%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error on admin audit UPDATE: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        UPDATE public.audit_logs SET source_id = NULL WHERE log_id = v_log_app;
        RAISE EXCEPTION '[FAIL] Direct source_id = NULL while source exists should be blocked by trigger';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%audit_logs is append-only: direct UPDATE is prohibited%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error on direct source_id=NULL audit UPDATE: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        DELETE FROM public.audit_logs WHERE log_id = v_log_app;
        RAISE EXCEPTION '[FAIL] Admin DELETE on audit_logs should be blocked by trigger';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%audit_logs is append-only: DELETE is prohibited%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error on admin audit DELETE: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        TRUNCATE TABLE public.audit_logs;
        RAISE EXCEPTION '[FAIL] Admin TRUNCATE on audit_logs should be blocked by trigger';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%audit_logs is append-only: TRUNCATE is prohibited%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error on admin audit TRUNCATE: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- 3C. Legitimate ON DELETE SET NULL on audit_logs when source is deleted
    INSERT INTO public.data_sources (
        source_name, host, port, database_name, db_username, credential_env_key
    )
    VALUES (
        v_tag || 'audit_del_src', 'localhost', 5432, 'trg_audit_del', 'datatrace_reader', 'TARGET_DB_PASSWORD'
    )
    RETURNING source_id INTO v_src_audit_del;

    INSERT INTO public.audit_logs (
        source_id, event_type, entity_type, entity_id, actor, action_summary, details
    )
    VALUES (
        v_src_audit_del, 'SOURCE_REGISTERED', 'DATA_SOURCE', v_src_audit_del,
        'admin', 'Audit row before source delete', '{"keep": true}'::jsonb
    )
    RETURNING log_id INTO v_log_del_src;

    SELECT * INTO STRICT v_log_snapshot FROM public.audit_logs WHERE log_id = v_log_del_src;

    DELETE FROM public.data_sources WHERE source_id = v_src_audit_del;

    SELECT * INTO STRICT v_rec FROM public.audit_logs WHERE log_id = v_log_del_src;
    IF v_rec.source_id IS NOT NULL
       OR v_rec.event_type     IS DISTINCT FROM v_log_snapshot.event_type
       OR v_rec.entity_type    IS DISTINCT FROM v_log_snapshot.entity_type
       OR v_rec.entity_id      IS DISTINCT FROM v_log_snapshot.entity_id
       OR v_rec.actor          IS DISTINCT FROM v_log_snapshot.actor
       OR v_rec.action_summary IS DISTINCT FROM v_log_snapshot.action_summary
       OR v_rec.details        IS DISTINCT FROM v_log_snapshot.details
       OR v_rec.created_at     IS DISTINCT FROM v_log_snapshot.created_at THEN
        RAISE EXCEPTION '[FAIL] ON DELETE SET NULL did not preserve audit_logs fields cleanly';
    END IF;
    RAISE NOTICE '[PASS] audit_logs trigger protection verified (blocks admin tampering & spoofing, permits ON DELETE SET NULL)';

    -- ========================================================================
    -- STEP 4: Proposed Change Integrity Tests (as datatrace_app)
    -- ========================================================================
    SET LOCAL ROLE datatrace_app;

    -- 4A. Positive simulations for all 4 change types
    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_root, 'public',
        v_tag || 'root_tbl', NULL, 'new_col', 'ADD_COLUMN', '{"data_type": "text"}'::jsonb
    )
    RETURNING change_id INTO v_chg_add;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_root, 'public',
        v_tag || 'root_tbl', v_root_col, 'id', 'DELETE_COLUMN', '{}'::jsonb
    )
    RETURNING change_id INTO v_chg_del;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_root, 'public',
        v_tag || 'root_tbl', v_root_col, 'id', 'RENAME_COLUMN', '{"new_column_name": "root_id"}'::jsonb
    )
    RETURNING change_id INTO v_chg_ren;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, change_details
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_child, 'public',
        v_tag || 'child_tbl', v_child_col, 'root_id', 'MODIFY_TYPE', '{"new_data_type": "bigint"}'::jsonb
    )
    RETURNING change_id INTO v_chg_mod;

    -- 4B. Negative tests on proposed_changes
    -- Missing source_id
    BEGIN
        INSERT INTO public.proposed_changes (
            source_id, source_name_snapshot, target_asset_id, target_schema_name,
            target_asset_name, target_column_id, target_column_name, change_type
        )
        VALUES (NULL, 'missing', v_root, 'public', 'root', NULL, 'x', 'ADD_COLUMN');
        RAISE EXCEPTION '[FAIL] NULL source_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%requires a non-NULL source_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for NULL source_id: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Missing target_asset_id
    BEGIN
        INSERT INTO public.proposed_changes (
            source_id, source_name_snapshot, target_asset_id, target_schema_name,
            target_asset_name, target_column_id, target_column_name, change_type
        )
        VALUES (v_src_main, 's', NULL, 'public', 'root', NULL, 'x', 'ADD_COLUMN');
        RAISE EXCEPTION '[FAIL] NULL target_asset_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%requires a non-NULL target_asset_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for NULL target_asset_id: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Cross-source asset
    BEGIN
        INSERT INTO public.proposed_changes (
            source_id, source_name_snapshot, target_asset_id, target_schema_name,
            target_asset_name, target_column_id, target_column_name, change_type
        )
        VALUES (v_src_main, 's', v_other_asset, 'public', 'other', NULL, 'x', 'ADD_COLUMN');
        RAISE EXCEPTION '[FAIL] Cross-source target_asset_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Cross-source violation%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for cross-source asset: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Mismatched column
    BEGIN
        INSERT INTO public.proposed_changes (
            source_id, source_name_snapshot, target_asset_id, target_schema_name,
            target_asset_name, target_column_id, target_column_name, change_type
        )
        VALUES (v_src_main, 's', v_root, 'public', 'root', v_child_col, 'root_id', 'DELETE_COLUMN');
        RAISE EXCEPTION '[FAIL] Mismatched target_column_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Column ownership violation%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for mismatched column: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Inactive target asset
    BEGIN
        INSERT INTO public.proposed_changes (
            source_id, source_name_snapshot, target_asset_id, target_schema_name,
            target_asset_name, target_column_id, target_column_name, change_type
        )
        VALUES (v_src_main, 's', v_inactive_asset, 'public', 'inact', NULL, 'x', 'ADD_COLUMN');
        RAISE EXCEPTION '[FAIL] Inactive target_asset_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%inactive target_asset_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for inactive asset: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Inactive target column
    BEGIN
        INSERT INTO public.proposed_changes (
            source_id, source_name_snapshot, target_asset_id, target_schema_name,
            target_asset_name, target_column_id, target_column_name, change_type
        )
        VALUES (v_src_main, 's', v_root, 'public', 'root', v_root_inactive_col, 'inactive_col', 'RENAME_COLUMN');
        RAISE EXCEPTION '[FAIL] Inactive target_column_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%inactive target_column_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for inactive column: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- ADD_COLUMN with non-NULL target_column_id (trigger runs BEFORE CHECK constraint)
    BEGIN
        INSERT INTO public.proposed_changes (
            source_id, source_name_snapshot, target_asset_id, target_schema_name,
            target_asset_name, target_column_id, target_column_name, change_type
        )
        VALUES (v_src_main, 's', v_root, 'public', 'root', v_root_col, 'id', 'ADD_COLUMN');
        RAISE EXCEPTION '[FAIL] ADD_COLUMN with target_column_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%ADD_COLUMN simulation must have target_column_id = NULL%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for ADD_COLUMN with column ID: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Other change type with NULL target_column_id
    BEGIN
        INSERT INTO public.proposed_changes (
            source_id, source_name_snapshot, target_asset_id, target_schema_name,
            target_asset_name, target_column_id, target_column_name, change_type
        )
        VALUES (v_src_main, 's', v_root, 'public', 'root', NULL, 'id', 'MODIFY_TYPE');
        RAISE EXCEPTION '[FAIL] MODIFY_TYPE with NULL target_column_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%requires a non-NULL active target_column_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for MODIFY_TYPE with NULL col: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Unsafe ownership and change_type reassignment on UPDATE
    BEGIN
        UPDATE public.proposed_changes SET target_asset_id = v_child WHERE change_id = v_chg_add;
        RAISE EXCEPTION '[FAIL] Reassigning proposed_changes.target_asset_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Cannot reassign ownership%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for proposed_changes reassignment: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        UPDATE public.proposed_changes SET change_type = 'DELETE_COLUMN' WHERE change_id = v_chg_ren;
        RAISE EXCEPTION '[FAIL] Reassigning proposed_changes.change_type should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Cannot reassign ownership%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for change_type reassignment: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;
    RAISE NOTICE '[PASS] proposed_changes integrity verified (all 4 valid types + all 10 negative checks)';

    -- ========================================================================
    -- STEP 5: Impacted Asset Integrity Tests (as datatrace_app)
    -- ========================================================================
    INSERT INTO public.risk_assessments (
        change_id, risk_score, risk_level, direct_impact_count,
        indirect_impact_count, total_impact_count, max_traversal_depth, summary
    )
    VALUES (
        v_chg_del, 85, 'HIGH', 1, 0, 1, 1, 'Trigger test assessment'
    )
    RETURNING assessment_id INTO v_ra_del;

    -- 5A. Valid active same-source impact
    INSERT INTO public.impacted_assets (
        assessment_id, asset_id, asset_schema_name, asset_name,
        asset_type_snapshot, criticality_snapshot, impact_type, hop_distance,
        dependency_path, impact_reason
    )
    VALUES (
        v_ra_del, v_child, 'public', v_tag || 'child_tbl',
        'TABLE', 'MEDIUM', 'DIRECT', 1, '["root","child"]'::jsonb, 'Valid FK impact'
    )
    RETURNING impact_id INTO v_imp_del;

    -- 5B. Negative tests on impacted_assets
    -- Cross-source asset
    BEGIN
        INSERT INTO public.impacted_assets (
            assessment_id, asset_id, asset_schema_name, asset_name,
            asset_type_snapshot, criticality_snapshot, impact_type, hop_distance,
            dependency_path, impact_reason
        )
        VALUES (
            v_ra_del, v_other_asset, 'public', 'other',
            'TABLE', 'MEDIUM', 'DIRECT', 1, '[]'::jsonb, 'Cross-source test'
        );
        RAISE EXCEPTION '[FAIL] Cross-source impacted_assets should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Cross-source impact violation%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for cross-source impact: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Inactive asset
    BEGIN
        INSERT INTO public.impacted_assets (
            assessment_id, asset_id, asset_schema_name, asset_name,
            asset_type_snapshot, criticality_snapshot, impact_type, hop_distance,
            dependency_path, impact_reason
        )
        VALUES (
            v_ra_del, v_inactive_asset, 'public', 'inact',
            'TABLE', 'LOW', 'DIRECT', 1, '[]'::jsonb, 'Inactive impact test'
        );
        RAISE EXCEPTION '[FAIL] Inactive impacted_assets should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Cannot record inactive asset_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for inactive impact: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- NULL asset_id on INSERT
    BEGIN
        INSERT INTO public.impacted_assets (
            assessment_id, asset_id, asset_schema_name, asset_name,
            asset_type_snapshot, criticality_snapshot, impact_type, hop_distance,
            dependency_path, impact_reason
        )
        VALUES (
            v_ra_del, NULL, 'public', 'null_asset',
            'TABLE', 'LOW', 'DIRECT', 1, '[]'::jsonb, 'NULL impact test'
        );
        RAISE EXCEPTION '[FAIL] NULL asset_id on impacted_assets INSERT should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%requires a non-NULL active asset_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for NULL impact asset_id: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Unsafe asset_id reassignment
    BEGIN
        UPDATE public.impacted_assets SET asset_id = v_root WHERE impact_id = v_imp_del;
        RAISE EXCEPTION '[FAIL] Reassigning impacted_assets.asset_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Cannot reassign assessment_id or asset_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for impacted_assets.asset_id reassignment: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Unsafe assessment_id reassignment
    BEGIN
        UPDATE public.impacted_assets SET assessment_id = v_ra_del + 1 WHERE impact_id = v_imp_del;
        RAISE EXCEPTION '[FAIL] Reassigning impacted_assets.assessment_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Cannot reassign assessment_id or asset_id%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for impacted_assets.assessment_id reassignment: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;
    RAISE NOTICE '[PASS] impacted_assets integrity verified (active same-source accepted; cross-source/inactive/NULL/reassignment rejected)';

    -- ========================================================================
    -- STEP 6: Parent Ownership Protection Tests (as datatrace_app)
    -- ========================================================================
    BEGIN
        UPDATE public.data_assets SET source_id = v_src_other WHERE asset_id = v_root;
        RAISE EXCEPTION '[FAIL] Reassigning data_assets.source_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Unsafe ownership reassignment on public.data_assets%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for data_assets.source_id reassignment: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        UPDATE public.asset_columns SET asset_id = v_child WHERE column_id = v_root_col;
        RAISE EXCEPTION '[FAIL] Reassigning asset_columns.asset_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Unsafe ownership reassignment on public.asset_columns%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for asset_columns.asset_id reassignment: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    BEGIN
        UPDATE public.risk_assessments SET change_id = v_chg_add WHERE assessment_id = v_ra_del;
        RAISE EXCEPTION '[FAIL] Reassigning risk_assessments.change_id should fail';
    EXCEPTION WHEN others THEN
        GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
        IF v_sqlstate IS DISTINCT FROM 'P0001' OR v_err_msg NOT LIKE '%Unsafe ownership reassignment on public.risk_assessments%' THEN
            RAISE EXCEPTION '[FAIL] Unexpected error for risk_assessments.change_id reassignment: % (%)', v_sqlstate, v_err_msg;
        END IF;
    END;

    -- Confirm normal metadata updates remain permitted
    UPDATE public.data_assets SET criticality = 'LOW', description = 'permitted update' WHERE asset_id = v_child;
    UPDATE public.asset_columns SET is_nullable = TRUE WHERE column_id = v_child_col;
    UPDATE public.risk_assessments SET summary = 'permitted summary update' WHERE assessment_id = v_ra_del;
    RAISE NOTICE '[PASS] Parent ownership reassignment blocked on data_assets/asset_columns/risk_assessments; normal metadata updates permitted';

    -- ========================================================================
    -- STEP 7: Historical Preservation Tests (Deactivation + Column/Asset/Source Deletes)
    -- ========================================================================

    -- 7A. Historical status update after target asset and column become inactive
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'hist_deact_tbl', 'TABLE', 'MEDIUM', TRUE)
    RETURNING asset_id INTO v_asset_hist_deact;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES (v_asset_hist_deact, 'code', 1, 'text', FALSE, TRUE)
    RETURNING column_id INTO v_col_hist_deact;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type, status
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_asset_hist_deact, 'public',
        v_tag || 'hist_deact_tbl', v_col_hist_deact, 'code', 'RENAME_COLUMN', 'ANALYZED'
    )
    RETURNING change_id INTO v_chg_hist_deact;

    UPDATE public.asset_columns SET is_active = FALSE, deactivated_at = NOW() WHERE column_id = v_col_hist_deact;
    UPDATE public.data_assets   SET is_active = FALSE, deactivated_at = NOW() WHERE asset_id  = v_asset_hist_deact;

    UPDATE public.proposed_changes
    SET status = 'ARCHIVED', rationale = 'Archived after metadata refresh deactivation'
    WHERE change_id = v_chg_hist_deact;

    SELECT status INTO STRICT v_sqlstate FROM public.proposed_changes WHERE change_id = v_chg_hist_deact;
    IF v_sqlstate IS DISTINCT FROM 'ARCHIVED' THEN
        RAISE EXCEPTION '[FAIL] Historical status update after deactivation failed';
    END IF;

    -- 7B. Separate column deletion (ON DELETE SET NULL on proposed_changes.target_column_id)
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'hist_col_del_tbl', 'TABLE', 'LOW', TRUE)
    RETURNING asset_id INTO v_asset_hist_col_del;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES (v_asset_hist_col_del, 'drop_me', 1, 'text', TRUE, TRUE)
    RETURNING column_id INTO v_col_hist_col_del;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_asset_hist_col_del, 'public',
        v_tag || 'hist_col_del_tbl', v_col_hist_col_del, 'drop_me', 'DELETE_COLUMN'
    )
    RETURNING change_id INTO v_chg_col_del;

    INSERT INTO public.risk_assessments (change_id, risk_score, risk_level, summary)
    VALUES (v_chg_col_del, 40, 'MEDIUM', 'Column delete snapshot')
    RETURNING assessment_id INTO v_ra_col_del;

    DELETE FROM public.asset_columns WHERE column_id = v_col_hist_col_del;

    SELECT * INTO STRICT v_rec FROM public.proposed_changes WHERE change_id = v_chg_col_del;
    IF v_rec.target_column_id IS NOT NULL
       OR v_rec.target_column_name IS DISTINCT FROM 'drop_me'
       OR v_rec.target_asset_id IS DISTINCT FROM v_asset_hist_col_del
       OR v_rec.source_id IS DISTINCT FROM v_src_main THEN
        RAISE EXCEPTION '[FAIL] Column deletion snapshot preservation failed';
    END IF;

    -- 7C. Separate asset deletion (ON DELETE SET NULL on proposed_changes.target_asset_id & impacted_assets.asset_id)
    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_main, 'public', v_tag || 'hist_ast_del_tbl', 'TABLE', 'HIGH', TRUE)
    RETURNING asset_id INTO v_asset_hist_ast_del;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES (v_asset_hist_ast_del, 'col_a', 1, 'integer', FALSE, TRUE)
    RETURNING column_id INTO v_col_hist_ast_del;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type
    )
    VALUES (
        v_src_main, v_tag || 'main_src', v_asset_hist_ast_del, 'public',
        v_tag || 'hist_ast_del_tbl', v_col_hist_ast_del, 'col_a', 'MODIFY_TYPE'
    )
    RETURNING change_id INTO v_chg_ast_del;

    INSERT INTO public.risk_assessments (
        change_id, risk_score, risk_level, direct_impact_count, total_impact_count, max_traversal_depth, summary
    )
    VALUES (v_chg_ast_del, 80, 'HIGH', 1, 1, 1, 'Asset delete snapshot')
    RETURNING assessment_id INTO v_ra_ast_del;

    INSERT INTO public.impacted_assets (
        assessment_id, asset_id, asset_schema_name, asset_name,
        asset_type_snapshot, criticality_snapshot, impact_type, hop_distance,
        dependency_path, impact_reason
    )
    VALUES (
        v_ra_ast_del, v_asset_hist_ast_del, 'public', v_tag || 'hist_ast_del_tbl',
        'TABLE', 'HIGH', 'DIRECT', 1, '["hist_ast_del_tbl"]'::jsonb, 'Self impact snapshot test'
    )
    RETURNING impact_id INTO v_imp_ast_del;

    DELETE FROM public.data_assets WHERE asset_id = v_asset_hist_ast_del;

    SELECT * INTO STRICT v_rec FROM public.proposed_changes WHERE change_id = v_chg_ast_del;
    IF v_rec.target_asset_id IS NOT NULL
       OR v_rec.target_column_id IS NOT NULL
       OR v_rec.target_asset_name IS DISTINCT FROM (v_tag || 'hist_ast_del_tbl')
       OR v_rec.source_id IS DISTINCT FROM v_src_main THEN
        RAISE EXCEPTION '[FAIL] Asset deletion proposed_changes snapshot failed';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.impacted_assets WHERE impact_id = v_imp_ast_del;
    IF v_rec.asset_id IS NOT NULL
       OR v_rec.asset_name IS DISTINCT FROM (v_tag || 'hist_ast_del_tbl')
       OR v_rec.criticality_snapshot IS DISTINCT FROM 'HIGH' THEN
        RAISE EXCEPTION '[FAIL] Asset deletion impacted_assets snapshot failed';
    END IF;

    -- 7D. Separate source deletion (cascades data_assets/asset_columns & ON DELETE SET NULL across
    --     proposed_changes, impacted_assets, and audit_logs)
    INSERT INTO public.data_sources (
        source_name, host, port, database_name, db_username, credential_env_key
    )
    VALUES (
        v_tag || 'hist_src_del', 'localhost', 5432, 'trg_hist_src_del', 'datatrace_reader', 'TARGET_DB_PASSWORD'
    )
    RETURNING source_id INTO v_src_hist_del;

    INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality, is_active)
    VALUES (v_src_hist_del, 'public', v_tag || 'hist_src_tbl', 'TABLE', 'HIGH', TRUE)
    RETURNING asset_id INTO v_asset_hist_src_del;

    INSERT INTO public.asset_columns (asset_id, column_name, ordinal_position, data_type, is_nullable, is_active)
    VALUES (v_asset_hist_src_del, 'amt', 1, 'numeric', FALSE, TRUE)
    RETURNING column_id INTO v_col_hist_src_del;

    INSERT INTO public.proposed_changes (
        source_id, source_name_snapshot, target_asset_id, target_schema_name,
        target_asset_name, target_column_id, target_column_name, change_type
    )
    VALUES (
        v_src_hist_del, v_tag || 'hist_src_del', v_asset_hist_src_del, 'public',
        v_tag || 'hist_src_tbl', v_col_hist_src_del, 'amt', 'DELETE_COLUMN'
    )
    RETURNING change_id INTO v_chg_src_del;

    INSERT INTO public.risk_assessments (
        change_id, risk_score, risk_level, direct_impact_count, total_impact_count, max_traversal_depth, summary
    )
    VALUES (v_chg_src_del, 90, 'HIGH', 1, 1, 1, 'Source delete snapshot')
    RETURNING assessment_id INTO v_ra_src_del;

    INSERT INTO public.impacted_assets (
        assessment_id, asset_id, asset_schema_name, asset_name,
        asset_type_snapshot, criticality_snapshot, impact_type, hop_distance,
        dependency_path, impact_reason
    )
    VALUES (
        v_ra_src_del, v_asset_hist_src_del, 'public', v_tag || 'hist_src_tbl',
        'TABLE', 'HIGH', 'DIRECT', 1, '["hist_src_tbl"]'::jsonb, 'Source delete impact snapshot'
    )
    RETURNING impact_id INTO v_imp_src_del;

    INSERT INTO public.audit_logs (
        source_id, event_type, entity_type, entity_id, actor, action_summary, details
    )
    VALUES (
        v_src_hist_del, 'SIMULATION_EXECUTED', 'PROPOSED_CHANGE', v_chg_src_del,
        'datatrace_app', 'Historical simulation before source deletion', '{"ok": true}'::jsonb
    )
    RETURNING log_id INTO v_log_hist_src;

    DELETE FROM public.data_sources WHERE source_id = v_src_hist_del;

    SELECT * INTO STRICT v_rec FROM public.proposed_changes WHERE change_id = v_chg_src_del;
    IF v_rec.source_id IS NOT NULL
       OR v_rec.target_asset_id IS NOT NULL
       OR v_rec.target_column_id IS NOT NULL
       OR v_rec.source_name_snapshot IS DISTINCT FROM (v_tag || 'hist_src_del')
       OR v_rec.target_asset_name IS DISTINCT FROM (v_tag || 'hist_src_tbl') THEN
        RAISE EXCEPTION '[FAIL] Source deletion proposed_changes preservation failed';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.risk_assessments WHERE assessment_id = v_ra_src_del;
    IF v_rec.risk_score IS DISTINCT FROM 90 OR v_rec.risk_level IS DISTINCT FROM 'HIGH' THEN
        RAISE EXCEPTION '[FAIL] Source deletion risk_assessments preservation failed';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.impacted_assets WHERE impact_id = v_imp_src_del;
    IF v_rec.asset_id IS NOT NULL OR v_rec.asset_name IS DISTINCT FROM (v_tag || 'hist_src_tbl') THEN
        RAISE EXCEPTION '[FAIL] Source deletion impacted_assets preservation failed';
    END IF;

    SELECT * INTO STRICT v_rec FROM public.audit_logs WHERE log_id = v_log_hist_src;
    IF v_rec.source_id IS NOT NULL OR v_rec.action_summary IS DISTINCT FROM 'Historical simulation before source deletion' THEN
        RAISE EXCEPTION '[FAIL] Source deletion audit_logs preservation failed';
    END IF;
    RAISE NOTICE '[PASS] Historical preservation verified across deactivation, column deletion, asset deletion, and source deletion';

    RESET ROLE;
    RAISE NOTICE '[PASS] All automated trigger tests passed; rolling back temporary test data.';
END $$;

ROLLBACK;
