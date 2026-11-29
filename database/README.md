# DataTrace AI — Database Setup & Integration Guide

This guide explains how to set up, verify, and connect both PostgreSQL databases (`datatrace_db` and `ecommerce_db`) for DataTrace AI using **pgAdmin 4** on Windows 11.

For the complete schema reference, risk scoring formula, JSONB contracts, and ER diagrams, see [DATABASE_SPEC.md](../DATABASE_SPEC.md).

---

## 1. Prerequisites

- **PostgreSQL 19.0** (compatible with PostgreSQL 15+) installed and running on `localhost:5432`
- **pgAdmin 4** connected to your local PostgreSQL server as your admin user (e.g., `postgres`)
- **Node.js** (for teammates running the backend with the `pg` package)

---

## 2. Step 1: Create Both Databases (For Teammates)

If `datatrace_db` and `ecommerce_db` have not been created yet on your machine:

1. Open **pgAdmin 4** → expand **Servers** → expand your PostgreSQL server.
2. Right-click **Databases** → **Query Tool** (or connect to the `postgres` database and open **Query Tool**).
3. Run these two statements **one at a time** (`CREATE DATABASE` cannot run inside a multi-statement transaction block):

```sql
CREATE DATABASE datatrace_db;
```

```sql
CREATE DATABASE ecommerce_db;
```

4. Right-click **Databases** → **Refresh** to confirm both databases appear.

> If you already created `datatrace_db` and `ecommerce_db`, skip directly to Step 2.

---

## 3. Exact SQL Execution Order

Always run the scripts in this exact order so databases, roles, tables, functions, triggers, and views are created and granted permissions cleanly:

| Order | Script File | Target Database in pgAdmin | Run As | Purpose |
| :---: | :--- | :--- | :--- | :--- |
| **1** | [schema.sql](schema.sql) | `datatrace_db` | PostgreSQL admin | Creates the 8 internal application tables and 13 indexes |
| **2** | [demo_company.sql](demo_company.sql) | `ecommerce_db` | PostgreSQL admin | Creates the 7 e-commerce tables, 7 FK indexes, and 1 reporting view |
| **3** | [sample_data.sql](sample_data.sql) | `ecommerce_db` | PostgreSQL admin | Seeds 126 fictional sample records idempotently |
| **4** | [roles.sql](roles.sql) (Section 1) | `postgres` | PostgreSQL admin | Creates non-superuser roles `datatrace_app` and `datatrace_reader` |
| **5** | Local password commands | `postgres` | PostgreSQL admin | Sets passwords locally for `datatrace_app` and `datatrace_reader` |
| **6** | [roles.sql](roles.sql) (Section 2) | `datatrace_db` | PostgreSQL admin | Locks down `PUBLIC`, grants `datatrace_app` read/write (append-only `audit_logs`) |
| **7** | [roles.sql](roles.sql) (Section 3) | `ecommerce_db` | PostgreSQL admin | Locks down `PUBLIC` and grants `datatrace_reader` read-only access |
| **8** | [discovery_queries.sql](discovery_queries.sql) | `ecommerce_db` | `datatrace_reader` (or admin) | Verifies schema, column, PK, FK, and view discovery queries |
| **9** | [functions.sql](functions.sql) | `datatrace_db` | PostgreSQL admin | Installs 4 `STABLE SECURITY INVOKER` functions (`EXECUTE` granted to `datatrace_app`) |
| **10** | [triggers.sql](triggers.sql) | `datatrace_db` | PostgreSQL admin | Verifies `datatrace_db` and installs 5 trigger functions and 11 integrity triggers |
| **11** | [views.sql](views.sql) | `datatrace_db` | PostgreSQL admin | Verifies `datatrace_db` and installs 7 `security_invoker=true` views (`SELECT`-only for `datatrace_app`) |

> **Critical Re-Run Warning (`roles.sql` vs. `views.sql`)**: Section 2 of [roles.sql](roles.sql) runs `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO datatrace_app;` (in PostgreSQL, `ALL TABLES` includes views). If you ever re-run Section 2 of `roles.sql` **after** installing [views.sql](views.sql), write privileges are re-granted onto the views — you **must re-run [views.sql](views.sql) immediately afterward** to restore `SELECT`-only view permissions for `datatrace_app`.

---

## 4. How to Run a Script in pgAdmin 4 Query Tool

