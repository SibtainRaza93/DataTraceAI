# DataTrace AI — REST API Contract (`API_CONTRACT.md`)

> **Status:** **PROPOSED SPECIFICATION — PENDING TEAM APPROVAL**  
> Only `GET /` and `GET /api/health/db` are currently implemented in [backend/server.js](file:///c:/Users/HP/Downloads/DataTraceAI/DataTraceAI/backend/server.js). All `/api/connection/*`, `/api/assets/*`, `/api/lineage/*`, `/api/impact/*`, `/api/reports/*`, and `/api/dashboard` contracts below are proposed specifications pending team approval.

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
- **Common HTTP Status Codes:** `200 OK`, `201 Created`, `400 Bad Request`, `404 Not Found`, `422 Unprocessable Entity`, `500 Internal Server Error`.

---

## 2. Existing Endpoints (Preserved As Implemented)

> Preserved exactly as implemented in [backend/server.js](file:///c:/Users/HP/Downloads/DataTraceAI/DataTraceAI/backend/server.js) for backward compatibility.

### 2.1 `GET /`
- **Purpose:** Backend liveness check.
- **Params / Body:** None.
- **200 OK:**
  ```json
  {
    "message": "DataTrace AI Backend is running"
  }
  ```
- **DB Operations:** None.

### 2.2 `GET /api/health/db`
- **Purpose:** Verify PostgreSQL connectivity.
- **Params / Body:** None.
- **200 OK:**
  ```json
  {
    "status": "connected",
    "database": "datatrace_db",
    "username": "postgres",
    "server_time": "2026-11-29T00:20:00.000Z"
  }
  ```
- **500 Internal Server Error:**
  ```json
  {
    "status": "failed",
    "message": "Database connection failed"
  }
  ```
- **DB Operations:** `SELECT current_database() AS database, current_user AS username, NOW() AS server_time`.

---

## 3. Connection Endpoints (`connectionRoutes.js`)

### 3.1 `GET /api/connection/status`
- **Purpose:** Return configured PostgreSQL database status, PostgreSQL version, and available target schemas (excluding system schemas).
- **Path / Query / Body:** None.
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "connected": true,
      "database": "datatrace_db",
      "username": "postgres",
      "postgres_version": "PostgreSQL 18.x",
      "server_time": "2026-11-29T00:20:00.000Z",
      "available_schemas": ["demo_company"],
      "metadata_schema_ready": true
    }
  }
  ```
- **500 Internal Server Error:**
  ```json
  {
    "success": false,
    "error": {
      "code": "DB_CONNECTION_ERROR",
      "message": "Unable to connect to PostgreSQL database"
    }
  }
  ```
- **DB Operations:** Query `current_database()`, `current_user`, `version()`, `NOW()`, non-system schemas in `information_schema.schemata`, and verify existence of `datatrace` schema.

### 3.2 `GET /api/connection/schema`
- **Purpose:** Live-inspect tables, views, columns, and catalog relationships in the target schema without persisting to `datatrace` metadata.
- **Path Params:** None.
- **Query Params:** `schema` (optional, string, default `"demo_company"`).
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "schema_name": "demo_company",
      "tables": [
        {
          "asset_name": "customers",
          "asset_type": "TABLE",
          "column_count": 7,
          "columns": [
            {
              "column_name": "customer_id",
              "data_type": "integer",
              "is_nullable": false,
              "is_primary_key": true,
              "is_foreign_key": false,
              "ordinal_position": 1
            }
          ]
        }
      ],
      "views": [
        {
          "asset_name": "order_summary",
          "asset_type": "VIEW",
          "column_count": 9,
          "columns": []
        }
      ],
      "foreign_keys": [
        {
          "constraint_name": "orders_customer_id_fkey",
          "source_table": "customers",
          "source_column": "customer_id",
          "target_table": "orders",
          "target_column": "customer_id"
        }
      ],
      "view_dependencies": [
        {
          "source_asset": "orders",
          "target_view": "order_summary"
        }
      ]
    }
  }
  ```
