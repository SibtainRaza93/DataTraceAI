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

---

## 2. Pending Tests (Not Yet Performed)

The following items have **not** been executed or verified yet and remain pending:

| Item | Scope | Current Status | Notes / Dependencies |
| :--- | :--- | :---: | :--- |
| **Individual discovery query validation** | Standalone verification of each individual query output (e.g., schemas, column types/nullability/defaults, primary keys, single vs. composite unique constraints, composite FK column mapping order) beyond the full-script run | **PENDING** | Full script ran in 116 ms without error; per-query result-set assertions remain to be checked individually |
| **Backend integration** | Connecting Node.js + Express (`pg` dual-pool setup) to `datatrace_db` and `ecommerce_db`, parameterizing discovery queries, and persisting discovery/simulation records | **PENDING** | Blocked on backend implementation, [backend/.env.example](../backend/.env.example), and [API_CONTRACT.md](../API_CONTRACT.md) |
| **End-to-end testing** | Full user workflows across React frontend, Express API, and PostgreSQL (`source registration` → `schema discovery` → `lineage graph` → `impact simulation` → `reports`) | **PENDING** | Requires integrated backend and frontend |
| **Advanced DBMS features** | Additional PostgreSQL objects/scripts ([functions.sql](functions.sql), [joins.sql](joins.sql), [transactions.sql](transactions.sql), [triggers.sql](triggers.sql), [views.sql](views.sql)) if used in the exhibition scope | **PENDING** | Currently placeholder scripts; not yet implemented or tested |
