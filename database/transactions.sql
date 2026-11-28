-- ============================================================================
-- DataTrace AI - PostgreSQL Transactions & ACID Patterns (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin or datatrace_app)
-- Tooling       : pgAdmin 4 Query Tool or psql
--
-- Purpose:
--   Documents and demonstrates the five core transaction patterns used in
--   DataTrace AI:
--     1. Atomic metadata discovery persistence (commented production template)
--     2. Atomic schema-change simulation persistence (commented template)
--     3. Asset criticality update with append-only audit log (commented template)
--     4. Controlled failure & complete transaction rollback (executable demo)
--     5. SAVEPOINT & ROLLBACK TO SAVEPOINT demonstration (executable demo)
--
-- Safety Guarantees:
--   - Production write examples (Examples 1, 2, and 3) are commented out so
--     running this file never causes accidental permanent writes.
--   - Executable demonstrations (Examples 4 and 5) are wrapped in BEGIN ...
--     ROLLBACK so zero test records are stored permanently.
--   - Note: PostgreSQL GENERATED ALWAYS AS IDENTITY sequences may still
--     advance even though a transaction is rolled back (standard PG behavior).
--   - Never executes simulated DDL against any target database.
--   - Never accesses or modifies ecommerce_db business records.
--   - Respects datatrace_app permissions (append-only INSERT on audit_logs).
-- ============================================================================


-- ============================================================================
-- SECTION A: ACID Properties & Transaction Boundaries (Viva Quick Reference)
-- ============================================================================
--
-- What is a Transaction?
--   A transaction groups multiple SQL statements into one logical unit of work
--   bounded by BEGIN and COMMIT (save all) or ROLLBACK (undo all).
--
-- How ACID applies to DataTrace AI:
--   1. Atomicity ("All or Nothing"):
--      A schema-change simulation inserts into proposed_changes,
--      risk_assessments, impacted_assets, and audit_logs. If any step fails,
--      ROLLBACK ensures we never leave half-saved simulation reports.
--   2. Consistency (Constraints Always Hold):
--      PostgreSQL enforces CHECK, UNIQUE, FOREIGN KEY, and same-source
--      composite FK rules so invalid states (e.g., cross-source edges or
--      risk_level outside LOW/MEDIUM/HIGH) can never be committed.
--   3. Isolation (Safe Concurrent Execution):
--      Under PostgreSQL's default READ COMMITTED isolation, other requests do
--      not see uncommitted assets or partial simulations while a refresh runs.
--   4. Durability (Persisted After COMMIT):
--      Once COMMIT returns, discovered metadata, snapshots, and audit logs
--      survive server restarts.
--
-- ============================================================================
-- SECTION B: Node.js (pg) Single-Client Transaction Rule
-- ============================================================================
--
-- IMPORTANT FOR BACKEND TEAMMATE:
--   Never run BEGIN / INSERT / COMMIT via appPool.query(...). Each call to
--   appPool.query() may pick a DIFFERENT connection from the pool, breaking
--   transaction boundaries!
--
--   Always check out ONE dedicated client for the entire transaction:
--
--     const client = await appPool.connect();
--     try {
--       await client.query('BEGIN');
--
--       // 1. All reads/writes for this unit of work MUST use `client.query(...)`
--       // 2. Capture generated IDs with `RETURNING ...`
--       // 3. Append non-secret audit record to public.audit_logs
--
--       await client.query('COMMIT');
--     } catch (err) {
--       await client.query('ROLLBACK');
--       throw err;
--     } finally {
--       client.release();
--     }
-- ============================================================================