- **404 Not Found / 400 Bad Request / 500:**
  ```json
  {
    "success": false,
    "error": {
      "code": "SCHEMA_NOT_FOUND",
      "message": "Target schema 'unknown_schema' does not exist"
    }
  }
  ```
- **DB Operations:** Query `information_schema.schemata`, `information_schema.tables`, `information_schema.columns`, `information_schema.table_constraints` / `key_column_usage`, and `pg_catalog.pg_depend` + `pg_rewrite`.

---

## 4. Asset Endpoints (`assetRoutes.js`)

### 4.1 `POST /api/assets/sync`
- **Purpose:** Discover live schema metadata from PostgreSQL catalogs and atomically synchronize `datatrace.assets`, `datatrace.asset_columns`, and `datatrace.dependencies` inside a database transaction (`BEGIN` ... `COMMIT`).
- **Request Body (optional):**
  ```json
  {
    "schema_name": "demo_company"
  }
  ```
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "schema_name": "demo_company",
      "assets_synced": 7,
      "columns_synced": 42,
      "dependencies_synced": 11,
      "fk_dependencies": 4,
      "view_dependencies": 7,
      "synced_at": "2026-11-29T00:25:00.000Z"
    }
  }
  ```
- **400 / 404 / 500:** Standard error envelope (`INVALID_SCHEMA`, `SYNC_FAILED`).
- **DB Operations (Transactional):**
  1. `BEGIN`
  2. Discover tables, views, columns, FKs, and view dependencies via catalog queries.
  3. Upsert `datatrace.assets` (`ON CONFLICT (schema_name, asset_name) DO UPDATE`) and mark missing assets `is_active = FALSE`.
  4. Upsert `datatrace.asset_columns` (`ON CONFLICT (asset_id, column_name) DO UPDATE`) and mark dropped columns `is_active = FALSE`.
  5. Refresh active edges in `datatrace.dependencies` (`ON CONFLICT DO NOTHING` / stale edge cleanup).
  6. `COMMIT` (or `ROLLBACK` on error).

### 4.2 `GET /api/assets`
- **Purpose:** List cataloged assets with column and dependency counts.
- **Query Params:**
  - `schema` (optional, default `"demo_company"`)
  - `type` (optional, `"TABLE"` or `"VIEW"`)
  - `search` (optional substring match on `asset_name`)
  - `include_inactive` (optional boolean, default `false`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "total": 7,
      "assets": [
        {
          "asset_id": 1,
          "schema_name": "demo_company",
          "asset_name": "customers",
          "asset_type": "TABLE",
          "is_active": true,
          "column_count": 7,
          "upstream_count": 0,
          "downstream_count": 2,
          "updated_at": "2026-11-29T00:25:00.000Z"
        }
      ]
    }
  }
  ```
- **400 / 500:** Standard error envelope.
- **DB Operations:** Query `datatrace.v_asset_overview` (or `LEFT JOIN` + `GROUP BY` on `datatrace.assets`, `asset_columns`, `dependencies`).

### 4.3 `GET /api/assets/:id`
- **Purpose:** Retrieve single asset details, columns, and immediate upstream/downstream links.
- **Path Params:** `id` (integer `asset_id`).
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "asset_id": 1,
      "schema_name": "demo_company",
      "asset_name": "customers",
      "asset_type": "TABLE",
      "is_active": true,
      "discovered_at": "2026-11-29T00:25:00.000Z",
      "updated_at": "2026-11-29T00:25:00.000Z",
      "columns": [],
      "direct_upstream": [],
      "direct_downstream": [
        {
          "asset_id": 3,
          "asset_name": "orders",
          "asset_type": "TABLE",
          "dependency_type": "FOREIGN_KEY",
          "constraint_name": "orders_customer_id_fkey"
        }
      ]
    }
  }
  ```
- **400 / 404:** `INVALID_ASSET_ID` / `ASSET_NOT_FOUND`.
- **DB Operations:** `SELECT` from `datatrace.assets`, `datatrace.asset_columns`, and `datatrace.dependencies` joined with `datatrace.assets`.

### 4.4 `GET /api/assets/:id/columns`
- **Purpose:** List ordered active columns for an asset (used by Simulator UI column dropdowns).
- **Path Params:** `id` (integer `asset_id`).
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "asset_id": 1,
      "asset_name": "customers",
      "columns": [
        {
          "column_id": 1,
          "column_name": "customer_id",
          "data_type": "integer",
          "is_nullable": false,
          "is_primary_key": true,
          "is_foreign_key": false,
          "ordinal_position": 1
        }
      ]
    }
  }
  ```
