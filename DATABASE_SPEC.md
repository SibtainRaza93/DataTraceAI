# DataTrace AI — Database Specification (`DATABASE_SPEC.md`)

> **Status:** **PROPOSED SPECIFICATION — PENDING TEAM APPROVAL**  
> All schemas, tables, columns, views, functions, and triggers defined in this document are proposed designs for team alignment across the Database, Backend, and Frontend branches. They are **not yet implemented** in `database/*.sql`.

---

## 1. Overview & Architecture

- **Target DBMS:** PostgreSQL 18 (administered via pgAdmin 4 / `psql`)
- **Database Name:** `datatrace_db`
- **Connection Model:** Single configured local PostgreSQL connection (`pg.Pool` via `backend/config/db.js`)
- **Architecture Principle:** Normalized relational metadata storage (`datatrace` schema) paired with a realistic target enterprise schema (`demo_company` schema) inside `datatrace_db`. All backend interactions use raw parameterized SQL via `pg` (no ORM).

### Schema Separation

| Schema | Purpose | Ownership / Usage |
| :--- | :--- | :--- |
| `datatrace` | Application metadata, discovered catalog snapshots, dependency edges, and impact analysis history | Read/written by Backend REST API (`pg`) |
| `demo_company` | Realistic target business database used for live schema discovery, lineage extraction, and non-destructive simulation | Inspected read-only by discovery queries; seeded via `sample_data.sql` |

> **Important PostgreSQL `search_path` Rule:** Because PostgreSQL defaults `search_path` to `"$user", public`, all application SQL queries **must explicitly schema-qualify** tables and views (e.g., `datatrace.assets`, `demo_company.orders`). Schema discovery queries must explicitly filter for target schemas (default `demo_company`) and exclude `datatrace`, `pg_catalog`, and `information_schema`.

---

## 2. Entity-Relationship Diagram (Proposed)

```mermaid
erDiagram
    DATATRACE_ASSETS {
        serial asset_id PK
        varchar schema_name
        varchar asset_name
        varchar asset_type
        boolean is_active
        text description
        timestamptz discovered_at
        timestamptz updated_at
    }

    DATATRACE_ASSET_COLUMNS {
        serial column_id PK
        integer asset_id FK
        varchar column_name
        varchar data_type
        boolean is_nullable
        boolean is_primary_key
        boolean is_foreign_key
        text column_default
        integer ordinal_position
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    DATATRACE_DEPENDENCIES {
        serial dependency_id PK
        integer source_asset_id FK
        integer target_asset_id FK
        integer source_column_id FK
        integer target_column_id FK
        varchar dependency_type
        varchar constraint_name
        varchar confidence
        timestamptz created_at
    }

    DATATRACE_ANALYSIS_RUNS {
        serial run_id PK
        integer target_asset_id FK
        integer target_column_id FK
        varchar target_asset_name
        varchar target_column_name
        varchar change_type
        jsonb proposed_details
        integer risk_score
        varchar risk_level
        integer direct_impact_count
        integer indirect_impact_count
        integer total_impact_count
        text summary
        timestamptz created_at
    }

    DATATRACE_IMPACT_RESULTS {
        serial impact_id PK
        integer run_id FK
        integer impacted_asset_id FK
        varchar impacted_asset_name
        varchar impacted_asset_type
        varchar impact_scope
        integer hop_depth
        varchar dependency_type
        varchar impact_status
        text dependency_path
        text reason
        timestamptz created_at
    }

    DEMO_CUSTOMERS {
        serial customer_id PK
        varchar full_name
        varchar email
        varchar phone
        varchar city
        varchar status
        timestamptz created_at
    }

    DEMO_PRODUCTS {
        serial product_id PK
        varchar sku
        varchar product_name
        varchar category
        numeric unit_price
        integer stock_quantity
        boolean is_active
        timestamptz created_at
    }

    DEMO_ORDERS {
        serial order_id PK
        integer customer_id FK
        timestamptz order_date
        varchar order_status
        numeric total_amount
    }

    DEMO_ORDER_ITEMS {
        serial order_item_id PK
        integer order_id FK
        integer product_id FK
        integer quantity
        numeric unit_price
    }

    DEMO_PAYMENTS {
        serial payment_id PK
        integer order_id FK
        timestamptz payment_date
        varchar payment_method
        numeric amount
        varchar payment_status
    }

    DATATRACE_ASSETS ||--o{ DATATRACE_ASSET_COLUMNS : "has columns"
    DATATRACE_ASSETS ||--o{ DATATRACE_DEPENDENCIES : "upstream source"
    DATATRACE_ASSETS ||--o{ DATATRACE_DEPENDENCIES : "downstream target"
    DATATRACE_ASSET_COLUMNS ||--o{ DATATRACE_DEPENDENCIES : "source column"
    DATATRACE_ASSET_COLUMNS ||--o{ DATATRACE_DEPENDENCIES : "target column"
    DATATRACE_ASSETS ||--o{ DATATRACE_ANALYSIS_RUNS : "analyzed asset"
    DATATRACE_ASSET_COLUMNS ||--o{ DATATRACE_ANALYSIS_RUNS : "analyzed column"
    DATATRACE_ANALYSIS_RUNS ||--o{ DATATRACE_IMPACT_RESULTS : "produces impacts"
    DATATRACE_ASSETS ||--o{ DATATRACE_IMPACT_RESULTS : "impacted asset"

    DEMO_CUSTOMERS ||--o{ DEMO_ORDERS : "places"
    DEMO_ORDERS ||--o{ DEMO_ORDER_ITEMS : "contains"
    DEMO_PRODUCTS ||--o{ DEMO_ORDER_ITEMS : "ordered in"
    DEMO_ORDERS ||--o{ DEMO_PAYMENTS : "paid by"
```

