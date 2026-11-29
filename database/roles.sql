-- ============================================================================
-- DataTrace AI - Database Roles and Least-Privilege Permissions
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Tooling       : pgAdmin 4 Query Tool (NO psql-specific commands used)
--
-- IMPORTANT EXECUTION INSTRUCTIONS FOR pgAdmin 4:
--   Because pgAdmin Query Tool connects to ONE database per tab, execute ONLY
--   the section matching your active database connection:
--     1) SECTION 1: Run connected to 'postgres' (or any DB) as admin.
--     2) SECTION 2: Open a Query Tool tab on 'datatrace_db' as admin and run.
--     3) SECTION 3: Open a Query Tool tab on 'ecommerce_db' as admin and run.
--     4) SECTION 4: Run the verification queries in the indicated databases.
--
-- Prerequisite:
--   Run database/schema.sql on datatrace_db AND database/demo_company.sql on
--   ecommerce_db BEFORE running Sections 2 and 3 so that all existing tables,
--   views, and identity sequences are present when GRANT ... ALL TABLES runs.
-- ============================================================================


-- ============================================================================
-- SECTION 1: Create Non-Superuser Application & Reader Roles
-- Connect to : postgres (as PostgreSQL admin / superuser)
-- ============================================================================

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'datatrace_app') THEN
        CREATE ROLE datatrace_app WITH
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOREPLICATION
            NOINHERIT;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'datatrace_reader') THEN
        CREATE ROLE datatrace_reader WITH
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOREPLICATION
            NOINHERIT;
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- Local Password Configuration (DO NOT commit real passwords to Git!)
-- Replace the placeholders below locally in pgAdmin Query Tool and run once,
-- then store the same values in backend/.env (which is gitignored).
-- ----------------------------------------------------------------------------
-- ALTER ROLE datatrace_app    WITH PASSWORD 'REPLACE_WITH_LOCAL_APP_PASSWORD';
-- ALTER ROLE datatrace_reader WITH PASSWORD 'REPLACE_WITH_LOCAL_READER_PASSWORD';


-- ============================================================================
-- SECTION 2: Lock Down PUBLIC & Grant App Privileges on datatrace_db
-- Connect to : datatrace_db (as PostgreSQL admin / database owner)
-- ============================================================================

BEGIN;

-- Review and revoke default PUBLIC access so unapproved roles cannot connect
-- or use objects inside datatrace_db.
REVOKE ALL ON DATABASE datatrace_db FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

-- Allow datatrace_app to connect and resolve objects in schema public,
-- WITHOUT granting CREATE on schema public (prevents runtime DDL).
GRANT CONNECT ON DATABASE datatrace_db TO datatrace_app;
GRANT USAGE ON SCHEMA public TO datatrace_app;

-- Controlled read/write access on application tables (datatrace_app does NOT own them).
GRANT SELECT, INSERT, UPDATE, DELETE
    ON ALL TABLES IN SCHEMA public
    TO datatrace_app;

-- Make audit_logs strictly append-only for datatrace_app (SELECT + INSERT only).
REVOKE UPDATE, DELETE, TRUNCATE
    ON TABLE public.audit_logs
    FROM datatrace_app;

-- Required so INSERT statements on GENERATED ALWAYS AS IDENTITY columns succeed.
GRANT USAGE, SELECT
    ON ALL SEQUENCES IN SCHEMA public
    TO datatrace_app;

-- Ensure any future tables/sequences created by the admin in public also grant
-- these privileges automatically to datatrace_app.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO datatrace_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO datatrace_app;

-- Explicitly ensure datatrace_reader has zero access to datatrace_db.
REVOKE ALL ON DATABASE datatrace_db FROM datatrace_reader;

COMMIT;


-- ============================================================================
-- SECTION 3: Lock Down PUBLIC & Grant Read-Only Access on ecommerce_db
-- Connect to : ecommerce_db (as PostgreSQL admin / database owner)
-- ============================================================================

BEGIN;

-- Review and revoke default PUBLIC access on the target database and schema.
REVOKE ALL ON DATABASE ecommerce_db FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

-- Allow datatrace_reader to connect and resolve objects in schema public,
-- WITHOUT granting CREATE on schema public (blocks CREATE TABLE/VIEW/FUNCTION).
GRANT CONNECT ON DATABASE ecommerce_db TO datatrace_reader;
GRANT USAGE ON SCHEMA public TO datatrace_reader;

-- Grant strictly SELECT on all existing tables and views in public.
-- Note: In PostgreSQL, GRANT SELECT ON ALL TABLES covers both tables and views,
-- and enables information_schema constraint/column views to return target metadata.
GRANT SELECT
    ON ALL TABLES IN SCHEMA public
    TO datatrace_reader;

