# DataTrace AI — REST API Contract (`API_CONTRACT.md`)

> **Status:** **PHASE 4 IMPLEMENTATION COMPLETE**
> Sections 2–5 are implemented and tested. Sections 6–9 (Impact Analysis, Reports, Dashboard) are **PLANNED** — not yet implemented.

---

## 1. Conventions & Standard Envelopes

- **Base URL (local dev):** `http://localhost:5000`
- **Content-Type:** `application/json`
- **Standard Success Envelope (all new endpoints):**
  ```json
  {
    "success": true,
    "data": {}
  }
  ```
- **Standard Error Envelope (all new endpoints):**
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable error description",
      "details": {}
    }
  }
  ```
- **Common HTTP Status Codes:** `200 OK`, `400 Bad Request`, `404 Not Found`, `500 Internal Server Error`.

---

## 2. Architecture Overview

DataTrace AI uses **two PostgreSQL databases** served by two connection pools:

| Pool | Database | Purpose |
|:--|:--|:--|
| `appPool` | `datatrace_db` | Stores persisted metadata (assets, columns, dependencies, audit logs) |
| `targetPool` | `ecommerce_db` | Live read-only discovery source (never modified) |

- **Default target schema:** `public`
- **Credential safety:** `credential_env_key` stores the name of the environment variable (e.g., `"TARGET_DB_PASSWORD"`), never the password value itself.
- **Read-only safeguard:** All `targetPool` queries run inside `BEGIN READ ONLY ... COMMIT` transactions.

---

## 3. Existing Endpoints (Implemented — Preserved)

### 3.1 `GET /`
- **Purpose:** Backend liveness check.
- **200 OK:**
  ```json
  { "message": "DataTrace AI Backend is running" }
  ```

### 3.2 `GET /api/health/db`
- **Purpose:** Verify dual PostgreSQL connectivity.
- **200 OK:**
  ```json
  {
    "status": "connected",
    "database": "ecommerce_db",
    "username": "postgres",
    "server_time": "2026-11-29T00:20:00.000Z",
    "databases": {
      "app": {
        "status": "connected",
        "database": "datatrace_db",
        "username": "postgres",
        "server_time": "2026-11-29T00:20:00.000Z"
      },
      "target": {
        "status": "connected",
        "database": "ecommerce_db",
        "username": "postgres",
        "server_time": "2026-11-29T00:20:00.000Z"
      }
    }
  }
  ```
- **500 Internal Server Error** (either pool fails):
  ```json
  {
    "status": "failed",
    "message": "Database connection failed",
    "databases": {
      "app": { "status": "connected", "..." : "..." },
      "target": { "status": "failed", "message": "target database connection failed" }
    }
  }
  ```

---

## 4. Connection Endpoints — IMPLEMENTED (`/api/connection`)

### 4.1 `GET /api/connection/status`
- **Purpose:** Return connectivity status, PostgreSQL version, available schemas (ecommerce_db), and application metadata table readiness (datatrace_db).
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "connected": true,
      "database": "ecommerce_db",
      "username": "postgres",
      "postgres_version": "PostgreSQL 18.x",
      "server_time": "2026-11-29T00:20:00.000Z",
      "available_schemas": ["public"],
      "metadata_schema_ready": true,
      "app_database": {
        "connected": true,
        "database": "datatrace_db",
        "username": "postgres",
        "metadata_ready": true,
        "expected_tables_count": 8,
        "found_tables": ["asset_columns","asset_dependencies","audit_logs","data_assets","data_sources","impacted_assets","proposed_changes","risk_assessments"],
        "missing_tables": []
      },
      "target_database": {
        "connected": true,
        "database": "ecommerce_db",
        "username": "postgres",
        "default_schema": "public",
        "read_only_safeguard": "BEGIN READ ONLY",
        "available_schemas": ["public"]
      }
    }
  }
  ```
- **500:** `DB_CONNECTION_ERROR`

