# DataTrace AI — REST API Contract (`API_CONTRACT.md`)

> **Status:** **PHASE 6 IMPLEMENTATION COMPLETE (BACKEND FINALIZED)**
> All backend endpoints (Sections 2–8) are implemented and tested.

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

## 7. Impact Analysis — IMPLEMENTED (`/api/impact`)

### 7.1 `POST /api/impact/analyze`
- **Purpose:** Run a **non-destructive** column-level schema change simulation against persisted metadata in `datatrace_db`, compute downstream impacted assets via cycle-safe recursive CTE traversal, score risk using the deterministic weighted formula, and atomically persist `proposed_changes`, `risk_assessments`, `impacted_assets`, and `audit_logs`. Never modifies `ecommerce_db`.
- **Request Body:**
  ```json
  {
    "target_asset_id": 1,
    "target_column_id": 1,
    "change_type": "DELETE_COLUMN",
    "proposed_details": {
      "new_column_name": null,
      "new_data_type": null
    },
    "rationale": "Simulating removal of customer_id",
    "proposed_by": "system"
  }
  ```
  - `target_column_id` is required for `DELETE_COLUMN`, `RENAME_COLUMN`, `MODIFY_TYPE`, and must be `null`/omitted for `ADD_COLUMN`.
  - For `ADD_COLUMN`, provide `target_column_name` (or `proposed_details.new_column_name`) and `proposed_details.data_type` (or `new_data_type`).
  - For `RENAME_COLUMN`, provide `proposed_details.new_column_name` (or `new_name`).
  - For `MODIFY_TYPE`, provide `proposed_details.new_data_type` (or `new_type`).
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "change_id": 1,
      "assessment_id": 1,
      "target_asset": {
        "asset_id": 1,
        "source_id": 1,
        "schema_name": "public",
        "asset_name": "customers",
        "asset_type": "TABLE",
        "criticality": "MEDIUM"
      },
      "target_column": {
        "column_id": 1,
        "column_name": "customer_id",
        "data_type": "integer",
        "is_primary_key": true
      },
      "proposed_change": {
        "change_type": "DELETE_COLUMN",
        "target_column_name": "customer_id",
        "change_details": {
          "previous_data_type": "integer",
          "is_nullable": false
        },
        "rationale": "Simulating removal of customer_id",
        "proposed_by": "system"
      },
      "risk_score": 86,
      "risk_level": "HIGH",
      "counts": {
        "direct": 2,
        "indirect": 3,
        "total": 5
      },
      "max_traversal_depth": 2,
      "summary": "DELETE_COLUMN on public.customers.customer_id potentially impacts 5 downstream asset(s) (2 direct, 3 indirect) with HIGH risk (Score: 86/100).",
      "score_breakdown": {
        "severity": 100,
        "severity_weight": 0.4,
        "max_criticality": "MEDIUM",
        "max_criticality_score": 60,
        "criticality_weight": 0.35,
        "distinct_downstream_count": 5,
        "impact_breadth_score": 100,
        "breadth_weight": 0.25,
        "final_score": 86
      },
      "recommendations": [
        "Column customer_id is part of the primary key on public.customers; dropping it requires updating or removing dependent foreign keys first.",
        "Review and update dependent foreign-key constraints before deleting this column.",
        "Update or recreate dependent view(s) (public.order_fulfillment_summary) before applying changes.",
        "Schedule a maintenance window, verify staging tests, and take a database backup before executing this migration."
      ],
      "impacted_assets": [
        {
          "asset_id": 8,
          "asset_schema_name": "public",
          "asset_name": "order_fulfillment_summary",
          "asset_type_snapshot": "VIEW",
          "criticality_snapshot": "MEDIUM",
          "impact_type": "DIRECT",
          "hop_distance": 1,
          "dependency_path": ["public.customers", "public.order_fulfillment_summary"],
          "via_dependency_type": "VIEW_REFERENCE",
          "via_constraint_name": null,
          "impact_reason": "Potential direct view impact: public.order_fulfillment_summary has a VIEW_REFERENCE dependency on public.customers and may require view SQL review."
        }
      ],
      "assessed_at": "2026-11-29T03:05:00.000Z"
    }
  }
  ```
- **400:** `VALIDATION_ERROR` (missing fields, unsupported `change_type`, invalid IDs, duplicate/unchanged column name or type)
- **404:** `ASSET_NOT_FOUND`, `COLUMN_NOT_FOUND`
- **422:** `UNSUPPORTED_OPERATION_ON_VIEW` (when target asset is a `VIEW`)

### 7.2 Supported Change Types

| Change Type | Allowed Asset Type | Column Required? | Severity |
|:--|:--|:--|:--|
| `ADD_COLUMN` | `TABLE` | No (`target_column_id` must be `null`) | `10` |
| `DELETE_COLUMN` | `TABLE` | Yes | `100` |
| `RENAME_COLUMN` | `TABLE` | Yes | `60` |
| `MODIFY_TYPE` | `TABLE` | Yes | `80` |

### 7.3 Risk Scoring Formula

$$\text{Risk Score} = \text{ROUND}(0.40 \times \text{severity} + 0.35 \times \max\text{criticality} + 0.25 \times \min(20 \times N_{\text{impacted}},\ 100))$$

- Criticality values: `LOW = 25`, `MEDIUM = 60`, `HIGH = 100` (max across changed asset and all impacted assets).

| Risk Level | Score Range |
|:--|:--|
| `HIGH` | ≥ 70 |
| `MEDIUM` | 40 – 69 |
| `LOW` | < 40 |

---

## 8. Reports & Dashboard — IMPLEMENTED (`/api/reports`, `/api/dashboard`)

### 8.1 `GET /api/reports`
- **Purpose:** Retrieve paginated history of saved simulation assessments (`risk_assessments` joined with `proposed_changes`), ordered newest first.
- **Query Params:**
  - `risk_level` — optional (`"LOW"` | `"MEDIUM"` | `"HIGH"`)
  - `change_type` — optional (`"ADD_COLUMN"` | `"DELETE_COLUMN"` | `"RENAME_COLUMN"` | `"MODIFY_TYPE"`)
  - `limit` — optional integer `1..100` (default `20`)
  - `offset` — optional integer `>= 0` (default `0`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "total": 3,
      "limit": 20,
      "offset": 0,
      "reports": [
        {
          "assessment_id": 3,
          "change_id": 3,
          "source_id": 1,
          "source_name_snapshot": "ecommerce_db",
          "target_asset_id": 1,
          "target_schema_name": "public",
          "target_asset_name": "customers",
          "target_column_id": 1,
          "target_column_name": "customer_id",
          "change_type": "DELETE_COLUMN",
          "risk_score": 86,
          "risk_level": "HIGH",
          "direct_impact_count": 2,
          "indirect_impact_count": 3,
          "total_impact_count": 5,
          "max_traversal_depth": 2,
          "summary": "DELETE_COLUMN on public.customers.customer_id potentially impacts 5 downstream asset(s) (2 direct, 3 indirect) with HIGH risk (Score: 86/100).",
          "proposed_by": "system",
          "assessed_at": "2026-11-29T03:05:00.000Z"
        }
      ]
    }
  }
  ```
