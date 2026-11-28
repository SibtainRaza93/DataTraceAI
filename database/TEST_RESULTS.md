# DataTrace AI — PostgreSQL Manual Test Results

This document records the manual PostgreSQL 19.0 / pgAdmin 4 verification results for the DataTrace AI database layer.

- **Environment**: Windows 11, PostgreSQL 19.0 (`localhost:5432`), pgAdmin 4 Query Tool
- **Databases Tested**: `datatrace_db` (internal application metadata) and `ecommerce_db` (fictional target database)
- **Roles Tested**: `datatrace_app` (controlled read/write with append-only `audit_logs`) and `datatrace_reader` (read-only target inspection)
- **Related Docs**: [README.md](README.md) | [DATABASE_SPEC.md](../DATABASE_SPEC.md)

---

## 1. Completed & Passed Manual Tests

| Test ID | Category | Test Case | Expected Result | Observed Result | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **T-01** | Schema Setup | Internal `datatrace_db` schema initialization ([schema.sql](schema.sql)) | Creates 8 internal application tables | `datatrace_db` created with 8 tables | **PASS** |
| **T-02** | Schema Setup | Target `ecommerce_db` schema initialization ([demo_company.sql](demo_company.sql)) | Creates 7 tables and 1 reporting view | `ecommerce_db` created with 7 tables and 1 view | **PASS** |
| **T-03** | Seed Data | Sample data insertion ([sample_data.sql](sample_data.sql)) | Inserts 126 fictional records across 7 tables | 126 records inserted without constraint errors | **PASS** |
| **T-04** | Seed Data | Sample data script idempotency | Re-running `sample_data.sql` succeeds without duplicates | Script re-executed cleanly without duplicate rows or errors | **PASS** |
| **T-05** | Security & Roles | Database-level and table-level role permissions ([roles.sql](roles.sql)) | `PUBLIC` revoked; least-privilege grants applied to `datatrace_app` and `datatrace_reader` | Verified database-level and table-level role permissions | **PASS** |
| **T-06** | Security & Roles | `datatrace_reader` authentication | `datatrace_reader` connects to `ecommerce_db` using local password | Authentication succeeded | **PASS** |
| **T-07** | Negative Security | Reader `DELETE` restriction on `public.customers` (`ecommerce_db` as `datatrace_reader`) | `DELETE` rejected with insufficient privilege error | Rejected with SQL state `42501` | **PASS** |
| **T-08** | Negative Security | Audit log `DELETE` restriction (`datatrace_db` as `datatrace_app`) | `DELETE` on `public.audit_logs` rejected (append-only) | Rejected with SQL state `42501` | **PASS** |
| **T-09** | Metadata Discovery | Asset discovery using `datatrace_reader` | Discovers all 7 tables and 1 view in `ecommerce_db` | Discovered 7 tables and 1 view | **PASS** |
| **T-10** | Metadata Discovery | Foreign key relationship discovery | Discovers all 7 foreign key relationships in `ecommerce_db` | Discovered 7 foreign key relationships | **PASS** |
| **T-11** | Metadata Discovery | View dependency discovery (`pg_depend` + `pg_rewrite`) | Discovers 4 upstream tables referenced by `order_fulfillment_summary` | Returned 4 upstream tables | **PASS** |
| **T-12** | Metadata Discovery | Full execution of [discovery_queries.sql](discovery_queries.sql) as `datatrace_reader` | Executes cleanly with metadata-only access | Completed in **116 ms** with no reported errors | **PASS** |
| **T-13** | Metadata Discovery | Individual execution of the 8 discovery queries ([discovery_queries.sql](discovery_queries.sql)) on `ecommerce_db` as `datatrace_reader` | All 8 queries execute cleanly and return expected metadata | Database developer confirmed all 8 discovery queries executed successfully; Query 1 returned the expected `public` schema; full result-set correctness for Queries 2–8 has not been independently verified | **PARTIAL PASS** |

---

## 2. Pending Tests (Not Yet Performed)