- **400 / 404:** `INVALID_ASSET_ID` / `ASSET_NOT_FOUND`.
- **DB Operations:** Verify asset exists in `datatrace.assets`, then query `datatrace.asset_columns` ordered by `ordinal_position ASC`.

---

## 5. Lineage Endpoints (`lineageRoutes.js`)

### 5.1 `GET /api/lineage`
- **Purpose:** Return the full lineage graph (`nodes` and `edges`) for React graph visualization (`LineageGraph.jsx`).
- **Query Params:**
  - `schema` (optional, default `"demo_company"`)
  - `dependency_type` (optional, `"FOREIGN_KEY"` or `"VIEW_DEPENDENCY"`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "nodes": [
        {
          "id": 1,
          "schema_name": "demo_company",
          "name": "customers",
          "type": "TABLE"
        },
        {
          "id": 6,
          "schema_name": "demo_company",
          "name": "order_summary",
          "type": "VIEW"
        }
      ],
      "edges": [
        {
          "dependency_id": 1,
          "source": 1,
          "target": 3,
          "source_column": "customer_id",
          "target_column": "customer_id",
          "dependency_type": "FOREIGN_KEY",
          "constraint_name": "orders_customer_id_fkey"
        }
      ]
    }
  }
  ```
- **400 / 500:** Standard error envelope.
- **DB Operations:** Query active `datatrace.assets` and `datatrace.dependencies` with optional `LEFT JOIN datatrace.asset_columns`.

### 5.2 `GET /api/lineage/:id`
- **Purpose:** Return multi-hop upstream and/or downstream lineage centered on asset `:id` using recursive CTE traversal.
- **Path Params:** `id` (integer `asset_id`).
- **Query Params:**
  - `direction` (optional: `"both"` | `"upstream"` | `"downstream"`, default `"both"`)
  - `max_depth` (optional integer `1..10`, default `10`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "root_asset": {
        "asset_id": 1,
        "schema_name": "demo_company",
        "asset_name": "customers",
        "asset_type": "TABLE"
      },
      "upstream": [],
      "downstream": [
        {
          "asset_id": 3,
          "asset_name": "orders",
          "asset_type": "TABLE",
          "hop_depth": 1,
          "impact_scope": "DIRECT",
          "dependency_type": "FOREIGN_KEY",
          "path": ["demo_company.customers", "demo_company.orders"]
        },
        {
          "asset_id": 7,
          "asset_name": "sales_report",
          "asset_type": "VIEW",
          "hop_depth": 2,
          "impact_scope": "INDIRECT",
          "dependency_type": "VIEW_DEPENDENCY",
          "path": [
            "demo_company.customers",
            "demo_company.order_summary",
            "demo_company.sales_report"
          ]
        }
      ]
    }
  }
  ```
- **400 / 404:** `INVALID_PARAMETER` / `ASSET_NOT_FOUND`.
- **DB Operations:** `WITH RECURSIVE` traversal over `datatrace.dependencies` with cycle prevention (`NOT (asset_id = ANY(visited_path))`) and deduplication by shortest `hop_depth`.

---

## 6. Impact Analysis & Simulation (`impactRoutes.js`)