-- ============================================================================
-- EXAMPLE 1: Atomic Metadata Discovery Persistence (Commented Production Template)
-- Target DB : datatrace_db
-- Role      : datatrace_app
-- Notes     :
--   - Uses $1..$n bind parameters from Node.js pg (never string concatenation).
--   - Concurrency Serialization: Lock the source row first with FOR UPDATE
--     (step 1.0) or pg_advisory_xact_lock(source_id) so concurrent refreshes
--     of the same source serialize cleanly and cannot interleave stale state.
--   - Complete-Scan Rule: Run soft-deactivation (steps 1.4-1.6) ONLY after a
--     complete, error-free discovery scan of all target schemas/objects; never
--     deactivate metadata after a partial or failed target query.
--   - Reconciles discovered TABLE/VIEW assets, columns, and automated edges
--     (FOREIGN_KEY / VIEW_REFERENCE) using RETURNING IDs.
--   - Soft-deactivates missing assets, missing source-scoped columns, and
--     missing automated edges, while NEVER deactivating MANUAL dependencies.
--   - Appends an audit_logs entry (INSERT only; audit_logs is append-only).
-- ============================================================================
/*
BEGIN;

-- 1.0 Serialize concurrent discovery refreshes for the same source
-- Params: $1 = source_id (INTEGER)
SELECT source_id
FROM public.data_sources
WHERE source_id = $1
FOR UPDATE;

-- 1.1 Upsert a discovered asset (reactivating if previously soft-deactivated)
-- Params: $1 = source_id (INTEGER), $2 = schema_name (VARCHAR),
--         $3 = asset_name (VARCHAR), $4 = asset_type ('TABLE'|'VIEW'),
--         $5 = view_definition (TEXT|NULL)
INSERT INTO public.data_assets (
    source_id, schema_name, asset_name, asset_type,
    view_definition, is_active, last_seen_at, deactivated_at, updated_at
)
VALUES ($1, $2, $3, $4, $5, TRUE, NOW(), NULL, NOW())
ON CONFLICT (source_id, schema_name, asset_name)
DO UPDATE SET
    asset_type      = EXCLUDED.asset_type,
    view_definition = EXCLUDED.view_definition,
    is_active       = TRUE,
    last_seen_at    = NOW(),
    deactivated_at  = NULL,
    updated_at      = NOW()
RETURNING asset_id;

-- 1.2 Upsert discovered columns for an asset (collect returned column_id list)
-- Params: $1  = asset_id (INTEGER from 1.1), $2 = column_name (VARCHAR),
--         $3  = ordinal_position (INTEGER), $4 = data_type (VARCHAR),
--         $5  = udt_name (VARCHAR|NULL), $6 = character_maximum_length (INT|NULL),
--         $7  = numeric_precision (INT|NULL), $8 = numeric_scale (INT|NULL),
--         $9  = is_nullable (BOOLEAN), $10 = column_default (TEXT|NULL),
--         $11 = is_primary_key (BOOLEAN), $12 = is_unique (BOOLEAN - single col only),
--         $13 = is_foreign_key (BOOLEAN), $14 = fk_constraint_name (VARCHAR|NULL),
--         $15 = referenced_schema (VARCHAR|NULL), $16 = referenced_table (VARCHAR|NULL),
--         $17 = referenced_column (VARCHAR|NULL)
INSERT INTO public.asset_columns (
    asset_id, column_name, ordinal_position, data_type, udt_name,
    character_maximum_length, numeric_precision, numeric_scale,
    is_nullable, column_default, is_primary_key, is_unique, is_foreign_key,
    fk_constraint_name, referenced_schema, referenced_table, referenced_column,
    is_active, last_seen_at, deactivated_at, updated_at
)
VALUES (
    $1, $2, $3, $4, $5,
    $6, $7, $8,
    $9, $10, $11, $12, $13,
    $14, $15, $16, $17,
    TRUE, NOW(), NULL, NOW()
)
ON CONFLICT (asset_id, column_name)
DO UPDATE SET
    ordinal_position         = EXCLUDED.ordinal_position,
    data_type                = EXCLUDED.data_type,
    udt_name                 = EXCLUDED.udt_name,
    character_maximum_length = EXCLUDED.character_maximum_length,
    numeric_precision        = EXCLUDED.numeric_precision,
    numeric_scale            = EXCLUDED.numeric_scale,
    is_nullable              = EXCLUDED.is_nullable,
    column_default           = EXCLUDED.column_default,
    is_primary_key           = EXCLUDED.is_primary_key,
    is_unique                = EXCLUDED.is_unique,
    is_foreign_key           = EXCLUDED.is_foreign_key,
    fk_constraint_name       = EXCLUDED.fk_constraint_name,
    referenced_schema        = EXCLUDED.referenced_schema,
    referenced_table         = EXCLUDED.referenced_table,
    referenced_column        = EXCLUDED.referenced_column,
    is_active                = TRUE,
    last_seen_at             = NOW(),
    deactivated_at           = NULL,
    updated_at               = NOW()
RETURNING column_id;

-- 1.3 Upsert automated structural dependencies and return dependency_id for reconciliation
-- Params: $1 = source_id (INTEGER), $2 = upstream_asset_id (INTEGER),
--         $3 = downstream_asset_id (INTEGER),
--         $4 = dependency_type ('FOREIGN_KEY'|'VIEW_REFERENCE'),
--         $5 = constraint_name (VARCHAR|NULL), $6 = column_mappings (JSONB array)
INSERT INTO public.asset_dependencies (
    source_id, upstream_asset_id, downstream_asset_id,
    dependency_type, constraint_name, column_mappings,
    confidence_level, is_active, last_seen_at, updated_at
)
VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'STRUCTURAL', TRUE, NOW(), NOW())
ON CONFLICT ON CONSTRAINT uq_asset_dependencies_edge
DO UPDATE SET
    column_mappings = EXCLUDED.column_mappings,
    is_active       = TRUE,
    last_seen_at    = NOW(),
    updated_at      = NOW()
RETURNING dependency_id;

-- 1.4 Soft-deactivate assets no longer returned after complete discovery
-- Params: $1 = source_id (INTEGER), $2 = active_asset_ids (INTEGER[] from 1.1)
UPDATE public.data_assets
SET is_active      = FALSE,
    deactivated_at = COALESCE(deactivated_at, NOW()),
    updated_at     = NOW()
WHERE source_id = $1
  AND is_active = TRUE
  AND NOT (asset_id = ANY($2::INTEGER[]));

-- 1.5 Soft-deactivate missing columns scoped to source_id (after step 1.4)
-- Params: $1 = source_id (INTEGER), $2 = active_column_ids (INTEGER[] from 1.2)
UPDATE public.asset_columns ac
SET is_active      = FALSE,
    deactivated_at = COALESCE(ac.deactivated_at, NOW()),
    updated_at     = NOW()
FROM public.data_assets da
WHERE da.asset_id  = ac.asset_id
  AND da.source_id = $1
  AND ac.is_active = TRUE
  AND (
      da.is_active = FALSE
      OR NOT (ac.column_id = ANY($2::INTEGER[]))
  );

-- 1.6 Soft-deactivate ONLY automated edges no longer found (PRESERVE MANUAL edges!)
-- Params: $1 = source_id (INTEGER), $2 = active_dependency_ids (INTEGER[] from 1.3)
UPDATE public.asset_dependencies
SET is_active  = FALSE,
    updated_at = NOW()
WHERE source_id = $1
  AND is_active = TRUE
  AND dependency_type IN ('FOREIGN_KEY', 'VIEW_REFERENCE')
  AND NOT (dependency_id = ANY($2::INTEGER[]));

-- 1.7 Update source discovery timestamp & status
-- Params: $1 = source_id (INTEGER)
UPDATE public.data_sources
SET status             = 'CONNECTED',
    last_connected_at  = NOW(),
    last_discovered_at = NOW(),
    updated_at         = NOW()
WHERE source_id = $1;

-- 1.8 Append immutable audit log (never log passwords or secrets in details)
-- Params: $1 = source_id (INTEGER), $2 = actor (VARCHAR), $3 = details (JSONB)
INSERT INTO public.audit_logs (
    source_id, event_type, entity_type, entity_id, actor, action_summary, details
)
VALUES (
    $1,
    'DISCOVERY_COMPLETED',
    'DATA_SOURCE',
    $1,
    $2,
    'Completed metadata discovery refresh',
    $3::jsonb
);

COMMIT;
*/