The five Phase 2 SQL modules ([functions.sql](functions.sql), [joins.sql](joins.sql), [transactions.sql](transactions.sql), [triggers.sql](triggers.sql), and [views.sql](views.sql)) are implemented and standalone runtime-tested (**53/53 `[PASS]` notices** documented in the Phase 2 sections below). The following items remain pending (full verification has not yet been completed):

| Item | Scope | Current Status | Notes / Dependencies |
| :--- | :--- | :---: | :--- |
| **Discovery query result-set validation (Queries 2–8)** | Independent verification of complete result sets for the remaining discovery queries in [discovery_queries.sql](discovery_queries.sql) beyond Query 1 (e.g., column types/nullability/defaults, primary keys, single vs. composite unique constraints, composite FK column mapping order) | **PENDING** | All 8 queries executed cleanly on `ecommerce_db` as `datatrace_reader` (database developer confirmed) and Query 1 returned `public`; full result-set correctness for the remaining queries has not been independently verified |
| **Backend integration** | Connecting Node.js + Express (`pg` dual-pool setup) to `datatrace_db` and `ecommerce_db`, parameterizing discovery queries, and persisting discovery/simulation records | **PENDING** | Blocked on backend implementation, [backend/.env.example](../backend/.env.example), and [API_CONTRACT.md](../API_CONTRACT.md) |
| **Production transaction templates (Examples 1–3)** | Live runtime verification of the three commented production transaction patterns in [transactions.sql](transactions.sql) (`Example 1`: atomic discovery sync, `Example 2`: atomic simulation persistence, `Example 3`: asset criticality update + audit log) | **PENDING** | Rolled-back transaction safety demos (`Examples 4–5`) passed (4/4 `[PASS]`); live execution of Templates 1–3 awaits backend integration |
| **End-to-end testing** | Full user workflows across React frontend, Express API, and PostgreSQL (`source registration` → `schema discovery` → `lineage graph` → `impact simulation` → `reports`) | **PENDING** | Requires integrated backend and frontend |

---

## Phase 2 — SQL Functions Testing

Runtime verification for the Phase 2 SQL functions in `datatrace_db`:

- **Implementation File**: [functions.sql](functions.sql) (`get_source_summary`, `get_asset_dependencies`, `get_downstream_assets`, `get_risk_summary`)
- **Automated Test Suite**: [test_functions.sql](test_functions.sql)
- **Database Tested**: `datatrace_db` (PostgreSQL 19.0 via pgAdmin 4 Query Tool)

### Verified Results

| Check / Test Case | Observed Result | Status |
| :--- | :--- | :---: |
| **Function installation** | All four SQL functions successfully installed in `datatrace_db` | **PASS** |
| **Security & volatility metadata** | All four functions configured with `SECURITY INVOKER` and `STABLE` | **PASS** |
| **Function permissions** | `datatrace_app` has `EXECUTE` permission; `PUBLIC` does not have `EXECUTE` permission | **PASS** |
| **Empty database testing** | Empty database test assertions passed | **PASS** |
| **Automated test suite ([test_functions.sql](test_functions.sql))** | All 17 `[PASS]` notices returned successfully; runtime completed in **161 ms** | **PASS** |
| **Graph & isolation edge cases** | Circular dependencies, diamond paths, shortest hop distances, inactive asset filtering, and cross-source isolation all passed | **PASS** |
| **Risk summary calculation** | `get_risk_summary` returned the expected average risk score of **56.67** across `LOW`, `MEDIUM`, and `HIGH` test assessments | **PASS** |
| **Transactional rollback & cleanup** | `ROLLBACK` completed successfully; post-rollback verification confirmed **0 records** in all six checked tables | **PASS** |

### Known Behavior & Pending Scope

- **Identity Sequence Behavior**: PostgreSQL `GENERATED ALWAYS AS IDENTITY` sequences may advance even when inserts inside `test_functions.sql` are rolled back (standard PostgreSQL sequence behavior).
- **Still Pending**:
  - **Backend integration** (Node.js + Express `pg` integration) remains **PENDING**.
  - **End-to-end testing** (full React + Express + PostgreSQL workflows) remains **PENDING**.

---

## Phase 2.2 — SQL JOIN Queries Testing

Runtime and static verification for the Phase 2.2 analytical JOIN queries in `datatrace_db`:

- **Implementation File**: [joins.sql](joins.sql) (Queries 1–8: `INNER JOIN`, `LEFT JOIN`, `RIGHT JOIN`, `FULL OUTER JOIN`, `SELF JOIN`, Multi-table `JOIN`, `JOIN + GROUP BY`, and `JOIN + Aggregation`)
- **Automated Test Suite**: [test_joins.sql](test_joins.sql)
- **Database Tested**: `datatrace_db` (PostgreSQL 19.0 via pgAdmin 4 Query Tool)

### Verified Results

| Check / Test Case | Observed Result | Status |
| :--- | :--- | :---: |
| **Query implementation** | All eight JOIN queries implemented in [joins.sql](joins.sql) | **PASS** |
| **Empty database execution** | Executed against empty `datatrace_db` in **156 ms** with zero rows and no errors | **PASS** |
| **Automated test suite creation** | Transactional test suite created in [test_joins.sql](test_joins.sql) | **PASS** |
| **Verbatim query parity check** | All eight embedded queries in `test_joins.sql` match `joins.sql` verbatim (verified via Node.js parity check) | **PASS** |
| **Automated test runtime ([test_joins.sql](test_joins.sql))** | All 11 `[PASS]` notices returned successfully; execution completed in **200 ms** | **PASS** |
| **Execution database guard** | `current_database() = 'datatrace_db'` guard check passed | **PASS** |
| **Role-scoped execution** | Executed all query assertions under `datatrace_app` via `SET LOCAL ROLE` | **PASS** |
| **All eight JOIN query tests** | `INNER`, `LEFT`, `RIGHT`, `FULL OUTER`, `SELF`, Multi-table, `JOIN + GROUP BY`, and `JOIN + Aggregation` assertions passed | **PASS** |
| **Inactive filtering & source isolation** | Inactive records excluded and cross-source isolation verified | **PASS** |
| **Historical snapshot preservation** | Preserved snapshot fields when live assets/sources were deactivated or deleted (`ACTIVE` / `INACTIVE` / `MISSING`) | **PASS** |
| **Zero-impact assessment handling** | Low-impact simulation with zero `impacted_assets` rows handled cleanly (`NULL` live impacted status) | **PASS** |
| **Risk aggregation & impact reconciliation** | Returned un-inflated average risk score of **87.50** (no join multiplication) and verified stored vs. derived impact totals | **PASS** |
| **Transactional rollback & cleanup** | `ROLLBACK` completed successfully; post-rollback verification confirmed **0 records** across all eight internal tables | **PASS** |

### Known Behavior & Pending Scope

- **Identity Sequence Behavior**: PostgreSQL `GENERATED ALWAYS AS IDENTITY` sequences may advance despite transaction rollback (standard PostgreSQL sequence behavior).
- **Still Pending**:
  - **Backend integration** (Node.js + Express `pg` integration) remains **PENDING**.
  - **End-to-end testing** (full React + Express + PostgreSQL workflows) remains **PENDING**.

---

## Phase 2.3 — SQL Transactions Testing

Runtime verification for the Phase 2.3 PostgreSQL transactions script in `datatrace_db`:

- **Script Tested**: [transactions.sql](transactions.sql) (commented production templates 1–3; executable rolled-back demonstrations 4–5)
- **Database Tested**: `datatrace_db` (PostgreSQL 19.0 via pgAdmin 4 Query Tool)

### Verified Results

| Check / Test Case | Observed Result | Status |
| :--- | :--- | :---: |
| **Script execution** | [transactions.sql](transactions.sql) executed successfully in pgAdmin 4 against `datatrace_db` in **94 ms** | **PASS** |
| **Automated assertions** | All 4 `[PASS]` notices returned successfully | **PASS** |
| **Controlled constraint failure** | Controlled `CHECK` constraint violation on `chk_data_assets_criticality` caught via `CONSTRAINT_NAME` diagnostics | **PASS** |
| **Subtransaction rollback & cleanup** | Automatic PL/pgSQL subtransaction rollback verified; temporary source and asset records confirmed absent after the controlled failure | **PASS** |
| **Database guard & role permissions** | Independent `current_database() = 'datatrace_db'` safety guard and `SET LOCAL ROLE datatrace_app` execution verified | **PASS** |
| **Pre-savepoint rollback counts** | Asserted **1 source, 2 assets, 1 dependency** before `ROLLBACK TO SAVEPOINT sp_after_assets` | **PASS** |
| **Post-savepoint rollback counts** | Asserted **1 source, 2 assets, 0 dependencies** after `ROLLBACK TO SAVEPOINT sp_after_assets` | **PASS** |
| **Outer rollback & zero persistence** | Final outer `ROLLBACK` completed cleanly; post-execution verification confirmed **0 records** across all eight internal tables | **PASS** |