### 6.1 `POST /api/impact/analyze`
- **Purpose:** Run a **non-destructive** schema change simulation, calculate direct/indirect impacts via recursive CTEs, compute deterministic heuristic risk scoring, persist the run and impact rows inside a transaction, and return the complete result.
- **Request Body:**
  ```json
  {
    "target_asset_id": 1,
    "target_column_id": 2,
    "change_type": "DROP_COLUMN",
    "proposed_details": {
      "new_name": null,
      "new_data_type": null,
      "new_column_name": null
    }
  }
  ```
- **201 Created:**
  ```json
  {
    "success": true,
    "data": {
      "run_id": 12,
      "target_asset": {
        "asset_id": 1,
        "schema_name": "demo_company",
        "asset_name": "customers",
        "asset_type": "TABLE"
      },
      "target_column": {
        "column_id": 2,
        "column_name": "email",
        "is_primary_key": false
      },
      "change_type": "DROP_COLUMN",
      "risk_score": 55,
      "risk_level": "MEDIUM",
      "score_breakdown": {
        "base_score": 40,
        "primary_key_penalty": 0,
        "direct_impact_score": 10,
        "indirect_impact_score": 5,
        "raw_total": 55,
        "capped_score": 55
      },
      "counts": {
        "direct": 1,
        "indirect": 1,
        "total": 2
      },
      "summary": "Dropping column email from demo_company.customers directly impacts 1 asset and indirectly impacts 1 asset.",
      "direct_impacts": [
        {
          "impacted_asset_id": 6,
          "impacted_asset_name": "demo_company.order_summary",
          "impacted_asset_type": "VIEW",
          "hop_depth": 1,
          "dependency_type": "VIEW_DEPENDENCY",
          "impact_status": "CONFIRMED_FAILURE",
          "dependency_path": "demo_company.customers -> demo_company.order_summary",
          "reason": "View references target table/column and may fail to compile or query."
        }
      ],
      "indirect_impacts": [
        {
          "impacted_asset_id": 7,
          "impacted_asset_name": "demo_company.sales_report",
          "impacted_asset_type": "VIEW",
          "hop_depth": 2,
          "dependency_type": "VIEW_DEPENDENCY",
          "impact_status": "POTENTIAL_IMPACT",
          "dependency_path": "demo_company.customers -> demo_company.order_summary -> demo_company.sales_report",
          "reason": "Transitively depends on demo_company.order_summary."
        }
      ],
      "created_at": "2026-11-29T00:30:00.000Z"
    }
  }
  ```
- **400 / 404 / 422:** `VALIDATION_ERROR` (invalid `change_type`, missing required parameters), `ASSET_NOT_FOUND`, `COLUMN_NOT_FOUND`, `UNSUPPORTED_OPERATION_ON_VIEW`.
- **DB Operations (Transactional):**
  1. Validate target asset (and column if required) in `datatrace.assets` / `datatrace.asset_columns`.
  2. Execute `WITH RECURSIVE` downstream query over `datatrace.dependencies`, deduplicating by minimum `hop_depth`.
  3. Compute deterministic heuristic risk score + `CONFIRMED_FAILURE` vs. `POTENTIAL_IMPACT`.
  4. `BEGIN` -> `INSERT INTO datatrace.analysis_runs` -> bulk `INSERT INTO datatrace.impact_results` -> `COMMIT`.

---

## 7. Reports & Dashboard (`reportRoutes.js` -> `reportController.js` -> `reportService.js`)

> Dashboard statistics are intentionally served by the existing `report` controller and service (`reportRoutes.js`) rather than introducing a separate dashboard module.