-- ============================================================================
-- EXAMPLE 2: Atomic Schema-Change Simulation Persistence (Commented Template)
-- Target DB : datatrace_db
-- Role      : datatrace_app
-- Mandatory Backend Validation Rules (Before Executing This Transaction):
--   1. Source Ownership: Validate that target_asset_id belongs to source_id
--      (and is_active = TRUE), and that EVERY asset_id inside impacted_assets
--      ($21) belongs to the exact same source_id.
--   2. Column Ownership:
--      - For DELETE_COLUMN, RENAME_COLUMN, MODIFY_TYPE: validate that
--        target_column_id is non-NULL, active, and belongs to target_asset_id.
--      - For ADD_COLUMN: target_column_id MUST be NULL, and target_column_name
--        must not conflict with an existing active column on target_asset_id.
--   3. Count Consistency: Verify direct_impact_count ($14) equals the count of
--      DIRECT rows (hop_distance = 1) in $21, indirect_impact_count ($15)
--      equals INDIRECT rows (hop_distance >= 2), total_impact_count ($16)
--      equals $14 + $15, and max_traversal_depth ($17) matches MAX(hop_distance).
--   4. Reject Invalid Inputs: Abort immediately and return an error (400/404/422)
--      if any validation fails; NEVER silently skip invalid impacted assets or
--      coerce mismatched source/asset/column IDs.
-- Parameter Mapping:
--   $1  = source_id, $2 = source_name_snapshot, $3 = target_asset_id,
--   $4  = target_schema_name, $5 = target_asset_name, $6 = target_column_id,
--   $7  = target_column_name, $8 = change_type, $9 = change_details (JSONB),
--   $10 = rationale, $11 = proposed_by,
--   $12 = risk_score (0..100), $13 = risk_level ('LOW'|'MEDIUM'|'HIGH'),
--   $14 = direct_impact_count, $15 = indirect_impact_count,
--   $16 = total_impact_count, $17 = max_traversal_depth,
--   $18 = score_breakdown (JSONB), $19 = recommendations (JSONB), $20 = summary,
--   $21 = impacted_assets array (JSONB)
-- Notes     :
--   - Never executes DDL against the target database.
--   - Stores snapshot columns so historical reports stay valid across refreshes.
-- ============================================================================
/*
BEGIN;

WITH ins_change AS (
    INSERT INTO public.proposed_changes (
        source_id,
        source_name_snapshot,
        target_asset_id,
        target_schema_name,
        target_asset_name,
        target_column_id,
        target_column_name,
        change_type,
        change_details,
        rationale,
        proposed_by,
        status
    )
    VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, 'ANALYZED'
    )
    RETURNING change_id, source_id, target_schema_name, target_asset_name, target_column_name, change_type
),
ins_assessment AS (
    INSERT INTO public.risk_assessments (
        change_id,
        risk_score,
        risk_level,
        direct_impact_count,
        indirect_impact_count,
        total_impact_count,
        max_traversal_depth,
        score_breakdown,
        recommendations,
        summary
    )
    SELECT
        ic.change_id,
        $12, $13, $14, $15, $16, $17, $18::jsonb, $19::jsonb, $20
    FROM ins_change ic
    RETURNING assessment_id, change_id, risk_score, risk_level
),
ins_impacts AS (
    -- Insert all direct/indirect impacted assets computed by backend BFS
    INSERT INTO public.impacted_assets (
        assessment_id,
        asset_id,
        asset_schema_name,
        asset_name,
        asset_type_snapshot,
        criticality_snapshot,
        impact_type,
        hop_distance,
        dependency_path,
        impact_reason
    )
    SELECT
        ia_row.assessment_id,
        imp.asset_id,
        imp.asset_schema_name,
        imp.asset_name,
        imp.asset_type_snapshot,
        imp.criticality_snapshot,
        imp.impact_type,
        imp.hop_distance,
        imp.dependency_path,
        imp.impact_reason
    FROM ins_assessment ia_row
    CROSS JOIN jsonb_to_recordset($21::jsonb) AS imp(
        asset_id INTEGER,
        asset_schema_name VARCHAR(120),
        asset_name VARCHAR(120),
        asset_type_snapshot VARCHAR(20),
        criticality_snapshot VARCHAR(10),
        impact_type VARCHAR(10),
        hop_distance INTEGER,
        dependency_path JSONB,
        impact_reason TEXT
    )
    RETURNING impact_id
)
INSERT INTO public.audit_logs (
    source_id, event_type, entity_type, entity_id, actor, action_summary, details
)
SELECT
    ic.source_id,
    'SIMULATION_EXECUTED',
    'PROPOSED_CHANGE',
    ic.change_id,
    $11,
    'Simulated ' || ic.change_type || ' on ' || ic.target_schema_name || '.' || ic.target_asset_name || '.' || ic.target_column_name,
    jsonb_build_object(
        'assessment_id', ia_row.assessment_id,
        'risk_score',    ia_row.risk_score,
        'risk_level',    ia_row.risk_level
    )
FROM ins_change ic
CROSS JOIN ins_assessment ia_row;

COMMIT;
*/