1. In pgAdmin's left **Object Explorer**, click the exact **target database** (for example, `datatrace_db` or `ecommerce_db`).
2. Click **Tools** → **Query Tool** (or right-click the database → **Query Tool**).
3. Verify the connection bar at the top of the Query Tool tab displays the right database name (e.g., `datatrace_db/postgres@PostgreSQL`).
4. Click the **Open File** folder icon in the Query Tool toolbar and select the `.sql` file from the repository's `database/` directory.
5. Click **Execute Script** (▶ icon or `F5`).
   - **Important for `roles.sql`**: Do **not** run all sections of `roles.sql` in one tab! Highlight only the section matching your active database tab (Section 1 in `postgres`, Section 2 in `datatrace_db`, Section 3 in `ecommerce_db`), then click **Execute** (`F5`).

---

## 5. Configuring Role Passwords Securely

Real passwords are **never** hardcoded in Git-tracked SQL files.

After running **Section 1** of [roles.sql](roles.sql) as PostgreSQL admin, open a Query Tool tab on `postgres`, paste the following, replace the placeholder passwords with strong local passwords of your choice, and run:

```sql
ALTER ROLE datatrace_app WITH PASSWORD 'your_strong_local_app_password';
ALTER ROLE datatrace_reader WITH PASSWORD 'your_strong_local_reader_password';
```

Do **not** save your real passwords inside `roles.sql` or `backend/.env.example`. Store them only in `backend/.env` (which is ignored by `.gitignore`).

---

## 6. Verification Steps

### 6.1 Verify `datatrace_db` Tables & Constraints

Open a Query Tool tab on `datatrace_db` and run:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
```

Expected 8 tables:
`asset_columns`, `asset_dependencies`, `audit_logs`, `data_assets`, `data_sources`, `impacted_assets`, `proposed_changes`, `risk_assessments`.

### 6.2 Verify `ecommerce_db` Tables, View, and Sample Data Counts

Open a Query Tool tab on `ecommerce_db` and run:

```sql
SELECT 'customers' AS table_name, COUNT(*) AS row_count FROM public.customers
UNION ALL SELECT 'categories',  COUNT(*) FROM public.categories
UNION ALL SELECT 'products',    COUNT(*) FROM public.products
UNION ALL SELECT 'orders',      COUNT(*) FROM public.orders
UNION ALL SELECT 'order_items', COUNT(*) FROM public.order_items
UNION ALL SELECT 'payments',    COUNT(*) FROM public.payments
UNION ALL SELECT 'shipments',   COUNT(*) FROM public.shipments
UNION ALL SELECT 'order_fulfillment_summary (view)', COUNT(*) FROM public.order_fulfillment_summary;
```

Expected row counts:
- `customers`: `10`
- `categories`: `5`
- `products`: `15`
- `orders`: `20`
- `order_items`: `40`
- `payments`: `20`
- `shipments`: `16`
- `order_fulfillment_summary`: `20`

### 6.3 Verify Role Permissions (Read/Write, Append-Only Audit Logs, Read-Only Target)

1. Run **Section 4A** of [roles.sql](roles.sql) to confirm `rolsuper = false`, `rolcreatedb = false`, `rolcreaterole = false` for both roles.
2. Run **Section 4B** in `datatrace_db` to confirm:
   - `datatrace_app` has `SELECT/INSERT/UPDATE/DELETE` on the 7 core tables (`data_sources`, `data_assets`, `asset_columns`, `asset_dependencies`, `proposed_changes`, `risk_assessments`, `impacted_assets`).
   - `datatrace_app` has **append-only** `SELECT/INSERT` on `audit_logs` (`app_update = false`, `app_delete = false`, `app_truncate = false`).
   - `CREATE = false` on schema `public`, `reader_can_connect = false`, and `tableowner` is your admin role.
3. Run **Section 4C** in `ecommerce_db` to confirm `datatrace_reader` has `SELECT = true` on all 7 tables and 1 view, `INSERT/UPDATE/DELETE = false`, `CREATE = false` on schema `public`, `app_can_connect = false`, and `owner_role` is your admin role (not `datatrace_reader`).

#### Optional Live Negative Tests in pgAdmin

- **Target Read-Only Test** (connected to `ecommerce_db` as `datatrace_reader`):
  - `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';` → **Succeeds**
  - `DELETE FROM public.customers WHERE customer_code = 'CUST-1001';` → **Fails** with `ERROR: permission denied for table customers`
  - `CREATE TABLE public.test_fail (id INT);` → **Fails** with `ERROR: permission denied for schema public`
- **Append-Only Audit Log Test** (connected to `datatrace_db` as `datatrace_app`):
  - `UPDATE public.audit_logs SET action_summary = 'tamper' WHERE log_id = 1;` → **Fails** with `ERROR: permission denied for table audit_logs`
  - `DELETE FROM public.audit_logs WHERE log_id = 1;` → **Fails** with `ERROR: permission denied for table audit_logs`