---

## 3. Proposed Schema 1: `datatrace` (Application Metadata)

### 3.1 `datatrace.assets`

- **Purpose:** Stores discovered tables and views from the target schema (`demo_company`). Preserves stable `asset_id` values across repeated metadata syncs via `(schema_name, asset_name)` upserts and soft-deactivation (`is_active = FALSE`) so historical `analysis_runs` remain intact.

| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `asset_id` | `SERIAL` | `PRIMARY KEY` | Stable surrogate identifier |
| `schema_name` | `VARCHAR(100)` | `NOT NULL DEFAULT 'demo_company'` | Schema containing the object |
| `asset_name` | `VARCHAR(150)` | `NOT NULL` | Table or view name |
| `asset_type` | `VARCHAR(30)` | `NOT NULL`, `CHECK (asset_type IN ('TABLE', 'VIEW'))` | Object classification |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | `FALSE` if object was removed from target schema in a later sync |
| `description` | `TEXT` | `NULL` | Optional PostgreSQL `obj_description` or user note |
| `discovered_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Initial discovery timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last sync/update timestamp |

- **Unique Constraints:** `CONSTRAINT uq_assets_schema_name UNIQUE (schema_name, asset_name)`
- **Indexes:**
  - `idx_assets_schema_type` on `(schema_name, asset_type)`
  - `idx_assets_active` on `(is_active)`
- **Relationships:** Referenced by `asset_columns`, `dependencies` (as `source_asset_id` and `target_asset_id`), `analysis_runs`, and `impact_results`.

---

### 3.2 `datatrace.asset_columns`

- **Purpose:** Stores column-level metadata for each asset in `datatrace.assets`, preserving `column_id` across syncs.

| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `column_id` | `SERIAL` | `PRIMARY KEY` | Stable column identifier |
| `asset_id` | `INTEGER` | `NOT NULL`, `REFERENCES datatrace.assets(asset_id) ON DELETE CASCADE` | Owning table/view |
| `column_name` | `VARCHAR(150)` | `NOT NULL` | Column name |
| `data_type` | `VARCHAR(100)` | `NOT NULL` | Formatted PostgreSQL type (e.g., `integer`, `varchar(150)`, `numeric(10,2)`) |
| `is_nullable` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | `TRUE` if column allows `NULL` |
| `is_primary_key` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` if part of the asset's primary key |
| `is_foreign_key` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` if part of a foreign-key constraint |
| `column_default` | `TEXT` | `NULL` | Column default expression from `information_schema` |
| `ordinal_position` | `INTEGER` | `NOT NULL`, `CHECK (ordinal_position > 0)` | 1-based column position |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | `FALSE` if column was dropped in a later sync |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Initial discovery timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last sync/update timestamp |

- **Unique Constraints:** `CONSTRAINT uq_asset_columns_asset_col UNIQUE (asset_id, column_name)`
- **Indexes:**
  - `idx_asset_columns_asset_id` on `(asset_id)`
  - `idx_asset_columns_pk` on `(asset_id, is_primary_key)`

---

### 3.3 `datatrace.dependencies`

- **Purpose:** Stores directed lineage edges from upstream provider (`source_asset_id`) to downstream dependent (`target_asset_id`), explicitly distinguishing foreign-key relationships from view dependencies and tracking relevant column links.
  - *Direction convention:*
    - **Foreign key:** If `orders.customer_id` references `customers.customer_id`, then `source_asset_id = customers` (upstream referenced table) and `target_asset_id = orders` (downstream referencing table).
    - **View dependency:** If `order_summary` selects from `orders`, then `source_asset_id = orders` (upstream source) and `target_asset_id = order_summary` (downstream view).

| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `dependency_id` | `SERIAL` | `PRIMARY KEY` | Edge identifier |
| `source_asset_id` | `INTEGER` | `NOT NULL`, `REFERENCES datatrace.assets(asset_id) ON DELETE CASCADE` | Upstream referenced table/view |
| `target_asset_id` | `INTEGER` | `NOT NULL`, `REFERENCES datatrace.assets(asset_id) ON DELETE CASCADE` | Downstream dependent table/view |
| `source_column_id` | `INTEGER` | `NULL`, `REFERENCES datatrace.asset_columns(column_id) ON DELETE CASCADE` | Upstream column (when applicable) |
| `target_column_id` | `INTEGER` | `NULL`, `REFERENCES datatrace.asset_columns(column_id) ON DELETE CASCADE` | Downstream column (when applicable) |
| `dependency_type` | `VARCHAR(30)` | `NOT NULL`, `CHECK (dependency_type IN ('FOREIGN_KEY', 'VIEW_DEPENDENCY'))` | Distinguishes FK constraints from view dependencies |
| `constraint_name` | `VARCHAR(150)` | `NULL` | PostgreSQL FK constraint name (for `FOREIGN_KEY` edges) |
| `confidence` | `VARCHAR(20)` | `NOT NULL DEFAULT 'CONFIRMED'`, `CHECK (confidence IN ('CONFIRMED', 'POTENTIAL'))` | Catalog-verified vs. inferred link |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Edge creation timestamp |

- **Check Constraints:**
  - `CONSTRAINT chk_dep_no_self_loop CHECK (source_asset_id <> target_asset_id)`
- **Unique Constraints (PostgreSQL 15+ / 18):**
  - `CONSTRAINT uq_dependencies_edge UNIQUE NULLS NOT DISTINCT (source_asset_id, target_asset_id, source_column_id, target_column_id, dependency_type)` — prevents duplicate edges even when column IDs are `NULL`.
- **Indexes:**
  - `idx_dependencies_source` on `(source_asset_id)`
  - `idx_dependencies_target` on `(target_asset_id)`
  - `idx_dependencies_type` on `(dependency_type)`
  - `idx_dependencies_cols` on `(source_column_id, target_column_id)`

---

### 3.4 `datatrace.analysis_runs`

- **Purpose:** Persists every simulated schema change analysis, including target metadata snapshots, heuristic risk score, risk level, impact counts, and summary.

| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `run_id` | `SERIAL` | `PRIMARY KEY` | Analysis run identifier |
| `target_asset_id` | `INTEGER` | `NOT NULL`, `REFERENCES datatrace.assets(asset_id) ON DELETE RESTRICT` | Target asset analyzed |
| `target_column_id` | `INTEGER` | `NULL`, `REFERENCES datatrace.asset_columns(column_id) ON DELETE SET NULL` | Target column (for column-level changes) |
| `target_asset_name` | `VARCHAR(255)` | `NOT NULL` | Snapshot (`schema.asset`) preserved for historical reports |
| `target_column_name` | `VARCHAR(150)` | `NULL` | Snapshot of column name |
| `change_type` | `VARCHAR(30)` | `NOT NULL`, `CHECK (change_type IN ('ADD_COLUMN', 'DROP_COLUMN', 'RENAME_COLUMN', 'CHANGE_COLUMN_TYPE', 'DROP_TABLE', 'RENAME_TABLE'))` | Simulated schema change operation |
| `proposed_details` | `JSONB` | `NULL` | Proposed parameters (e.g., `{"new_name": "...", "new_data_type": "..."}`) |
| `risk_score` | `INTEGER` | `NOT NULL`, `CHECK (risk_score BETWEEN 0 AND 100)` | Deterministic heuristic score (0–100) |
| `risk_level` | `VARCHAR(10)` | `NOT NULL`, `CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH'))` | Heuristic risk tier |
| `direct_impact_count` | `INTEGER` | `NOT NULL DEFAULT 0`, `CHECK (direct_impact_count >= 0)` | Count of unique direct impacted assets |
| `indirect_impact_count` | `INTEGER` | `NOT NULL DEFAULT 0`, `CHECK (indirect_impact_count >= 0)` | Count of unique indirect impacted assets |
| `total_impact_count` | `INTEGER` | `NOT NULL DEFAULT 0`, `CHECK (total_impact_count >= 0)` | `direct_impact_count + indirect_impact_count` |
| `summary` | `TEXT` | `NOT NULL` | Human-readable analysis summary |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Execution timestamp |