-- ============================================================================
-- EXAMPLE 3: Asset Criticality Update with Append-Only Audit Log (Commented)
-- Target DB : datatrace_db
-- Role      : datatrace_app
-- Params    : $1 = source_id (INTEGER), $2 = asset_id (INTEGER),
--             $3 = new_criticality ('LOW'|'MEDIUM'|'HIGH'), $4 = actor (VARCHAR)
-- Missing or Inactive Asset Handling:
--   - If the asset does not exist, belongs to a different source_id, or has
--     is_active = FALSE, prev_state returns 0 rows, upd_asset updates 0 rows,
--     and audit_logs inserts 0 rows.
--   - The backend should check RETURNING / rowCount === 0, roll back, and
--     return HTTP 404 (asset not found or inactive) without writing an audit log.
-- ============================================================================
/*
BEGIN;

WITH prev_state AS (
    SELECT asset_id, source_id, schema_name, asset_name, criticality AS old_criticality
    FROM public.data_assets
    WHERE source_id = $1
      AND asset_id  = $2
      AND is_active = TRUE
    FOR UPDATE
),
upd_asset AS (
    UPDATE public.data_assets da
    SET criticality = $3,
        updated_at  = NOW()
    FROM prev_state ps
    WHERE da.asset_id  = ps.asset_id
      AND da.source_id = ps.source_id
    RETURNING da.asset_id, da.source_id, da.schema_name, da.asset_name, da.criticality AS new_criticality
)
INSERT INTO public.audit_logs (
    source_id, event_type, entity_type, entity_id, actor, action_summary, details
)
SELECT
    ua.source_id,
    'CRITICALITY_UPDATED',
    'DATA_ASSET',
    ua.asset_id,
    $4,
    'Updated criticality for ' || ua.schema_name || '.' || ua.asset_name ||
        ' from ' || ps.old_criticality || ' to ' || ua.new_criticality,
    jsonb_build_object(
        'old_criticality', ps.old_criticality,
        'new_criticality', ua.new_criticality
    )
FROM upd_asset ua
JOIN prev_state ps ON ps.asset_id = ua.asset_id;

COMMIT;
*/