- **400:** `VALIDATION_ERROR` (invalid `risk_level`, `change_type`, `limit`, or `offset`)

### 8.2 `GET /api/reports/:id`
- **Purpose:** Retrieve complete saved assessment details using `assessment_id`, including `proposed_changes` metadata, `score_breakdown`, `recommendations`, and all `impacted_assets`.
- **Path Params:** `id` (positive integer — `assessment_id`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "assessment": {
        "assessment_id": 3,
        "change_id": 3,
        "source_id": 1,
        "source_name_snapshot": "ecommerce_db",
        "target_asset_id": 1,
        "target_schema_name": "public",
        "target_asset_name": "customers",
        "target_column_id": 1,
        "target_column_name": "customer_id",
        "change_type": "DELETE_COLUMN",
        "change_details": {
          "previous_data_type": "integer",
          "is_nullable": false
        },
        "rationale": "Phase 5 automated live verification",
        "proposed_by": "system",
        "status": "ANALYZED",
        "proposed_at": "2026-11-29T03:05:00.000Z",
        "risk_score": 86,
        "risk_level": "HIGH",
        "direct_impact_count": 2,
        "indirect_impact_count": 3,
        "total_impact_count": 5,
        "max_traversal_depth": 2,
        "score_breakdown": {},
        "recommendations": [],
        "summary": "...",
        "assessed_at": "2026-11-29T03:05:00.000Z"
      },
      "impacted_assets": [
        {
          "impact_id": 11,
          "assessment_id": 3,
          "asset_id": 8,
          "asset_schema_name": "public",
          "asset_name": "order_fulfillment_summary",
          "asset_type_snapshot": "VIEW",
          "criticality_snapshot": "MEDIUM",
          "impact_type": "DIRECT",
          "hop_distance": 1,
          "dependency_path": ["public.customers", "public.order_fulfillment_summary"],
          "impact_reason": "...",
          "created_at": "2026-11-29T03:05:00.000Z"
        }
      ]
    }
  }
  ```
- **400:** `VALIDATION_ERROR` (non-integer id)
- **404:** `REPORT_NOT_FOUND`

### 8.3 `GET /api/dashboard`
- **Purpose:** Return aggregate statistics from `datatrace_db`: active asset/column counts, active dependency counts, simulation counts, risk distribution, top 5 most-depended-upon assets, and 5 most recent assessments.
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "asset_stats": {
        "total_assets": 8,
        "tables": 7,
        "views": 1,
        "total_columns": 42
      },
      "dependency_stats": {
        "total_dependencies": 11,
        "foreign_keys": 7,
        "view_references": 4,
        "manual": 0
      },
      "simulation_stats": {
        "total_simulations": 3,
        "risk_distribution": {
          "HIGH": 2,
          "MEDIUM": 0,
          "LOW": 1
        }
      },
      "top_critical_assets": [
        {
          "asset_id": 4,
          "schema_name": "public",
          "asset_name": "orders",
          "asset_type": "TABLE",
          "criticality": "MEDIUM",
          "downstream_count": 4
        }
      ],
      "recent_assessments": []
    }
  }
  ```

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
