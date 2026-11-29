-- ============================================================================
-- DataTrace AI - PostgreSQL Triggers (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool or psql
--
-- Purpose:
--   Installs five idempotent trigger functions and eleven triggers on
--   datatrace_db:
--     1. Automatic updated_at maintenance on live metadata tables
--     2. Append-only protection on audit_logs (allowing ON DELETE SET NULL)
--     3. Strict proposed_changes ownership, active-target, and ADD_COLUMN checks
--     4. Strict impacted_assets ownership and active-asset checks
--     5. Parent ownership reassignment guards (data_assets, asset_columns,
--        risk_assessments)
--
-- PostgreSQL Trigger Concepts (Beginner / Viva Quick Reference):
--   - Trigger Timing (BEFORE vs. AFTER):
--       * BEFORE triggers run before PostgreSQL writes the row to disk. They
--         can modify NEW.* values (such as updated_at) or RAISE EXCEPTION to
--         abort invalid writes cleanly without wasted disk I/O.
--       * AFTER triggers run after the row write completes.
--   - Row-Level vs. Statement-Level:
--       * FOR EACH ROW runs once per affected row and provides OLD and NEW
--         record variables (INSERT has NEW; DELETE has OLD; UPDATE has both).
--       * FOR EACH STATEMENT runs once per SQL statement regardless of row
--         count. TRUNCATE ONLY supports statement-level triggers (OLD/NEW are
--         unavailable).
--   - TG_OP:
--       * Built-in text variable indicating the firing operation:
--         'INSERT', 'UPDATE', 'DELETE', or 'TRUNCATE'.
--   - SECURITY INVOKER:
--       * Executes the trigger function using the privileges of the caller
--         (e.g., datatrace_app) rather than elevating to the function owner.
--
-- Schema Conflict Notes & Safe Alternatives:
--   1. audit_logs.source_id uses ON DELETE SET NULL. A blanket BEFORE UPDATE
--      block would break legitimate DELETE FROM public.data_sources operations.
--      Safe alternative: allow UPDATE ONLY when source_id transitions from
--      non-NULL to NULL, all other columns are unchanged, and OLD.source_id
--      no longer exists in public.data_sources.
--   2. proposed_changes uses ON DELETE SET NULL on source_id, target_asset_id,
--      and target_column_id, and impacted_assets uses ON DELETE SET NULL on
--      asset_id. During cascading deletes of data_sources or data_assets,
--      PostgreSQL updates those FK columns sequentially.
--      Safe alternative: on UPDATE, detect legitimate single-column ON DELETE
--      SET NULL transitions (where the deleted parent row no longer exists),
--      block all other ownership reassignments, and allow historical status
--      updates even if referenced assets/columns later became inactive.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0. Database Safety Guard
-- Abort immediately before installing any functions or triggers if executed
-- outside datatrace_db (for example, in ecommerce_db or postgres).
-- ============================================================================
DO $$
BEGIN
    IF current_database() IS DISTINCT FROM 'datatrace_db' THEN
        RAISE EXCEPTION 'database/triggers.sql must execute in datatrace_db, current database is %',
            current_database();
    END IF;
END $$;


-- ============================================================================
-- 1. Automatic updated_at Trigger Function
-- Attached ONLY to tables with updated_at (data_sources, data_assets,
-- asset_columns, asset_dependencies). Historical tables (proposed_changes,
-- risk_assessments, impacted_assets, audit_logs) have no updated_at column and
-- their snapshot timestamps are never modified.
--
-- NOW() Semantics & Rollback-Only Testing Note:
--   In PostgreSQL, NOW() returns transaction_timestamp() — the start time of
--   the current transaction, NOT wall-clock statement time (clock_timestamp()).
--   Inside a single BEGIN ... ROLLBACK test transaction, INSERT followed by
--   UPDATE will observe the exact same NOW() unless the row is inserted with
--   an explicitly backdated updated_at (e.g., NOW() - INTERVAL '5 minutes').
--   Because trg_set_updated_at fires ONLY on BEFORE UPDATE (not INSERT),
--   updating that backdated row inside the same transaction advances
--   updated_at to NOW(), which can be asserted reliably via:
--     updated_at = NOW() AND updated_at > old_seeded_updated_at.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_data_sources_set_updated_at ON public.data_sources;
CREATE TRIGGER trg_data_sources_set_updated_at
    BEFORE UPDATE ON public.data_sources
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_set_updated_at();

DROP TRIGGER IF EXISTS trg_data_assets_set_updated_at ON public.data_assets;
CREATE TRIGGER trg_data_assets_set_updated_at
    BEFORE UPDATE ON public.data_assets
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_set_updated_at();

DROP TRIGGER IF EXISTS trg_asset_columns_set_updated_at ON public.asset_columns;
CREATE TRIGGER trg_asset_columns_set_updated_at
    BEFORE UPDATE ON public.asset_columns
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_set_updated_at();

DROP TRIGGER IF EXISTS trg_asset_dependencies_set_updated_at ON public.asset_dependencies;
CREATE TRIGGER trg_asset_dependencies_set_updated_at
    BEFORE UPDATE ON public.asset_dependencies
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_set_updated_at();


-- ============================================================================
-- 2. Append-Only Protection on public.audit_logs
-- Prevents direct UPDATE, DELETE, and TRUNCATE while allowing PostgreSQL's
-- legitimate fk_audit_logs_source ON DELETE SET NULL action when a source row
-- is deleted.
--
-- Application Privilege Enforcement vs. Trigger Enforcement:
--   - In database/roles.sql, UPDATE, DELETE, and TRUNCATE are revoked from
--     datatrace_app on public.audit_logs. PostgreSQL rejects unauthorized
--     mutations from datatrace_app at the privilege check layer (SQLSTATE
--     42501) before row triggers run.
--   - This trigger provides a second defense-in-depth layer for non-superuser
--     or admin-level SQL sessions while preserving ON DELETE SET NULL cleanup.
--
-- Limitation Against Database Administrators:
--   Superusers and table owners can bypass triggers via ALTER TABLE ...
--   DISABLE TRIGGER, DROP TRIGGER, or SET session_replication_role = 'replica'.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_protect_audit_logs()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'audit_logs is append-only: TRUNCATE is prohibited';
    ELSIF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'audit_logs is append-only: DELETE is prohibited';
    ELSIF TG_OP = 'UPDATE' THEN
        -- Permit ONLY PostgreSQL's ON DELETE SET NULL cleanup when the
        -- referenced data_sources row has just been deleted.
        IF OLD.source_id IS NOT NULL
           AND NEW.source_id IS NULL
           AND NEW.log_id         IS NOT DISTINCT FROM OLD.log_id
           AND NEW.event_type     IS NOT DISTINCT FROM OLD.event_type
           AND NEW.entity_type    IS NOT DISTINCT FROM OLD.entity_type
           AND NEW.entity_id      IS NOT DISTINCT FROM OLD.entity_id
           AND NEW.actor          IS NOT DISTINCT FROM OLD.actor
           AND NEW.action_summary IS NOT DISTINCT FROM OLD.action_summary
           AND NEW.details        IS NOT DISTINCT FROM OLD.details
           AND NEW.created_at     IS NOT DISTINCT FROM OLD.created_at
           AND NOT EXISTS (
               SELECT 1
               FROM public.data_sources ds
               WHERE ds.source_id = OLD.source_id
           ) THEN
            RETURN NEW;
        END IF;

        RAISE EXCEPTION 'audit_logs is append-only: direct UPDATE is prohibited';
    END IF;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_prevent_update_delete ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_prevent_update_delete
    BEFORE UPDATE OR DELETE ON public.audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_protect_audit_logs();

DROP TRIGGER IF EXISTS trg_audit_logs_prevent_truncate ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_prevent_truncate
    BEFORE TRUNCATE ON public.audit_logs
    FOR EACH STATEMENT
    EXECUTE FUNCTION public.trg_protect_audit_logs();


-- ============================================================================
-- 3. Proposed Change Integrity Trigger (public.proposed_changes)
-- Enforces on INSERT (newly proposed simulations):
--   - source_id and target_asset_id are required (non-NULL).
--   - target_asset_id must exist, belong to source_id, and be active (is_active = TRUE).
--   - ADD_COLUMN must have target_column_id IS NULL.
--   - DELETE_COLUMN, RENAME_COLUMN, and MODIFY_TYPE must have a non-NULL,
--     existing, active target_column_id belonging to target_asset_id.
--
-- Enforces on UPDATE:
--   - Permits legitimate single-column ON DELETE SET NULL cleanup when the
--     referenced source, asset, or column has been deleted.
--   - Blocks unsafe ownership/type reassignment (source_id, target_asset_id,
--     target_column_id, change_type) on existing simulations.
--   - Allows normal historical updates (e.g., status = 'ARCHIVED', rationale)
--     even if the referenced asset or column later became inactive or NULL.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_validate_proposed_change_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_asset_source_id  INTEGER;
    v_asset_is_active  BOOLEAN;
    v_column_asset_id  INTEGER;
    v_column_is_active BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        -- Allow ONLY single-column ON DELETE SET NULL cleanup when the
        -- corresponding parent row has been deleted and other keys are unchanged.
        IF (OLD.source_id IS NOT NULL
            AND NEW.source_id IS NULL
            AND NEW.target_asset_id  IS NOT DISTINCT FROM OLD.target_asset_id
            AND NEW.target_column_id IS NOT DISTINCT FROM OLD.target_column_id
            AND NEW.change_type      IS NOT DISTINCT FROM OLD.change_type
            AND NOT EXISTS (SELECT 1 FROM public.data_sources ds WHERE ds.source_id = OLD.source_id))
           OR (OLD.target_asset_id IS NOT NULL
               AND NEW.target_asset_id IS NULL
               AND NEW.source_id        IS NOT DISTINCT FROM OLD.source_id
               AND NEW.target_column_id IS NOT DISTINCT FROM OLD.target_column_id
               AND NEW.change_type      IS NOT DISTINCT FROM OLD.change_type
               AND NOT EXISTS (SELECT 1 FROM public.data_assets da WHERE da.asset_id = OLD.target_asset_id))
           OR (OLD.target_column_id IS NOT NULL
               AND NEW.target_column_id IS NULL
               AND NEW.source_id        IS NOT DISTINCT FROM OLD.source_id
               AND NEW.target_asset_id  IS NOT DISTINCT FROM OLD.target_asset_id
               AND NEW.change_type      IS NOT DISTINCT FROM OLD.change_type
               AND NOT EXISTS (SELECT 1 FROM public.asset_columns ac WHERE ac.column_id = OLD.target_column_id)) THEN
            RETURN NEW;
        END IF;

        -- Prevent unsafe ownership or change_type reassignment on existing simulations
        IF NEW.source_id        IS DISTINCT FROM OLD.source_id
           OR NEW.target_asset_id  IS DISTINCT FROM OLD.target_asset_id
           OR NEW.target_column_id IS DISTINCT FROM OLD.target_column_id
           OR NEW.change_type      IS DISTINCT FROM OLD.change_type THEN
            RAISE EXCEPTION 'Cannot reassign ownership (source_id, target_asset_id, target_column_id) or change_type on existing proposed_changes record %',
                OLD.change_id;
        END IF;

        -- Normal historical updates (status, rationale, etc.) are permitted even
        -- when referenced assets/columns subsequently became inactive or NULL.
        RETURN NEW;
    END IF;

    -- INSERT validation for newly created simulations
    IF NEW.source_id IS NULL THEN
        RAISE EXCEPTION 'New proposed_changes record requires a non-NULL source_id';
    END IF;

    IF NEW.target_asset_id IS NULL THEN
        RAISE EXCEPTION 'New proposed_changes record requires a non-NULL target_asset_id';
    END IF;

    SELECT da.source_id, da.is_active
    INTO v_asset_source_id, v_asset_is_active
    FROM public.data_assets da
    WHERE da.asset_id = NEW.target_asset_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'target_asset_id % does not exist in public.data_assets',
            NEW.target_asset_id;
    END IF;

    IF v_asset_source_id IS DISTINCT FROM NEW.source_id THEN
        RAISE EXCEPTION 'Cross-source violation: target_asset_id % belongs to source_id %, not source_id %',
            NEW.target_asset_id, v_asset_source_id, NEW.source_id;
    END IF;

    IF v_asset_is_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Cannot create simulation on inactive target_asset_id %',
            NEW.target_asset_id;
    END IF;

    -- Column-level change_type validation
    IF NEW.change_type = 'ADD_COLUMN' THEN
        IF NEW.target_column_id IS NOT NULL THEN
            RAISE EXCEPTION 'ADD_COLUMN simulation must have target_column_id = NULL (got %)',
                NEW.target_column_id;
        END IF;
    ELSE
        -- DELETE_COLUMN, RENAME_COLUMN, MODIFY_TYPE require an active target_column_id
        IF NEW.target_column_id IS NULL THEN
            RAISE EXCEPTION '% simulation requires a non-NULL active target_column_id',
                NEW.change_type;
        END IF;

        SELECT ac.asset_id, ac.is_active
        INTO v_column_asset_id, v_column_is_active
        FROM public.asset_columns ac
        WHERE ac.column_id = NEW.target_column_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'target_column_id % does not exist in public.asset_columns',
                NEW.target_column_id;
        END IF;

        IF v_column_asset_id IS DISTINCT FROM NEW.target_asset_id THEN
            RAISE EXCEPTION 'Column ownership violation: target_column_id % belongs to asset_id %, not target_asset_id %',
                NEW.target_column_id, v_column_asset_id, NEW.target_asset_id;
        END IF;

        IF v_column_is_active IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Cannot simulate % on inactive target_column_id %',
                NEW.change_type, NEW.target_column_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proposed_changes_validate_integrity ON public.proposed_changes;
CREATE TRIGGER trg_proposed_changes_validate_integrity
    BEFORE INSERT OR UPDATE ON public.proposed_changes
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_validate_proposed_change_integrity();


-- ============================================================================
-- 4. Impacted Asset Integrity Trigger (public.impacted_assets)
-- Enforces on INSERT (newly created impact records):
--   - asset_id must be non-NULL, exist, be active (is_active = TRUE), and
--     belong to the exact same source_id as the parent proposed_changes row.
--
-- Enforces on UPDATE:
--   - Permits legitimate ON DELETE SET NULL cleanup when the referenced asset
--     has been deleted (asset_id -> NULL while assessment_id is unchanged).
--   - Blocks unsafe reassignment of assessment_id or asset_id on existing rows.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_validate_impacted_asset_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_change_source_id  INTEGER;
    v_asset_source_id   INTEGER;
    v_asset_is_active   BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        -- Allow legitimate ON DELETE SET NULL cleanup when the data_assets row is deleted
        IF OLD.asset_id IS NOT NULL
           AND NEW.asset_id IS NULL
           AND NEW.assessment_id IS NOT DISTINCT FROM OLD.assessment_id
           AND NOT EXISTS (SELECT 1 FROM public.data_assets da WHERE da.asset_id = OLD.asset_id) THEN
            RETURN NEW;
        END IF;

        -- Prevent unsafe ownership reassignment of assessment_id or asset_id
        IF NEW.assessment_id IS DISTINCT FROM OLD.assessment_id
           OR NEW.asset_id IS DISTINCT FROM OLD.asset_id THEN
            RAISE EXCEPTION 'Cannot reassign assessment_id or asset_id on existing impacted_assets record %',
                OLD.impact_id;
        END IF;

        RETURN NEW;
    END IF;

    -- INSERT validation: require a valid, active, same-source asset_id
    IF NEW.asset_id IS NULL THEN
        RAISE EXCEPTION 'New impacted_assets record requires a non-NULL active asset_id';
    END IF;

    SELECT pc.source_id
    INTO v_change_source_id
    FROM public.risk_assessments ra
    JOIN public.proposed_changes pc
      ON pc.change_id = ra.change_id
    WHERE ra.assessment_id = NEW.assessment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'assessment_id % does not link to an existing proposed_changes record',
            NEW.assessment_id;
    END IF;

    IF v_change_source_id IS NULL THEN
        RAISE EXCEPTION 'Cannot record impacted asset_id % when parent proposed_change has source_id = NULL',
            NEW.asset_id;
    END IF;

    SELECT da.source_id, da.is_active
    INTO v_asset_source_id, v_asset_is_active
    FROM public.data_assets da
    WHERE da.asset_id = NEW.asset_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'impacted asset_id % does not exist in public.data_assets',
            NEW.asset_id;
    END IF;

    IF v_asset_source_id IS DISTINCT FROM v_change_source_id THEN
        RAISE EXCEPTION 'Cross-source impact violation: asset_id % belongs to source_id %, expected source_id %',
            NEW.asset_id, v_asset_source_id, v_change_source_id;
    END IF;

    IF v_asset_is_active IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Cannot record inactive asset_id % in new impacted_assets row',
            NEW.asset_id;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_impacted_assets_validate_integrity ON public.impacted_assets;
CREATE TRIGGER trg_impacted_assets_validate_integrity
    BEFORE INSERT OR UPDATE ON public.impacted_assets
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_validate_impacted_asset_integrity();


-- ============================================================================
-- 5. Parent Ownership Reassignment Guard
-- Prevents moving an existing asset to another source, a column to another
-- asset, or a risk assessment to another proposed change.
--
-- Conditional Trigger Advantage (WHEN clause + UPDATE OF <column>):
--   Fires ONLY when the ownership FK column itself actually changes, so normal
--   discovery upserts (ON CONFLICT DO UPDATE on data_assets / asset_columns)
--   never trigger this function and incur zero overhead.
--
-- Remaining Integrity Limitations:
--   - Point-in-time snapshot text (source_name_snapshot, target_asset_name,
--     asset_name, criticality_snapshot) is intentionally NOT re-synced when
--     live metadata updates, preserving historical simulation state.
--   - Superusers/table owners can bypass triggers via DISABLE TRIGGER.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_prevent_ownership_reassignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
    RAISE EXCEPTION 'Unsafe ownership reassignment on %.% is prohibited because it invalidates dependent metadata and simulation history',
        TG_TABLE_SCHEMA, TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_data_assets_prevent_source_reassignment ON public.data_assets;
CREATE TRIGGER trg_data_assets_prevent_source_reassignment
    BEFORE UPDATE OF source_id ON public.data_assets
    FOR EACH ROW
    WHEN (NEW.source_id IS DISTINCT FROM OLD.source_id)
    EXECUTE FUNCTION public.trg_prevent_ownership_reassignment();

DROP TRIGGER IF EXISTS trg_asset_columns_prevent_asset_reassignment ON public.asset_columns;
CREATE TRIGGER trg_asset_columns_prevent_asset_reassignment
    BEFORE UPDATE OF asset_id ON public.asset_columns
    FOR EACH ROW
    WHEN (NEW.asset_id IS DISTINCT FROM OLD.asset_id)
    EXECUTE FUNCTION public.trg_prevent_ownership_reassignment();

DROP TRIGGER IF EXISTS trg_risk_assessments_prevent_change_reassignment ON public.risk_assessments;
CREATE TRIGGER trg_risk_assessments_prevent_change_reassignment
    BEFORE UPDATE OF change_id ON public.risk_assessments
    FOR EACH ROW
    WHEN (NEW.change_id IS DISTINCT FROM OLD.change_id)
    EXECUTE FUNCTION public.trg_prevent_ownership_reassignment();


-- ============================================================================
-- Restrict Direct Function Execution from PUBLIC
-- ============================================================================
REVOKE ALL ON FUNCTION public.trg_set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_protect_audit_logs() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_validate_proposed_change_integrity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_validate_impacted_asset_integrity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_prevent_ownership_reassignment() FROM PUBLIC;

COMMIT;


-- ============================================================================
-- Commented Verification Queries (Run in datatrace_db via pgAdmin 4)
-- ============================================================================
--
-- 1) List all installed triggers and their target tables, timing, and functions
--    (Expected: 5 trigger functions and 11 triggers in schema public):
--    SELECT
--        c.relname                                 AS table_name,
--        t.tgname                                  AS trigger_name,
--        p.proname                                 AS trigger_function,
--        p.prosecdef                               AS is_security_definer,
--        pg_catalog.pg_get_triggerdef(t.oid, true) AS trigger_definition
--    FROM pg_catalog.pg_trigger t
--    JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
--    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
--    JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
--    WHERE n.nspname = 'public'
--      AND NOT t.tgisinternal
--    ORDER BY c.relname, t.tgname;
--
-- 2) Safe rolled-back smoke checks (inside BEGIN ... ROLLBACK):
--    - Backdate updated_at on INSERT (NOW() - INTERVAL '5 minutes'), then
--      UPDATE the row and verify updated_at = NOW() > seeded updated_at.
--    - Verify direct UPDATE / DELETE / TRUNCATE on audit_logs raises error.
--    - Verify DELETE FROM data_sources succeeds via ON DELETE SET NULL on
--      audit_logs, proposed_changes, and impacted_assets.
--    - Verify new proposed_changes rejects inactive assets, inactive columns,
--      ADD_COLUMN with target_column_id, and DELETE/RENAME/MODIFY_TYPE with
--      NULL target_column_id, while allowing UPDATE status = 'ARCHIVED' after
--      the target asset/column is deactivated.
--    - Verify updating data_assets.source_id, asset_columns.asset_id,
--      risk_assessments.change_id, or impacted_assets.asset_id is blocked.