-- ============================================================================
-- EXAMPLE 4: Complete Transaction Rollback Following Controlled Failure
-- Target DB : datatrace_db
-- Executable: YES (safe self-contained demo; ends with explicit outer ROLLBACK)
-- Purpose   :
--   Demonstrates Atomicity and PL/pgSQL subtransaction vs. outer rollback:
--     - Inside the DO block, the inner BEGIN ... EXCEPTION block creates an
--       automatic PL/pgSQL subtransaction (internal savepoint).
--     - When Step 3 triggers chk_data_assets_criticality ('CRITICAL' is invalid),
--       PL/pgSQL automatically rolls back the inner subtransaction (undoing
--       Steps 1, 2, and 3) and passes control to EXCEPTION.
--     - The script verifies the exact CONSTRAINT_NAME diagnostic and confirms
--       both the temporary source and asset rows are absent, then executes an
--       explicit outer ROLLBACK to end the outer transaction cleanly.
-- ============================================================================
BEGIN;

DO $$
DECLARE
    v_tag             TEXT := '__tx_demo_rb_' || pg_backend_pid()::TEXT || '_';
    v_src_id          INTEGER;
    v_err_msg         TEXT;
    v_constraint_name TEXT;
BEGIN
    IF current_database() IS DISTINCT FROM 'datatrace_db' THEN
        RAISE EXCEPTION '[FAIL] Run database/transactions.sql inside datatrace_db, not %', current_database();
    END IF;

    -- Execute under application role permissions
    SET LOCAL ROLE datatrace_app;

    BEGIN
        -- Valid Step 1: Register temporary source
        INSERT INTO public.data_sources (
            source_name, host, port, database_name, db_username, credential_env_key
        )
        VALUES (
            v_tag || 'src', 'localhost', 5432, 'demo_rb_db', 'datatrace_reader', 'TARGET_DB_PASSWORD'
        )
        RETURNING source_id INTO v_src_id;

        -- Valid Step 2: Insert active asset
        INSERT INTO public.data_assets (
            source_id, schema_name, asset_name, asset_type, criticality
        )
        VALUES (
            v_src_id, 'public', v_tag || 'valid_asset', 'TABLE', 'HIGH'
        );

        -- Controlled Failure Step 3: Violate chk_data_assets_criticality ('CRITICAL' is disallowed)
        INSERT INTO public.data_assets (
            source_id, schema_name, asset_name, asset_type, criticality
        )
        VALUES (
            v_src_id, 'public', v_tag || 'invalid_asset', 'TABLE', 'CRITICAL'
        );

        RAISE EXCEPTION '[FAIL] Expected check_violation did not occur!';
    EXCEPTION
        WHEN check_violation THEN
            GET STACKED DIAGNOSTICS
                v_err_msg         = MESSAGE_TEXT,
                v_constraint_name = CONSTRAINT_NAME;

            IF v_constraint_name IS DISTINCT FROM 'chk_data_assets_criticality' THEN
                RAISE EXCEPTION '[FAIL] Expected constraint chk_data_assets_criticality, got % (%)',
                    v_constraint_name, v_err_msg;
            END IF;

            RAISE NOTICE '[DEMO 4] Caught check_violation on constraint % (%). Automatic PL/pgSQL subtransaction rollback undid Steps 1-3.',
                v_constraint_name, v_err_msg;
    END;

    -- Confirm BOTH the temporary source and asset records are absent
    IF EXISTS (SELECT 1 FROM public.data_sources WHERE source_name = v_tag || 'src') THEN
        RAISE EXCEPTION '[FAIL] Atomicity broken: temporary source row survived failed subtransaction!';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.data_assets
        WHERE source_id = v_src_id
           OR asset_name IN (v_tag || 'valid_asset', v_tag || 'invalid_asset')
    ) THEN
        RAISE EXCEPTION '[FAIL] Atomicity broken: temporary asset row survived failed subtransaction!';
    END IF;

    RAISE NOTICE '[PASS] Demo 4 verified constraint %, absence of source & asset rows after subtransaction rollback, and explicit outer ROLLBACK.',
        v_constraint_name;

    RESET ROLE;