### 7.1 `GET /api/reports`
- **Purpose:** Retrieve paginated history of past schema change analyses.
- **Query Params:**
  - `risk_level` (optional: `"LOW"` | `"MEDIUM"` | `"HIGH"`)
  - `change_type` (optional: one of the 6 supported change types)
  - `limit` (optional integer `1..100`, default `20`)
  - `offset` (optional integer `>= 0`, default `0`)
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "total": 12,
      "limit": 20,
      "offset": 0,
      "reports": [
        {
          "run_id": 12,
          "target_asset_name": "demo_company.customers",
          "target_column_name": "email",
          "change_type": "DROP_COLUMN",
          "risk_score": 55,
          "risk_level": "MEDIUM",
          "direct_impact_count": 1,
          "indirect_impact_count": 1,
          "total_impact_count": 2,
          "created_at": "2026-11-29T00:30:00.000Z"
        }
      ]
    }
  }
  ```
- **400 / 500:** Standard error envelope.
- **DB Operations:** Filtered `SELECT` + `COUNT(*)` on `datatrace.analysis_runs` ordered by `created_at DESC`.

### 7.2 `GET /api/reports/:id`
- **Purpose:** Retrieve full details and all impacted assets for a specific historical analysis run.
- **Path Params:** `id` (integer `run_id`).
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "run": {
        "run_id": 12,
        "target_asset_id": 1,
        "target_column_id": 2,
        "target_asset_name": "demo_company.customers",
        "target_column_name": "email",
        "change_type": "DROP_COLUMN",
        "proposed_details": {},
        "risk_score": 55,
        "risk_level": "MEDIUM",
        "direct_impact_count": 1,
        "indirect_impact_count": 1,
        "total_impact_count": 2,
        "summary": "...",
        "created_at": "2026-11-29T00:30:00.000Z"
      },
      "impacts": [
        {
          "impact_id": 31,
          "impacted_asset_id": 6,
          "impacted_asset_name": "demo_company.order_summary",
          "impacted_asset_type": "VIEW",
          "impact_scope": "DIRECT",
          "hop_depth": 1,
          "dependency_type": "VIEW_DEPENDENCY",
          "impact_status": "CONFIRMED_FAILURE",
          "dependency_path": "demo_company.customers -> demo_company.order_summary",
          "reason": "..."
        }
      ]
    }
  }
  ```
- **400 / 404:** `INVALID_REPORT_ID` / `REPORT_NOT_FOUND`.
- **DB Operations:** `SELECT` from `datatrace.analysis_runs` and `datatrace.impact_results` ordered by `hop_depth ASC, impacted_asset_name ASC`.