### Known Behavior & Pending Scope

- **Identity Sequence Behavior**: PostgreSQL `GENERATED ALWAYS AS IDENTITY` sequences may advance despite transaction rollback (standard PostgreSQL sequence behavior).
- **Still Pending Verification**:
  - **Commented production transaction templates** (Examples 1–3 in [transactions.sql](transactions.sql): atomic metadata discovery persistence, atomic simulation persistence, and asset criticality update) remain **PENDING** live verification.
  - **Backend transaction integration** (Node.js + Express `pg` single checked-out client transactions) remains **PENDING**.
  - **End-to-end testing** (full React + Express + PostgreSQL workflows) remains **PENDING**.

---

## Phase 2.4 — SQL Triggers Testing

Runtime and regression verification for the Phase 2.4 PostgreSQL triggers in `datatrace_db`:

- **Implementation File**: [triggers.sql](triggers.sql) (5 `SECURITY INVOKER` trigger functions and 11 triggers)
- **Automated Test Suite**: [test_triggers.sql](test_triggers.sql)
- **Database Tested**: `datatrace_db` (PostgreSQL 19.0 via pgAdmin 4 Query Tool)

### Verified Results

| Check / Test Case | Observed Result | Status |
| :--- | :--- | :---: |
| **Trigger installation ([triggers.sql](triggers.sql))** | Successfully installed **5 `SECURITY INVOKER` trigger functions** and **11 triggers** in `datatrace_db` in **113 ms** | **PASS** |
| **Test script fix (`SQLSTATE 42704`)** | Corrected initial `PUBLIC` privilege check error (`42704`) using `pg_catalog.aclexplode` (`grantee = 0 AND privilege_type = 'EXECUTE'`) | **PASS** |
| **Automated trigger suite ([test_triggers.sql](test_triggers.sql))** | All **10/10 `[PASS]` notices** returned in **163 ms** | **PASS** |
| **Timestamp maintenance (`updated_at`)** | Verified automatic `updated_at` advancement on all four metadata tables (`data_sources`, `data_assets`, `asset_columns`, `asset_dependencies`) | **PASS** |
| **Append-only `audit_logs` protection** | Verified protection at both privilege (`datatrace_app` `42501`) and trigger levels (admin direct `UPDATE`/`DELETE`/`TRUNCATE` & spoofed `source_id = NULL` blocked; legitimate `ON DELETE SET NULL` preserved) | **PASS** |
| **Proposed change integrity** | Verified all 4 valid change types (`ADD_COLUMN`, `DELETE_COLUMN`, `RENAME_COLUMN`, `MODIFY_TYPE`) and all 10 negative checks | **PASS** |
| **Impacted assets & parent ownership** | Verified `impacted_assets` integrity and blocked unsafe parent ownership reassignment (`data_assets.source_id`, `asset_columns.asset_id`, `risk_assessments.change_id`) | **PASS** |
| **Historical preservation** | Verified status update after deactivation and separate column, asset, and source deletion cleanup via `ON DELETE SET NULL` | **PASS** |
| **Functions regression ([test_functions.sql](test_functions.sql))** | **17/17 `[PASS]` notices** returned in **160 ms** | **PASS** |
| **JOIN regression ([test_joins.sql](test_joins.sql))** | **11/11 `[PASS]` notices** returned in **134 ms** | **PASS** |
| **Transactions regression ([transactions.sql](transactions.sql))** | **4/4 `[PASS]` notices** returned in **99 ms** | **PASS** |
| **Combined Phase 2 regression total** | **42/42 `[PASS]` notices** across all four suites; total reported runtime **556 ms** | **PASS** |
| **Post-rollback verification** | Confirmed **0 rows** across all eight internal tables after rollback | **PASS** |