- **Check Constraints:**
  - `CONSTRAINT chk_analysis_total_count CHECK (total_impact_count = direct_impact_count + indirect_impact_count)`
- **Indexes:**
  - `idx_analysis_runs_target_asset` on `(target_asset_id)`
  - `idx_analysis_runs_risk_level` on `(risk_level)`
  - `idx_analysis_runs_created_at` on `(created_at DESC)`

---

### 3.5 `datatrace.impact_results`

- **Purpose:** Stores each unique direct or indirect impacted asset found during an `analysis_runs` simulation, distinguishing confirmed dependency failures from potential impacts.

| Column | Data Type | Constraints & Defaults | Description |
| :--- | :--- | :--- | :--- |
| `impact_id` | `SERIAL` | `PRIMARY KEY` | Impact row identifier |
| `run_id` | `INTEGER` | `NOT NULL`, `REFERENCES datatrace.analysis_runs(run_id) ON DELETE CASCADE` | Parent analysis run |
| `impacted_asset_id` | `INTEGER` | `NOT NULL`, `REFERENCES datatrace.assets(asset_id) ON DELETE RESTRICT` | Downstream affected asset |
| `impacted_asset_name` | `VARCHAR(255)` | `NOT NULL` | Snapshot (`schema.asset`) |
| `impacted_asset_type` | `VARCHAR(30)` | `NOT NULL`, `CHECK (impacted_asset_type IN ('TABLE', 'VIEW'))` | Snapshot of impacted asset type |
| `impact_scope` | `VARCHAR(15)` | `NOT NULL`, `CHECK (impact_scope IN ('DIRECT', 'INDIRECT'))` | `DIRECT` (`hop_depth = 1`) or `INDIRECT` (`hop_depth > 1`) |
| `hop_depth` | `INTEGER` | `NOT NULL`, `CHECK (hop_depth >= 1)` | Shortest traversal distance from target asset |
| `dependency_type` | `VARCHAR(30)` | `NOT NULL`, `CHECK (dependency_type IN ('FOREIGN_KEY', 'VIEW_DEPENDENCY'))` | Primary dependency mechanism along shortest path |
| `impact_status` | `VARCHAR(25)` | `NOT NULL`, `CHECK (impact_status IN ('CONFIRMED_FAILURE', 'POTENTIAL_IMPACT'))` | Confirmed catalog breakage vs. potential downstream impact |
| `dependency_path` | `TEXT` | `NOT NULL` | Readable lineage path (e.g., `demo_company.customers -> demo_company.orders -> demo_company.order_summary`) |
| `reason` | `TEXT` | `NOT NULL` | Explanation of why this asset is impacted |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |

- **Unique Constraints:** `CONSTRAINT uq_impact_results_run_asset UNIQUE (run_id, impacted_asset_id)` — enforces deduplication so each impacted asset appears at most once per run (keeping minimum `hop_depth`).
- **Check Constraints:**
  - `CONSTRAINT chk_impact_scope_depth CHECK ((impact_scope = 'DIRECT' AND hop_depth = 1) OR (impact_scope = 'INDIRECT' AND hop_depth > 1))`
- **Indexes:**
  - `idx_impact_results_run_id` on `(run_id)`
  - `idx_impact_results_asset_id` on `(impacted_asset_id)`
  - `idx_impact_results_scope` on `(run_id, impact_scope)`

---

## 4. Proposed Schema 2: `demo_company` (Target Business Database)

### 4.1 Business Tables

1. **`demo_company.customers`**
   - `customer_id` `SERIAL PRIMARY KEY`
   - `full_name` `VARCHAR(120) NOT NULL`
   - `email` `VARCHAR(150) NOT NULL UNIQUE`
   - `phone` `VARCHAR(30)`
   - `city` `VARCHAR(80) NOT NULL`
   - `status` `VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE'))`
   - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`
2. **`demo_company.products`**
   - `product_id` `SERIAL PRIMARY KEY`
   - `sku` `VARCHAR(50) NOT NULL UNIQUE`
   - `product_name` `VARCHAR(150) NOT NULL`
   - `category` `VARCHAR(80) NOT NULL`
   - `unit_price` `NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0)`
   - `stock_quantity` `INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0)`
   - `is_active` `BOOLEAN NOT NULL DEFAULT TRUE`
   - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`