END $$;

ROLLBACK;


-- ============================================================================
-- EXAMPLE 5: SAVEPOINT and ROLLBACK TO SAVEPOINT Demonstration
-- Target DB : datatrace_db
-- Executable: YES (safe self-contained demo; ends with outer ROLLBACK)
-- Purpose   :
--   Demonstrates partial rollback inside an open transaction under datatrace_app:
--     1. Independent current_database() guard before inserting any records.
--     2. SET LOCAL ROLE datatrace_app.
--     3. Insert 1 temporary source and 2 active assets.
--     4. Create SAVEPOINT sp_after_assets.
--     5. Insert 1 experimental MANUAL dependency after the savepoint.
--     6. Assert expected counts before rollback: 1 source, 2 assets, 1 dependency.
--     7. ROLLBACK TO SAVEPOINT sp_after_assets (undoes ONLY the manual edge).
--     8. Assert expected counts after savepoint rollback: 1 source, 2 assets, 0 dependencies.
--     9. Outer ROLLBACK cleans up the entire demonstration.
-- ============================================================================
BEGIN;

-- Step 5.0: Independent database guard before inserting records
DO $$
BEGIN
    IF current_database() IS DISTINCT FROM 'datatrace_db' THEN
        RAISE EXCEPTION '[FAIL] Example 5 must execute inside datatrace_db, current database is %', current_database();
    END IF;
    RAISE NOTICE '[PASS] Demo 5 confirmed execution database is datatrace_db';
END $$;

-- Execute under application role permissions
SET LOCAL ROLE datatrace_app;

-- Step 5.1: Insert 1 temporary source and 2 assets using pg_backend_pid()-scoped names
INSERT INTO public.data_sources (
    source_name, host, port, database_name, db_username, credential_env_key
)
VALUES (
    '__tx_demo_sp_src_' || pg_backend_pid()::TEXT,
    'localhost',
    5432,
    'demo_sp_db',
    'datatrace_reader',
    'TARGET_DB_PASSWORD'
);

INSERT INTO public.data_assets (source_id, schema_name, asset_name, asset_type, criticality)
VALUES
    (
        (SELECT source_id FROM public.data_sources WHERE source_name = '__tx_demo_sp_src_' || pg_backend_pid()::TEXT),
        'public',
        '__tx_demo_asset_a',
        'TABLE',
        'MEDIUM'
    ),
    (
        (SELECT source_id FROM public.data_sources WHERE source_name = '__tx_demo_sp_src_' || pg_backend_pid()::TEXT),
        'public',
        '__tx_demo_asset_b',
        'TABLE',
        'LOW'
    );

-- Step 5.2: Mark a savepoint after core assets are staged
SAVEPOINT sp_after_assets;