### 6.4 Advanced SQL Modules & Automated Database Testing

All five Phase 2 SQL modules in `database/` target `datatrace_db` (within the original PostgreSQL-only architecture):

| Module | Contents | Purpose |
| :--- | :--- | :--- |
| [functions.sql](functions.sql) | **4 functions** | `get_source_summary`, `get_asset_dependencies`, `get_downstream_assets` (cycle-safe BFS), `get_risk_summary` (`STABLE SECURITY INVOKER`) |
| [joins.sql](joins.sql) | **8 reporting queries** | `INNER`, `LEFT`, `RIGHT`, `FULL OUTER`, `SELF`, Multi-Table, `GROUP BY`, and Aggregation joins |
| [transactions.sql](transactions.sql) | **5 transaction patterns** | Node.js `pg` guidance + 3 commented production templates (`Examples 1–3`) + 2 executable rollback/savepoint demos (`Examples 4–5`) |
| [triggers.sql](triggers.sql) | **5 trigger functions, 11 triggers** | `updated_at` maintenance, trigger-level append-only `audit_logs`, simulation/impact integrity checks, and ownership immutability |
| [views.sql](views.sql) | **7 reporting views** | `v_source_overview`, `v_asset_catalog`, `v_data_lineage`, `v_simulation_history`, `v_impact_details`, `v_risk_dashboard`, `v_audit_history` (`security_invoker=true`, credential-safe) |

#### Automated Testing Procedure (`datatrace_db`)

1. Ensure [schema.sql](schema.sql), [roles.sql](roles.sql) (Sections 1–2), [functions.sql](functions.sql), [triggers.sql](triggers.sql), and [views.sql](views.sql) are installed in `datatrace_db`.
2. Open a pgAdmin 4 **Query Tool** tab connected to **`datatrace_db`** as your **PostgreSQL admin** user (test scripts include a `current_database() = 'datatrace_db'` safety guard and switch to `datatrace_app` internally via `SET LOCAL ROLE datatrace_app` where needed).
3. Execute each automated suite in order (`F5`) and inspect the **Messages** tab for `[PASS]` notices:
   - [test_functions.sql](test_functions.sql) → **17/17 `[PASS]`** (`160 ms`)
   - [test_joins.sql](test_joins.sql) → **11/11 `[PASS]`** (`134 ms`)
   - [transactions.sql](transactions.sql) (Examples 4–5) → **4/4 `[PASS]`** (`99 ms`)
   - [test_triggers.sql](test_triggers.sql) → **10/10 `[PASS]`** (`163 ms`)
   - [test_views.sql](test_views.sql) → **11/11 `[PASS]`** (`211 ms`)
4. **Total Verified Result**: **53/53 `[PASS]` notices in 767 ms** (documented in [TEST_RESULTS.md](TEST_RESULTS.md)).
5. **Zero-Cleanup Guarantee & Identity Sequences**: Every automated suite executes inside `BEGIN ... ROLLBACK`, leaving **0 permanent rows** across all 8 internal tables after execution. Because PostgreSQL `GENERATED ALWAYS AS IDENTITY` sequences do not roll back with transactions, sequence numbers still advance across test runs (this is normal PostgreSQL behavior).

#### Completed vs. Pending Scope

- **Completed (Standalone Database Layer)**: Phase 1 schemas, seed data, least-privilege role setup, catalog discovery script run (`116 ms`), and all Phase 2 SQL modules (`functions.sql`, `joins.sql`, `transactions.sql`, `triggers.sql`, `views.sql`) with automated database verification (**53/53 `[PASS]`**).
- **Pending Verification**:
  - Node.js + Express (`pg`) backend integration (`../API_CONTRACT.md` and `../backend/.env.example` are still pending).
  - Individual discovery query result-set validation beyond the full [discovery_queries.sql](discovery_queries.sql) run.
  - Live runtime execution of the commented production transaction templates (`Examples 1–3` in [transactions.sql](transactions.sql)).
  - Full end-to-end testing (React + Express + PostgreSQL).

---

## 7. Connecting the Node.js + Express Backend (`pg`)

> **Teammate Coordination Note**: [../API_CONTRACT.md](../API_CONTRACT.md) and [../backend/.env.example](../backend/.env.example) are currently placeholder files. Coordinate with the backend teammate to populate those files once integration begins.

The backend teammate should create `backend/.env` (never commit `backend/.env`) with these exact environment variable names:

```env
# Internal application database (datatrace_db - read/write app role)
APP_DB_HOST=localhost
APP_DB_PORT=5432
APP_DB_NAME=datatrace_db
APP_DB_USER=datatrace_app
APP_DB_PASSWORD=your_strong_local_app_password

# Default target database credentials (ecommerce_db - read-only role)
TARGET_DB_HOST=localhost
TARGET_DB_PORT=5432
TARGET_DB_NAME=ecommerce_db
TARGET_DB_USER=datatrace_reader
TARGET_DB_PASSWORD=your_strong_local_reader_password
```

### Recommended Integration Rules for Backend (`pg`)

1. **Separate Internal R/W & Target R/O Pools**: Create `appPool` connecting to `datatrace_db` as `datatrace_app` (controlled R/W + append-only `audit_logs` + `SELECT`-only views) and dynamic **PostgreSQL-only** target pools (`db_engine = 'POSTGRESQL'`, e.g., `ecommerce_db`) using `data_sources` metadata and read-only credentials (`datatrace_reader`).
2. **Allowlist `credential_env_key` & Hide Secrets**: Resolve `data_sources.credential_env_key` **only** against an explicit allowlist of approved target DB password keys (e.g., `const ALLOWED_CREDENTIAL_ENV_KEYS = new Set(['TARGET_DB_PASSWORD']);`), never arbitrary `process.env[key]` lookups. Never expose passwords, connection strings, `db_username`, or `credential_env_key` in API responses, error payloads, or logs (reporting views also exclude credential columns).
3. **Parameterized SQL Queries**: Always pass parameters via `$1`, `$2`, ... bind placeholders as shown in Query 9 of [discovery_queries.sql](discovery_queries.sql) — never concatenate user inputs into SQL.
4. **Single Checked-Out Client Per Transaction**: Wrap discovery syncs, simulation persistence, and criticality updates in `BEGIN ... COMMIT` / `ROLLBACK` on a single dedicated client (`const client = await appPool.connect()`) released in `finally` (see [transactions.sql](transactions.sql)). During discovery sync, deactivate only missing `FOREIGN_KEY` / `VIEW_REFERENCE` edges—never `MANUAL` dependencies.
5. **Trigger-Enforced Integrity Rules**:
   - New `proposed_changes` inserts require a valid `source_id`, a non-`NULL` active same-source `target_asset_id`, `target_column_id = NULL` for `ADD_COLUMN` (with non-empty `target_column_name`), and a valid active matching `target_column_id` for `DELETE_COLUMN`, `RENAME_COLUMN`, and `MODIFY_TYPE`.
   - New `impacted_assets` inserts require a valid, active, same-source `asset_id`.
   - `audit_logs` is strictly append-only (`SELECT` / `INSERT`), and parent ownership references (`data_assets.source_id`, `asset_columns.asset_id`, `risk_assessments.change_id`, and simulation/impact references) cannot be reassigned after creation.
6. **No Target DDL & Risk Constants**: Simulations run purely against `datatrace_db` metadata (never execute DDL against `ecommerce_db` or registered targets). Use `risk_level`: `LOW` (`< 40`), `MEDIUM` (`40..69`), `HIGH` (`>= 70`); see [DATABASE_SPEC.md](../DATABASE_SPEC.md#8-risk-scoring-algorithm--simulation-storage-design) for the risk scoring formula and JSONB schemas (`column_mappings`, `change_details`, `score_breakdown`, `recommendations`, `dependency_path`, `details`).

---

## 8. Viva Quick-Reference Talking Points

- **Why two databases?** Isolates DataTrace AI's internal metadata and simulation history (`datatrace_db`) from the analyzed production-like target (`ecommerce_db`).
- **Why two roles + append-only `audit_logs`?** Principle of least privilege: `datatrace_reader` has strictly `SELECT` on `ecommerce_db`; `datatrace_app` has DML on `datatrace_db` and can only `SELECT`/`INSERT` (never alter or delete) `audit_logs`.
- **Why `INTEGER GENERATED ALWAYS AS IDENTITY`?** SQL standard identity columns avoid legacy `SERIAL` pitfalls and return native JS numbers in Node.js `pg`.
- **How are cross-source dependency bugs prevented?** Composite foreign keys `(source_id, upstream_asset_id)` and `(source_id, downstream_asset_id)` referencing `data_assets(source_id, asset_id)` guarantee both endpoints belong to the same data source.
- **How is simulation history preserved on refresh?** Dropped or renamed target assets are soft-deactivated (`is_active = FALSE`), `MANUAL` edges are untouched, and historical tables store snapshot columns alongside `ON DELETE SET NULL` foreign keys.