3. **`demo_company.orders`**
   - `order_id` `SERIAL PRIMARY KEY`
   - `customer_id` `INTEGER NOT NULL REFERENCES demo_company.customers(customer_id) ON DELETE RESTRICT`
   - `order_date` `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`
   - `order_status` `VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (order_status IN ('PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'))`
   - `total_amount` `NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0)`
   - Indexes: `idx_demo_orders_customer_id` on `(customer_id)`, `idx_demo_orders_status` on `(order_status)`
4. **`demo_company.order_items`**
   - `order_item_id` `SERIAL PRIMARY KEY`
   - `order_id` `INTEGER NOT NULL REFERENCES demo_company.orders(order_id) ON DELETE CASCADE`
   - `product_id` `INTEGER NOT NULL REFERENCES demo_company.products(product_id) ON DELETE RESTRICT`
   - `quantity` `INTEGER NOT NULL CHECK (quantity > 0)`
   - `unit_price` `NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0)`
   - Unique: `uq_demo_order_items_order_product UNIQUE (order_id, product_id)`
   - Indexes: `idx_demo_order_items_order_id` on `(order_id)`, `idx_demo_order_items_product_id` on `(product_id)`
5. **`demo_company.payments`**
   - `payment_id` `SERIAL PRIMARY KEY`
   - `order_id` `INTEGER NOT NULL REFERENCES demo_company.orders(order_id) ON DELETE RESTRICT`
   - `payment_date` `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`
   - `payment_method` `VARCHAR(30) NOT NULL CHECK (payment_method IN ('CARD', 'UPI', 'BANK_TRANSFER', 'CASH'))`
   - `amount` `NUMERIC(12,2) NOT NULL CHECK (amount > 0)`
   - `payment_status` `VARCHAR(20) NOT NULL DEFAULT 'PAID' CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED'))`
   - Index: `idx_demo_payments_order_id` on `(order_id)`

### 4.2 Dependent Views (Multi-Level Lineage)

1. **`demo_company.order_summary` (`VIEW`):**
   - Joins `demo_company.orders`, `demo_company.customers`, `demo_company.order_items`, and `demo_company.payments` to expose `order_id`, `order_date`, `order_status`, `customer_id`, `customer_name`, `customer_city`, `item_count`, `computed_subtotal`, and `payment_status`.
   - **Direct dependencies (`hop_depth = 1`):** `orders`, `customers`, `order_items`, `payments`.
2. **`demo_company.sales_report` (`VIEW`):**
   - Queries **`demo_company.order_summary`** (view-on-view dependency) aggregated by `customer_city` and `DATE_TRUNC('month', order_date)` to compute `total_orders`, `paid_orders`, and `total_revenue`.
   - **Multi-level impact example:** A breaking change to `demo_company.products` or `demo_company.payments` directly impacts `order_items`/`order_summary` (`hop_depth = 1`) and indirectly impacts `demo_company.sales_report` (`hop_depth = 2`).

---

## 5. Additional Database Requirements

### Part A — Essential MVP Requirements

1. **Sample Data (`database/sample_data.sql`):**
   - Seed realistic records into `demo_company` (e.g., 5–10 customers, 8–12 products, 8–12 orders, 15–20 order items, 8–12 payments) so views and analytics return meaningful data.