-- Automatically grant SELECT on any future tables or views added by the admin.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO datatrace_reader;

-- Explicitly ensure no write, DDL, or sequence-modification privileges exist.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
    ON ALL TABLES IN SCHEMA public
    FROM datatrace_reader;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM datatrace_reader;

-- Explicitly ensure datatrace_app cannot connect to ecommerce_db directly
-- as an application owner role (cross-database isolation).
REVOKE ALL ON DATABASE ecommerce_db FROM datatrace_app;

COMMIT;


-- ============================================================================
-- SECTION 4: Permission & Ownership Verification Queries
-- Run these read-only checks in pgAdmin Query Tool to verify security posture.
-- ============================================================================

-- 4A. Verify role flags (Run in ANY database):
-- Expected: rolsuper = false, rolcreatedb = false, rolcreaterole = false, rolcanlogin = true
SELECT
    rolname,
    rolsuper,
    rolcreatedb,
    rolcreaterole,
    rolcanlogin,
    rolreplication,
    rolinherit
FROM pg_catalog.pg_roles
WHERE rolname IN ('datatrace_app', 'datatrace_reader')
ORDER BY rolname;

-- 4B. Verify datatrace_db privileges & non-ownership (Run in datatrace_db):
-- Expected:
--   - datatrace_app has CONNECT, USAGE, and CREATE = false on schema public.
--   - datatrace_app has SELECT/INSERT/UPDATE/DELETE on 7 tables, and strictly
--     append-only SELECT/INSERT (update = false, delete = false, truncate = false)
--     on audit_logs.
--   - datatrace_app is NOT the tableowner of any table.
SELECT
    has_database_privilege('datatrace_app', 'datatrace_db', 'CONNECT')    AS app_can_connect,
    has_database_privilege('datatrace_reader', 'datatrace_db', 'CONNECT') AS reader_can_connect,
    has_schema_privilege('datatrace_app', 'public', 'USAGE')              AS app_schema_usage,
    has_schema_privilege('datatrace_app', 'public', 'CREATE')             AS app_schema_create;

SELECT
    schemaname,
    tablename,
    tableowner,
    has_table_privilege('datatrace_app', schemaname || '.' || tablename, 'SELECT')   AS app_select,
    has_table_privilege('datatrace_app', schemaname || '.' || tablename, 'INSERT')   AS app_insert,
    has_table_privilege('datatrace_app', schemaname || '.' || tablename, 'UPDATE')   AS app_update,
    has_table_privilege('datatrace_app', schemaname || '.' || tablename, 'DELETE')   AS app_delete,
    has_table_privilege('datatrace_app', schemaname || '.' || tablename, 'TRUNCATE') AS app_truncate
FROM pg_catalog.pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- Optional Manual Negative Test for append-only audit_logs
-- (Run ONLY when connected to datatrace_db AS datatrace_app):
-- Both statements below MUST fail with: ERROR: permission denied for table audit_logs
--   UPDATE public.audit_logs SET action_summary = 'tamper' WHERE log_id = 1;
--   DELETE FROM public.audit_logs WHERE log_id = 1;

-- 4C. Verify ecommerce_db read-only privileges & non-ownership (Run in ecommerce_db):
-- Expected: reader_select = true, all write privileges = false,
--           reader_schema_create = false, tableowner != 'datatrace_reader'.
SELECT
    has_database_privilege('datatrace_reader', 'ecommerce_db', 'CONNECT') AS reader_can_connect,
    has_database_privilege('datatrace_app', 'ecommerce_db', 'CONNECT')    AS app_can_connect,
    has_schema_privilege('datatrace_reader', 'public', 'USAGE')           AS reader_schema_usage,
    has_schema_privilege('datatrace_reader', 'public', 'CREATE')          AS reader_schema_create;

SELECT
    c.relname AS asset_name,
    CASE c.relkind WHEN 'r' THEN 'TABLE' WHEN 'v' THEN 'VIEW' ELSE c.relkind::text END AS asset_type,
    pg_catalog.pg_get_userbyid(c.relowner) AS owner_role,
    has_table_privilege('datatrace_reader', c.oid, 'SELECT') AS reader_select,
    has_table_privilege('datatrace_reader', c.oid, 'INSERT') AS reader_insert,
    has_table_privilege('datatrace_reader', c.oid, 'UPDATE') AS reader_update,
    has_table_privilege('datatrace_reader', c.oid, 'DELETE') AS reader_delete
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'v')
ORDER BY asset_type, asset_name;

-- 4D. Optional Manual Negative Test (Run ONLY when connected to ecommerce_db AS datatrace_reader):
-- Both statements below MUST fail with: ERROR: permission denied
--   DELETE FROM public.customers WHERE customer_code = 'CUST-1001';
--   CREATE TABLE public.unauthorized_test (id INT);