-- Step 5.3: Insert an experimental manual dependency AFTER the savepoint
INSERT INTO public.asset_dependencies (
    source_id, upstream_asset_id, downstream_asset_id, dependency_type, confidence_level, description
)
VALUES (
    (SELECT source_id FROM public.data_sources WHERE source_name = '__tx_demo_sp_src_' || pg_backend_pid()::TEXT),
    (
        SELECT asset_id FROM public.data_assets
        WHERE source_id = (SELECT source_id FROM public.data_sources WHERE source_name = '__tx_demo_sp_src_' || pg_backend_pid()::TEXT)
          AND asset_name = '__tx_demo_asset_a'
    ),
    (
        SELECT asset_id FROM public.data_assets
        WHERE source_id = (SELECT source_id FROM public.data_sources WHERE source_name = '__tx_demo_sp_src_' || pg_backend_pid()::TEXT)
          AND asset_name = '__tx_demo_asset_b'
    ),
    'MANUAL',
    'DECLARED',
    'Experimental edge to be rolled back via SAVEPOINT'
);

-- Step 5.4: Automated NULL-safe assertions BEFORE rolling back to savepoint
DO $$
DECLARE
    v_src_name   TEXT := '__tx_demo_sp_src_' || pg_backend_pid()::TEXT;
    v_src_count  INTEGER;
    v_ast_count  INTEGER;
    v_dep_count  INTEGER;
BEGIN
    IF current_user IS DISTINCT FROM 'datatrace_app' THEN
        RAISE EXCEPTION '[FAIL] Demo 5 expected current_user = datatrace_app, got %', current_user;
    END IF;

    SELECT COUNT(*) INTO v_src_count
    FROM public.data_sources
    WHERE source_name = v_src_name;

    SELECT COUNT(*) INTO v_ast_count
    FROM public.data_assets da
    JOIN public.data_sources ds ON ds.source_id = da.source_id
    WHERE ds.source_name = v_src_name;

    SELECT COUNT(*) INTO v_dep_count
    FROM public.asset_dependencies ad
    JOIN public.data_sources ds ON ds.source_id = ad.source_id
    WHERE ds.source_name = v_src_name;

    IF v_src_count IS DISTINCT FROM 1
       OR v_ast_count IS DISTINCT FROM 2
       OR v_dep_count IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION '[FAIL] Demo 5 before SAVEPOINT rollback mismatch: sources=%, assets=%, deps=%',
            v_src_count, v_ast_count, v_dep_count;
    END IF;

    RAISE NOTICE '[PASS] Demo 5 before ROLLBACK TO SAVEPOINT (as datatrace_app): sources=1, assets=2, deps=1';
END $$;

-- Step 5.5: Roll back ONLY to sp_after_assets (keeps source & 2 assets intact!)
ROLLBACK TO SAVEPOINT sp_after_assets;
RELEASE SAVEPOINT sp_after_assets;

-- Step 5.6: Automated NULL-safe assertions AFTER ROLLBACK TO SAVEPOINT
DO $$
DECLARE
    v_src_name   TEXT := '__tx_demo_sp_src_' || pg_backend_pid()::TEXT;
    v_src_count  INTEGER;
    v_ast_count  INTEGER;
    v_dep_count  INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_src_count
    FROM public.data_sources
    WHERE source_name = v_src_name;

    SELECT COUNT(*) INTO v_ast_count
    FROM public.data_assets da
    JOIN public.data_sources ds ON ds.source_id = da.source_id
    WHERE ds.source_name = v_src_name;

    SELECT COUNT(*) INTO v_dep_count
    FROM public.asset_dependencies ad
    JOIN public.data_sources ds ON ds.source_id = ad.source_id
    WHERE ds.source_name = v_src_name;

    IF v_src_count IS DISTINCT FROM 1
       OR v_ast_count IS DISTINCT FROM 2
       OR v_dep_count IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION '[FAIL] Demo 5 after SAVEPOINT rollback mismatch: sources=%, assets=%, deps=%',
            v_src_count, v_ast_count, v_dep_count;
    END IF;

    RAISE NOTICE '[PASS] Demo 5 after ROLLBACK TO SAVEPOINT: sources=1, assets=2, deps=0 (outer ROLLBACK follows)';
END $$;

RESET ROLE;

-- Step 5.7: Explicit outer ROLLBACK cleans up the entire demonstration
ROLLBACK;