### 4.2 `GET /api/connection/schema`
- **Purpose:** Live-inspect tables, views, columns, PKs, FKs (including composite and self-referencing), and VIEW_REFERENCE dependencies in a target schema. Does **not** persist anything.
- **Query Params:** `schema` (optional, default `"public"`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "schema_name": "public",
      "tables": [
        {
          "asset_name": "customers",
          "asset_type": "TABLE",
          "column_count": 7,
          "columns": [
            {
              "column_name": "customer_id",
              "data_type": "integer",
              "udt_name": "int4",
              "is_nullable": false,
              "is_primary_key": true,
              "is_unique": true,
              "is_foreign_key": false,
              "column_default": null,
              "ordinal_position": 1
            }
          ]
        }
      ],
      "views": [
        {
          "asset_name": "order_fulfillment_summary",
          "asset_type": "VIEW",
          "column_count": 9,
          "columns": [],
          "view_definition": "SELECT ..."
        }
      ],
      "primary_keys": [
        {
          "table_name": "customers",
          "constraint_name": "customers_pkey",
          "columns": ["customer_id"]
        }
      ],
      "foreign_keys": [
        {
          "constraint_name": "fk_orders_customer",
          "dependency_type": "FOREIGN_KEY",
          "source_schema": "public",
          "source_table": "customers",
          "source_column": "customer_id",
          "target_schema": "public",
          "target_table": "orders",
          "target_column": "customer_id",
          "is_self_referencing": false,
          "key_position": 1
        },
        {
          "constraint_name": "fk_categories_parent",
          "dependency_type": "FOREIGN_KEY",
          "source_schema": "public",
          "source_table": "categories",
          "source_column": "category_id",
          "target_schema": "public",
          "target_table": "categories",
          "target_column": "parent_category_id",
          "is_self_referencing": true,
          "key_position": 1
        }
      ],
      "view_dependencies": [
        {
          "dependency_type": "VIEW_REFERENCE",
          "source_schema": "public",
          "source_asset": "customers",
          "source_asset_type": "TABLE",
          "target_schema": "public",
          "target_view": "order_fulfillment_summary"
        }
      ],
      "summary": {
        "table_count": 7,
        "view_count": 1,
        "foreign_key_count": 7,
        "view_dependency_count": 4,
        "total_dependency_count": 11
      }
    }
  }
  ```
- **400:** `INVALID_SCHEMA` (system schema requested)
- **404:** `SCHEMA_NOT_FOUND`
- **500:** `DB_CONNECTION_ERROR`

---

## 5. Asset Endpoints — IMPLEMENTED (`/api/assets`)

### 5.1 `POST /api/assets/sync`
- **Purpose:** Discover live schema from `ecommerce_db.public`, then atomically persist metadata into `datatrace_db`:
  1. Register or update `data_sources` entry for the configured target.
  2. Upsert `data_assets` (tables and views). Soft-deactivate dropped assets.
  3. Upsert `asset_columns` with FK metadata. Soft-deactivate dropped columns.
  4. Upsert `asset_dependencies` (FOREIGN_KEY and VIEW_REFERENCE edges). Soft-deactivate stale deps (never touches MANUAL deps).
  5. Update `data_sources.last_discovered_at`. Insert `audit_logs` entry.
  6. All writes are wrapped in `BEGIN ... COMMIT` via `withTransaction`. Rolls back atomically on failure.
- **Request Body:** None required.
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "source_id": 1,
      "table_count": 7,
      "view_count": 1,
      "asset_count": 8,
      "column_count": 42,
      "dependency_count": 11,
      "synced_at": "2026-11-29T00:25:00.000Z"
    }
  }
  ```
- **500:** `INTERNAL_SERVER_ERROR` / `DISCOVERY_ERROR`
- **DB Operations (Transactional, `datatrace_db`):** `UPSERT` into `data_sources`, `data_assets`, `asset_columns`, `asset_dependencies`, `audit_logs`. `UPDATE` soft-deactivation. All via `appPool` inside a transaction.
- **DB Operations (Read-Only, `ecommerce_db`):** Schema discovery via `targetPool` with `BEGIN READ ONLY`.