### Known Behavior & Pending Scope

- **Identity Sequence Behavior**: PostgreSQL `GENERATED ALWAYS AS IDENTITY` sequences may advance despite transaction rollback (standard PostgreSQL sequence behavior).
- **Still Pending Verification**:
  - **Commented production transaction templates** (Examples 1–3 in [transactions.sql](transactions.sql)) remain **PENDING** live verification.
  - **Backend integration** (Node.js + Express `pg` integration) remains **PENDING**.
  - **End-to-end testing** (full React + Express + PostgreSQL workflows) remains **PENDING**.

---

## Phase 2.5 — SQL Views Testing

Runtime and security verification for the Phase 2.5 PostgreSQL reporting views in `datatrace_db`:

- **Implementation File**: [views.sql](views.sql) (`v_source_overview`, `v_asset_catalog`, `v_data_lineage`, `v_simulation_history`, `v_impact_details`, `v_risk_dashboard`, `v_audit_history`)
- **Automated Test Suite**: [test_views.sql](test_views.sql)
- **Database Tested**: `datatrace_db` (PostgreSQL 19.0 via pgAdmin 4 Query Tool)

### Verified Results

| Check / Test Case | Observed Result | Status |
| :--- | :--- | :---: |
| **View installation ([views.sql](views.sql))** | Successfully installed all **7 PostgreSQL reporting views** in **491 ms** | **PASS** |
| **Invoker security setting** | Verified `security_invoker=true` on all seven views | **PASS** |
| **View permissions** | Verified `SELECT`-only privileges for `datatrace_app` (write/DDL privileges revoked) and zero `PUBLIC` privileges (`pg_catalog.aclexplode`) | **PASS** |
| **Credential field exclusion** | Verified `credential_env_key`, `db_username`, and password/secret columns are excluded from all view projections | **PASS** |
| **Write-rejection handling (`SQLSTATE 55000` / `42501`)** | Documented initial `SQLSTATE 55000` rejection (`cannot insert into view "v_audit_history"`) and updated `test_views.sql` to accept both `42501` and operation-specific `55000` without weakening catalog privilege assertions | **PASS** |
| **Automated view suite ([test_views.sql](test_views.sql))** | All **11/11 `[PASS]` notices** returned in **211 ms** | **PASS** |
| **Functional coverage across all 7 views** | Verified active metadata filtering, source isolation, historical snapshot preservation (`ACTIVE`/`INACTIVE`/`MISSING`), empty-source handling, and aggregation accuracy | **PASS** |
| **Aggregation accuracy (`v_risk_dashboard`)** | Verified average risk score of **65.00** across unequal impact counts (`0`/`2`/`4`) without aggregation inflation | **PASS** |
| **Post-rollback verification** | Confirmed **0 rows** across all eight internal tables after rollback | **PASS** |

### Known Behavior & Pending Scope

- **Identity Sequence Behavior**: PostgreSQL `GENERATED ALWAYS AS IDENTITY` sequences may advance despite transaction rollback (standard PostgreSQL sequence behavior).
- **Consolidated Advanced SQL Testing Summary** (all five Phase 2 SQL modules passed standalone runtime testing):

| Module | PASS notices | Runtime |
|---|---:|---:|
| Functions | 17/17 | 160 ms |
| JOINs | 11/11 | 134 ms |
| Transactions | 4/4 | 99 ms |
| Triggers | 10/10 | 163 ms |
| Views | 11/11 | 211 ms |
| **Total** | **53/53** | **767 ms** |

- **Still Pending Verification**:
  - **Commented production transaction templates** (Examples 1–3 in [transactions.sql](transactions.sql)) remain **PENDING** live verification.
  - **Backend integration** (Node.js + Express `pg` integration) remains **PENDING**.
  - **End-to-end testing** (full React + Express + PostgreSQL workflows) remains **PENDING**.