2. **Schema Discovery (`database/discovery_queries.sql`):**
   - Must query `information_schema` and `pg_catalog` for a target schema (`$1`, default `'demo_company'`):
     - **Tables & Views:** `information_schema.tables` (filtering `table_type IN ('BASE TABLE', 'VIEW')`).
     - **Columns & Types:** `information_schema.columns` (`column_name`, `data_type`, `is_nullable`, `column_default`, `ordinal_position`).
     - **Primary Keys & Foreign Keys:** `information_schema.table_constraints`, `information_schema.key_column_usage`, and `information_schema.constraint_column_usage` (or `pg_catalog.pg_constraint` + `pg_attribute`) to identify PK columns and FK `source -> target` column mappings.
     - **View Dependencies:** `pg_catalog.pg_depend` + `pg_catalog.pg_rewrite` + `pg_catalog.pg_class` + `pg_catalog.pg_namespace` (for reliable table/view-to-view edges) supplemented by `information_schema.view_column_usage` for column-level view references.
3. **Recursive CTE Queries (Lineage & Impact Traversal):**
   - Must use `WITH RECURSIVE` over `datatrace.dependencies`:
     - Track `visited_path INTEGER[]` (cycle prevention: `WHERE NOT (d.target_asset_id = ANY(t.visited_path))`).
     - Track `hop_depth` starting at `1`, with a safety cap (e.g., `hop_depth < 10`).
     - Deduplicate multiple paths to the same downstream asset using `MIN(hop_depth)` (or `DISTINCT ON (impacted_asset_id) ... ORDER BY impacted_asset_id, hop_depth ASC`) so an asset reachable at both depth 1 and depth 2 is classified once as `DIRECT` (`hop_depth = 1`).
4. **Dashboard Views (`database/views.sql`):**
   - `datatrace.v_asset_overview`: Joins `assets`, `asset_columns`, and dependency counts (`upstream_count`, `downstream_count`).
   - `datatrace.v_dashboard_summary`: Aggregates total active assets, tables vs. views count, FK vs. view dependency counts, total analysis runs, and `LOW`/`MEDIUM`/`HIGH` risk breakdown.
5. **SQL Execution Order (`database/README.md`):**
   - Document clean build order:
     1. `schema.sql` (`datatrace` schema, tables, constraints, indexes)
     2. `demo_company.sql` (`demo_company` schema, tables, constraints, indexes, views)
     3. `functions.sql` (stored & trigger functions)
     4. `triggers.sql` (triggers on `datatrace` tables)
     5. `views.sql` (`datatrace` reporting/dashboard views)
     6. `sample_data.sql` (`demo_company` seed data)
     7. `roles.sql` (optional role grants after objects exist)
   - On-demand reference scripts (not run during schema init): `discovery_queries.sql`, `joins.sql`, `transactions.sql`.

### Part B — Optional / DBMS Demonstration Enhancements (Non-Blocking for MVP)

1. **Joins & Aggregation Queries (`database/joins.sql`):**
   - Reference queries using `INNER JOIN`, `LEFT JOIN`, subqueries, `GROUP BY`, and `HAVING` (e.g., finding high-fanout assets with `HAVING COUNT(d.target_asset_id) >= 2`).
2. **SQL Functions (`database/functions.sql`):**
   - `datatrace.fn_classify_risk(score INTEGER) RETURNS VARCHAR`: maps `0–29` -> `'LOW'`, `30–59` -> `'MEDIUM'`, `60–100` -> `'HIGH'`.
   - `datatrace.fn_touch_updated_at() RETURNS TRIGGER`: sets `NEW.updated_at = CURRENT_TIMESTAMP`.
3. **Triggers (`database/triggers.sql`):**
   - `BEFORE UPDATE` triggers on `datatrace.assets` and `datatrace.asset_columns` invoking `datatrace.fn_touch_updated_at()`.
4. **Transactions (`database/transactions.sql`):**
   - Educational script demonstrating `BEGIN`, `SAVEPOINT`, `ROLLBACK TO SAVEPOINT`, `COMMIT`, and `ROLLBACK` (e.g., simulated metadata sync or analysis rollback).
5. **Roles & Permissions (`database/roles.sql`):**
   - Least-privilege role examples (e.g., read-only metadata viewer vs. app read/write role). Keep `GRANT` statements after object creation so script execution does not fail on missing objects.