### 5.2 `GET /api/assets`
- **Purpose:** List all active assets from the configured source.
- **Query Params:**
  - `type` — optional, `"TABLE"` or `"VIEW"`
  - `search` — optional substring match on `asset_name` (case-insensitive)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "total": 8,
      "assets": [
        {
          "asset_id": 1,
          "source_id": 1,
          "schema_name": "public",
          "asset_name": "customers",
          "asset_type": "TABLE",
          "criticality": "MEDIUM",
          "is_active": true,
          "view_definition": null,
          "discovered_at": "2026-11-29T00:25:00.000Z",
          "last_seen_at": "2026-11-29T00:25:00.000Z",
          "updated_at": "2026-11-29T00:25:00.000Z",
          "column_count": 7
        }
      ]
    }
  }
  ```
- **400:** `VALIDATION_ERROR` (invalid `type`)
- **500:** `INTERNAL_SERVER_ERROR`
- **Notes:** Returns `{ assets: [], total: 0 }` (200) if sync has not been performed yet.

### 5.3 `GET /api/assets/:id`
- **Purpose:** Return full details for one active asset, including all active columns.
- **Path Params:** `id` (positive integer — `asset_id`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "asset": {
        "asset_id": 1,
        "source_id": 1,
        "schema_name": "public",
        "asset_name": "customers",
        "asset_type": "TABLE",
        "criticality": "MEDIUM",
        "is_active": true,
        "view_definition": null,
        "discovered_at": "2026-11-29T00:25:00.000Z",
        "last_seen_at": "2026-11-29T00:25:00.000Z",
        "updated_at": "2026-11-29T00:25:00.000Z",
        "column_count": 7,
        "columns": [
          {
            "column_id": 1,
            "asset_id": 1,
            "column_name": "customer_id",
            "ordinal_position": 1,
            "data_type": "integer",
            "udt_name": "int4",
            "is_nullable": false,
            "column_default": null,
            "is_primary_key": true,
            "is_unique": true,
            "is_foreign_key": false,
            "fk_constraint_name": null,
            "referenced_schema": null,
            "referenced_table": null,
            "referenced_column": null,
            "is_active": true
          }
        ]
      }
    }
  }
  ```
- **400:** `VALIDATION_ERROR` (non-integer id)
- **404:** `ASSET_NOT_FOUND`

### 5.4 `GET /api/assets/:id/columns`
- **Purpose:** Return ordered active columns for an asset (used by frontend column dropdowns).
- **Path Params:** `id` (positive integer — `asset_id`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "asset_id": 1,
      "asset_name": "customers",
      "total": 7,
      "columns": [
        {
          "column_id": 1,
          "asset_id": 1,
          "column_name": "customer_id",
          "ordinal_position": 1,
          "data_type": "integer",
          "udt_name": "int4",
          "is_nullable": false,
          "column_default": null,
          "is_primary_key": true,
          "is_unique": true,
          "is_foreign_key": false,
          "fk_constraint_name": null,
          "referenced_schema": null,
          "referenced_table": null,
          "referenced_column": null,
          "is_active": true
        }
      ]
    }
  }
  ```
- **400:** `VALIDATION_ERROR` (non-integer id)
- **404:** `ASSET_NOT_FOUND`

---

## 6. Lineage Endpoints — IMPLEMENTED (`/api/lineage`)

Returns data formatted for [React Flow](https://reactflow.dev/) graph visualization.

**Node format:**
```json
{
  "id": "1",
  "data": { "name": "customers", "type": "TABLE", "schema_name": "public", "criticality": "MEDIUM" },
  "position": { "x": 0, "y": 0 }
}
```
> `position` is a placeholder `{x:0, y:0}` — layout is computed on the frontend.

**Edge format:**
```json
{
  "id": "dep-1",
  "source": "1",
  "target": "3",
  "data": {
    "dependency_type": "FOREIGN_KEY",
    "constraint_name": "fk_orders_customer",
    "column_mappings": [
      { "upstream_column": "customer_id", "downstream_column": "customer_id", "position": 1 }
    ]
  }
}
```
> `source === target` for self-referencing FK edges (e.g., `categories.parent_category_id → categories.category_id`).

### 6.1 `GET /api/lineage`
- **Purpose:** Return full lineage graph (all nodes and all edges) for the configured source.
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "nodes": [ "... see node format above ..." ],
      "edges": [ "... see edge format above ..." ],
      "summary": {
        "asset_count": 8,
        "dependency_count": 11
      }
    }
  }
  ```
- **Notes:** Returns empty nodes/edges (200) if sync has not been performed yet.