### 7.3 `GET /api/dashboard`
- **Purpose:** Return aggregate statistics, risk distribution, most-depended-upon assets, and recent analyses for `Dashboard.jsx`. Mounted in `server.js` (or routed cleanly to `reportController.getDashboardStats`).
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "asset_stats": {
        "total_assets": 7,
        "tables": 5,
        "views": 2,
        "total_columns": 42
      },
      "dependency_stats": {
        "total_dependencies": 11,
        "foreign_keys": 4,
        "view_dependencies": 7
      },
      "analysis_stats": {
        "total_runs": 12,
        "risk_distribution": {
          "LOW": 4,
          "MEDIUM": 5,
          "HIGH": 3
        }
      },
      "top_critical_assets": [
        {
          "asset_id": 3,
          "asset_name": "orders",
          "asset_type": "TABLE",
          "downstream_count": 4
        }
      ],
      "recent_runs": []
    }
  }
  ```
- **500:** Standard error envelope.
- **DB Operations:** Query `datatrace.v_dashboard_summary`, top assets via `GROUP BY` + `ORDER BY downstream_count DESC LIMIT 5`, and recent 5 rows from `datatrace.analysis_runs`.

---

## 8. Schema Change Simulation Specification (Proposed)

### 8.1 Non-Destructive Guarantee
All simulations are **strictly read-only** against the `demo_company` schema. The backend **must never** execute `ALTER TABLE`, `DROP TABLE`, `ALTER VIEW`, or `DROP VIEW` during `/api/impact/analyze`.

### 8.2 Supported Change Types & Validation Rules

| Change Type | Allowed Asset Type | Column Required? | Required `proposed_details` | Validation Rules |
| :--- | :--- | :--- | :--- | :--- |
| `ADD_COLUMN` | `TABLE` | No (`target_column_id` omitted) | `new_column_name`, `new_data_type` | `new_column_name` must not already exist on target asset. |
| `DROP_COLUMN` | `TABLE` | Yes | None | `target_column_id` must belong to `target_asset_id`. |
| `RENAME_COLUMN` | `TABLE` | Yes | `new_name` | `new_name` must differ from current name and not collide with existing columns on the table. |
| `CHANGE_COLUMN_TYPE` | `TABLE` | Yes | `new_data_type` | `new_data_type` must be a non-empty valid PostgreSQL type string differing from current type. |
| `DROP_TABLE` | `TABLE` | No | None | `target_asset_id` must be an active `TABLE`. |
| `RENAME_TABLE` | `TABLE` | No | `new_name` | `new_name` must differ from `asset_name` and not collide within `schema_name`. |

### 8.3 Confirmed Dependency Failures vs. Potential Impacts
PostgreSQL tracks views and foreign-key constraints internally by **object OID**, not just raw object names:
- **`DROP_TABLE` / `DROP_COLUMN`:**
  - Direct dependent views referencing the dropped table/column (or tables with FKs referencing a dropped table/PK) are classified as **`CONFIRMED_FAILURE`** (PostgreSQL rejects the DDL without `CASCADE`).
  - Transitive views (`hop_depth > 1`) are classified as **`CONFIRMED_FAILURE`** when chained via dependent views or **`POTENTIAL_IMPACT`** when chained only through FK-connected tables.
- **`CHANGE_COLUMN_TYPE`:**
  - Direct dependent views or FK-referencing tables (type mismatch on referenced PK/FK column) are classified as **`CONFIRMED_FAILURE`** when incompatible or **`POTENTIAL_IMPACT`** for indirect downstream views.
- **`RENAME_TABLE` / `RENAME_COLUMN`:**
  - PostgreSQL automatically updates internal OID references so existing views and FKs keep functioning inside the database; however, stored SQL definitions, external queries, ETL scripts, and application code referencing the old name can break. Therefore, downstream assets are classified as **`POTENTIAL_IMPACT`** rather than `CONFIRMED_FAILURE`.
- **`ADD_COLUMN`:**
  - Non-breaking at the PostgreSQL catalog level; downstream assets (if any) are classified as **`POTENTIAL_IMPACT`** (e.g., if views or consumers rely on column order or `SELECT *`).

---

## 9. Rule-Based Risk Scoring Specification (Proposed)

> **Disclaimer:** This scoring model is a **deterministic rule-based heuristic assessment** for DBMS educational and analytical purposes. It is **not** a trained AI/ML model and **not** a guaranteed runtime failure prediction.

### 9.1 Formula

$$\text{Raw Score} = \text{Base}(\text{change\_type}) + \text{PK\_Penalty} + (10 \times N_{\text{direct}}) + (5 \times N_{\text{indirect}})$$

$$\text{Risk Score} = \min(100,\ \text{Raw Score})$$

Where:
- **Base Scores:**
  - `ADD_COLUMN`: `5`
  - `RENAME_COLUMN`: `25`
  - `RENAME_TABLE`: `25`
  - `CHANGE_COLUMN_TYPE`: `30`
  - `DROP_COLUMN`: `40`
  - `DROP_TABLE`: `50`
- **Primary Key Penalty (`PK_Penalty`):**
  - `+25` if `target_column` has `is_primary_key = true` (or if `change_type` is `DROP_TABLE` / `RENAME_TABLE` and the target table has a primary key).
  - `0` otherwise.
- **Downstream Impact Weights:**
  - `+10` per **unique direct** impacted asset (`hop_depth = 1`).
  - `+5` per **unique indirect** impacted asset (`hop_depth > 1`).
- **Maximum Score:** `100` (capped).

### 9.2 Risk Levels

| Risk Level | Score Range | Interpretation |
| :--- | :--- | :--- |
| `LOW` | `0 – 29` | Minimal or non-breaking impact |
| `MEDIUM` | `30 – 59` | Moderate downstream impact; review dependent objects before applying |
| `HIGH` | `60 – 100` | Severe or widespread breaking impact across keys/views; migration plan required |