### 6.2 `GET /api/lineage/:id`
- **Purpose:** Return direct upstream and downstream dependencies for one asset.
- **Path Params:** `id` (positive integer — `asset_id`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "asset": {
        "asset_id": 2,
        "source_id": 1,
        "schema_name": "public",
        "asset_name": "orders",
        "asset_type": "TABLE",
        "criticality": "HIGH",
        "is_active": true,
        "discovered_at": "2026-11-29T00:25:00.000Z",
        "last_seen_at": "2026-11-29T00:25:00.000Z"
      },
      "upstream": [
        {
          "asset_id": 1,
          "schema_name": "public",
          "asset_name": "customers",
          "asset_type": "TABLE",
          "criticality": "MEDIUM",
          "dependency_id": 1,
          "dependency_type": "FOREIGN_KEY",
          "constraint_name": "fk_orders_customer",
          "column_mappings": [
            { "upstream_column": "customer_id", "downstream_column": "customer_id", "position": 1 }
          ]
        }
      ],
      "downstream": [
        {
          "asset_id": 8,
          "schema_name": "public",
          "asset_name": "order_fulfillment_summary",
          "asset_type": "VIEW",
          "criticality": "MEDIUM",
          "dependency_id": 5,
          "dependency_type": "VIEW_REFERENCE",
          "constraint_name": null,
          "column_mappings": []
        }
      ]
    }
  }
  ```
- **400:** `VALIDATION_ERROR` (non-integer id)
- **404:** `ASSET_NOT_FOUND`

---

## 7. Impact Analysis — PLANNED (Not Yet Implemented)

> `POST /api/impact/analyze` — Run a non-destructive schema change simulation with recursive CTE impact traversal and risk scoring. Persists results to `proposed_changes`, `risk_assessments`, `impacted_assets`.

### 7.1 Supported Change Types

| Change Type | Allowed Asset Type | Column Required? |
|:--|:--|:--|
| `ADD_COLUMN` | `TABLE` | No |
| `DELETE_COLUMN` | `TABLE` | Yes |
| `RENAME_COLUMN` | `TABLE` | Yes |
| `MODIFY_TYPE` | `TABLE` | Yes |
| `DROP_TABLE` | `TABLE` | No |
| `RENAME_TABLE` | `TABLE` | No |

### 7.2 Risk Scoring (Planned Formula)

$$\text{Risk Score} = (0.4 \times \text{severity}) + (0.35 \times \text{criticality}) + (0.25 \times \text{breadth})$$

| Risk Level | Score Range |
|:--|:--|
| `HIGH` | ≥ 70 |
| `MEDIUM` | 40 – 69 |
| `LOW` | < 40 |

---

## 8. Reports & Dashboard — PLANNED (Not Yet Implemented)

> `GET /api/reports` — Paginated history of past analysis runs.
> `GET /api/reports/:id` — Full details for one analysis run.
> `GET /api/dashboard` — Aggregate stats, risk distribution, top-critical assets.

---

## 9. Dependency Direction Convention

| Term | Meaning |
|:--|:--|
| **upstream** | The referenced / parent table (the FK is pointing FROM downstream TO upstream) |
| **downstream** | The referencing / child table (holds the FK column) |
| `FOREIGN_KEY` | FK-based dependency — `upstream` = parent, `downstream` = child |
| `VIEW_REFERENCE` | View dependency — `upstream` = referenced table/view, `downstream` = view |
| `MANUAL` | Manually registered dependency — never deactivated by automated discovery |
| `column_mappings` | JSONB array: `[{"upstream_column":"...","downstream_column":"...","position":1}]` |

---

## 10. Error Code Reference

| Code | HTTP | Trigger |
|:--|:--|:--|
| `VALIDATION_ERROR` | 400 | Missing/invalid request fields or params |
| `INVALID_JSON` | 400 | Malformed JSON request body |
| `INVALID_SCHEMA` | 400 | System schema (e.g., `pg_catalog`) requested |
| `SCHEMA_NOT_FOUND` | 404 | Target schema does not exist |
| `ASSET_NOT_FOUND` | 404 | Asset not found or inactive |
| `NOT_FOUND` | 404 | Unknown route |
| `DB_CONNECTION_ERROR` | 500 | PostgreSQL connection failure |
| `DISCOVERY_ERROR` | 500 | Schema discovery failed |
| `INTERNAL_SERVER_ERROR` | 500 | Unexpected server error (details never exposed) |
