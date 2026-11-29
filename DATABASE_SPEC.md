# DataTrace AI — Database Specification

## 1. Database Architecture Overview

DataTrace AI uses a **PostgreSQL-only two-database architecture** running on PostgreSQL 19.0 (`localhost:5432`, compatible with PostgreSQL 15+) to enforce strict separation between application metadata and inspected target databases:

| Database | Purpose | Backend Role | Access Level |
| :--- | :--- | :--- | :--- |
| `datatrace_db` | Internal application database storing registered PostgreSQL sources, discovered metadata, lineage edges, simulated changes, risk assessments, impacted assets, audit logs, and Phase 2 SQL modules (`functions.sql`, `joins.sql`, `transactions.sql`, `triggers.sql`, `views.sql`). | `datatrace_app` | Controlled Read/Write (`SELECT`, `INSERT`, `UPDATE`, `DELETE` on 7 core tables; append-only `SELECT`, `INSERT` on `audit_logs`; `SELECT`-only on the 7 reporting views; `EXECUTE` on 4 database functions; sequence `USAGE`/`SELECT`; no DDL, no ownership) |
| `ecommerce_db` | Fictional e-commerce demonstration target database used for PostgreSQL schema discovery, dependency graph construction, and non-destructive impact simulation. | `datatrace_reader` | Strictly Read-Only (`SELECT` on tables/views and catalog metadata; no writes, no DDL, no ownership) |

> **Scope Note**: Target source connectivity is **PostgreSQL-only** (`db_engine = 'POSTGRESQL'`) for dynamic registration and schema discovery. The schema layer is complemented by implemented and standalone-verified Phase 2 SQL modules in `database/` ([functions.sql](database/functions.sql), [joins.sql](database/joins.sql), [transactions.sql](database/transactions.sql), [triggers.sql](database/triggers.sql), and [views.sql](database/views.sql)) without changing the agreed application scope.

### Core Architectural Principles

1. **Non-Invasive Discovery**: Schema discovery queries only `pg_catalog` and `information_schema` in `ecommerce_db`. It never queries business records (`SELECT * FROM customers`, etc.).
2. **Non-Destructive Simulation**: Proposed schema changes (`ADD_COLUMN`, `DELETE_COLUMN`, `RENAME_COLUMN`, `MODIFY_TYPE`) are recorded and evaluated in `datatrace_db` using metadata and graph traversal. They are **never** executed against `ecommerce_db`.
3. **Zero Plaintext Passwords in Database**: `data_sources` stores a `credential_env_key` (for example `TARGET_DB_PASSWORD`) instead of a password. The Node.js backend must validate `credential_env_key` against an explicit allowlist of approved target password variables before reading `process.env`.
4. **History Preservation Across Refreshes**: Live assets use soft-deactivation (`is_active`, `deactivated_at`), manual dependencies (`MANUAL`) are never deactivated by discovery refresh, and simulation tables store snapshot fields with `ON DELETE SET NULL` foreign keys.

---

## 2. Entity-Relationship Diagrams

### 2.1 Internal Application Database (`datatrace_db`)

```mermaid
erDiagram
    data_sources ||--o{ data_assets : registers
    data_sources ||--o{ proposed_changes : scopes
    data_sources ||--o{ audit_logs : logs

    data_assets ||--o{ asset_columns : contains
    data_assets ||--o{ asset_dependencies : upstream_in
    data_assets ||--o{ asset_dependencies : downstream_in
    data_assets ||--o{ proposed_changes : targets
    data_assets ||--o{ impacted_assets : referenced_by

    asset_columns ||--o{ proposed_changes : targets_column

    proposed_changes ||--|| risk_assessments : produces
    risk_assessments ||--o{ impacted_assets : records

    data_sources {
        integer source_id PK
        varchar source_name UK
        varchar db_engine
        varchar host
        integer port
        varchar database_name
        varchar default_schema
        varchar db_username
        varchar credential_env_key
        varchar ssl_mode
        boolean is_read_only
        varchar status
        timestamptz last_connected_at
        timestamptz last_discovered_at
        timestamptz created_at
        timestamptz updated_at
    }

    data_assets {
        integer asset_id PK
        integer source_id FK
        varchar schema_name
        varchar asset_name
        varchar asset_type
        varchar criticality
        text description
        text view_definition
        boolean is_active
        timestamptz discovered_at
        timestamptz last_seen_at
        timestamptz deactivated_at
        timestamptz created_at
        timestamptz updated_at
    }

    asset_columns {
        integer column_id PK
        integer asset_id FK
        varchar column_name
        integer ordinal_position
        varchar data_type
        varchar udt_name
        integer character_maximum_length
        integer numeric_precision
        integer numeric_scale
        boolean is_nullable
        text column_default
        boolean is_primary_key
        boolean is_unique
        boolean is_foreign_key
        varchar fk_constraint_name
        varchar referenced_schema
        varchar referenced_table
        varchar referenced_column
        boolean is_active
        timestamptz last_seen_at
        timestamptz deactivated_at
    }

    asset_dependencies {
        integer dependency_id PK
        integer source_id FK
        integer upstream_asset_id FK
        integer downstream_asset_id FK
        varchar dependency_type
        varchar constraint_name
        jsonb column_mappings
        varchar confidence_level
        text description
        boolean is_active
        timestamptz last_seen_at
    }

    proposed_changes {
        integer change_id PK
        integer source_id FK
        varchar source_name_snapshot
        integer target_asset_id FK
        varchar target_schema_name
        varchar target_asset_name
        integer target_column_id FK
        varchar target_column_name
        varchar change_type
        jsonb change_details
        text rationale
        varchar proposed_by
        varchar status
        timestamptz created_at
    }

    risk_assessments {
        integer assessment_id PK
        integer change_id FK
        integer risk_score
        varchar risk_level
        integer direct_impact_count
        integer indirect_impact_count
        integer total_impact_count
        integer max_traversal_depth
        jsonb score_breakdown
        jsonb recommendations
        text summary
        timestamptz assessed_at
    }

    impacted_assets {
        integer impact_id PK
        integer assessment_id FK
        integer asset_id FK
        varchar asset_schema_name
        varchar asset_name
        varchar asset_type_snapshot
        varchar criticality_snapshot
        varchar impact_type
        integer hop_distance
        jsonb dependency_path
        text impact_reason
        timestamptz created_at
    }

    audit_logs {
        integer log_id PK
        integer source_id FK
        varchar event_type
        varchar entity_type
        integer entity_id
        varchar actor
        text action_summary
        jsonb details
        timestamptz created_at
    }
```

### 2.2 Target Demo Database (`ecommerce_db`)

```mermaid
erDiagram
    customers ||--o{ orders : places
    categories ||--o{ categories : parent_of
    categories ||--o{ products : classifies
    orders ||--|{ order_items : contains
    products ||--o{ order_items : ordered_in
    orders ||--o{ payments : paid_by
    orders ||--o{ shipments : fulfilled_by

    customers {
        integer customer_id PK
        varchar customer_code UK
        varchar first_name
        varchar last_name
        varchar email UK
        varchar phone
        varchar city
        varchar state
        varchar country
        varchar account_status
        timestamptz created_at
    }

    categories {
        integer category_id PK
        varchar category_code UK
        varchar category_name UK
        text description
        integer parent_category_id FK
        boolean is_active
        timestamptz created_at
    }

    products {
        integer product_id PK
        varchar sku UK
        varchar product_name
        integer category_id FK
        numeric unit_price
        integer stock_quantity
        boolean is_active
        timestamptz created_at
    }

    orders {
        integer order_id PK
        varchar order_number UK
        integer customer_id FK
        varchar order_status
        timestamptz order_date
        numeric subtotal_amount
        numeric tax_amount
        numeric shipping_fee
        numeric total_amount
        varchar shipping_address
    }

    order_items {
        integer order_item_id PK
        integer order_id FK
        integer product_id FK
        integer quantity
        numeric unit_price
        numeric line_total
    }

    payments {
        integer payment_id PK
        varchar payment_reference UK
        integer order_id FK
        varchar payment_method
        varchar payment_status
        numeric amount
        timestamptz paid_at
        timestamptz created_at
    }

    shipments {
        integer shipment_id PK
        varchar tracking_number UK
        integer order_id FK
        varchar carrier_name
        varchar shipment_status
        timestamptz shipped_at
        timestamptz delivered_at
        timestamptz created_at
    }
```

> **Note on Reporting View**: `ecommerce_db` also includes `public.order_fulfillment_summary` (`VIEW`), which joins `orders`, `customers`, `payments`, and `shipments`.

---

## 3. `datatrace_db` Table Specifications

All tables reside in schema `public` of `datatrace_db` and are defined in [database/schema.sql](database/schema.sql). All primary keys use `INTEGER GENERATED ALWAYS AS IDENTITY` so Node.js `pg` parses them as native JavaScript numbers.

### 3.1 `public.data_sources`

**Purpose**: Registers target PostgreSQL databases that DataTrace AI connects to for metadata discovery.

| Column | Data Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `source_id` | `INTEGER` | `NO` | Identity | `PRIMARY KEY` (`GENERATED ALWAYS AS IDENTITY`) |
| `source_name` | `VARCHAR(120)` | `NO` | — | `UNIQUE` (`uq_data_sources_name`) |
| `description` | `TEXT` | `YES` | `NULL` | Optional source summary |
| `db_engine` | `VARCHAR(30)` | `NO` | `'POSTGRESQL'` | `CHECK (db_engine IN ('POSTGRESQL'))` |
| `host` | `VARCHAR(255)` | `NO` | — | Database host name or IP |
| `port` | `INTEGER` | `NO` | `5432` | `CHECK (port BETWEEN 1 AND 65535)` |
| `database_name` | `VARCHAR(120)` | `NO` | — | Target database name (e.g., `ecommerce_db`) |
| `default_schema` | `VARCHAR(120)` | `NO` | `'public'` | Default schema scope |
| `db_username` | `VARCHAR(120)` | `NO` | — | Read-only role name (e.g., `datatrace_reader`) |
| `credential_env_key` | `VARCHAR(120)` | `NO` | `'TARGET_DB_PASSWORD'` | Approved env var key (must match backend allowlist) |
| `ssl_mode` | `VARCHAR(20)` | `NO` | `'disable'` | `CHECK (ssl_mode IN ('disable','allow','prefer','require','verify-ca','verify-full'))` |
| `is_read_only` | `BOOLEAN` | `NO` | `TRUE` | Indicates read-only connection policy |
| `status` | `VARCHAR(20)` | `NO` | `'PENDING'` | `CHECK (status IN ('PENDING','CONNECTED','ERROR','DISABLED'))` |
| `last_connected_at` | `TIMESTAMPTZ` | `YES` | `NULL` | Last successful connection timestamp |
| `last_discovered_at` | `TIMESTAMPTZ` | `YES` | `NULL` | Last completed discovery timestamp |
| `created_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Last update timestamp |

### 3.2 `public.data_assets`

**Purpose**: Stores discovered `TABLE` and `VIEW` assets belonging to a registered data source, along with business criticality (`LOW`, `MEDIUM`, `HIGH`).

| Column | Data Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `asset_id` | `INTEGER` | `NO` | Identity | `PRIMARY KEY` (`GENERATED ALWAYS AS IDENTITY`) |
| `source_id` | `INTEGER` | `NO` | — | `FK` → `data_sources(source_id)` `ON DELETE CASCADE` |
| `schema_name` | `VARCHAR(120)` | `NO` | — | Schema name (e.g., `public`) |
| `asset_name` | `VARCHAR(120)` | `NO` | — | Table or view name |
| `asset_type` | `VARCHAR(20)` | `NO` | — | `CHECK (asset_type IN ('TABLE', 'VIEW'))` |
| `criticality` | `VARCHAR(10)` | `NO` | `'MEDIUM'` | `CHECK (criticality IN ('LOW', 'MEDIUM', 'HIGH'))` |
| `description` | `TEXT` | `YES` | `NULL` | Asset description or PG comment |
| `view_definition` | `TEXT` | `YES` | `NULL` | SQL definition when `asset_type = 'VIEW'` |
| `is_active` | `BOOLEAN` | `NO` | `TRUE` | `FALSE` when absent in latest discovery |
| `discovered_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | First discovery timestamp |
| `last_seen_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Most recent discovery timestamp |
| `deactivated_at` | `TIMESTAMPTZ` | `YES` | `NULL` | Set when `is_active` transitions to `FALSE` |
| `created_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Last update timestamp |

- **Unique Constraints**:
  - `uq_data_assets_source_schema_name`: `UNIQUE (source_id, schema_name, asset_name)`
  - `uq_data_assets_source_asset_id`: `UNIQUE (source_id, asset_id)` (supports composite same-source FKs in `asset_dependencies`)
- **Check Constraints**: `chk_data_assets_type`, `chk_data_assets_criticality`, `chk_data_assets_active_state` (`(is_active = TRUE AND deactivated_at IS NULL) OR (is_active = FALSE)`)

### 3.3 `public.asset_columns`

**Purpose**: Stores column structure, types, nullability, defaults, and key/constraint indicators needed for schema browsing and column-level change simulations.

| Column | Data Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `column_id` | `INTEGER` | `NO` | Identity | `PRIMARY KEY` (`GENERATED ALWAYS AS IDENTITY`) |
| `asset_id` | `INTEGER` | `NO` | — | `FK` → `data_assets(asset_id)` `ON DELETE CASCADE` |
| `column_name` | `VARCHAR(120)` | `NO` | — | Column name |
| `ordinal_position` | `INTEGER` | `NO` | — | `CHECK (ordinal_position >= 1)` |
| `data_type` | `VARCHAR(120)` | `NO` | — | SQL data type from `information_schema` |
| `udt_name` | `VARCHAR(120)` | `YES` | `NULL` | PostgreSQL underlying type name (e.g., `int4`, `varchar`) |
| `character_maximum_length` | `INTEGER` | `YES` | `NULL` | `CHECK (NULL OR > 0)` |
| `numeric_precision` | `INTEGER` | `YES` | `NULL` | `CHECK (NULL OR > 0)` |
| `numeric_scale` | `INTEGER` | `YES` | `NULL` | Unconstrained integer (PostgreSQL supports negative `numeric` scales) |
| `is_nullable` | `BOOLEAN` | `NO` | `TRUE` | Nullability flag |
| `column_default` | `TEXT` | `YES` | `NULL` | Default expression |
| `is_primary_key` | `BOOLEAN` | `NO` | `FALSE` | `TRUE` if part of table's primary key |
| `is_unique` | `BOOLEAN` | `NO` | `FALSE` | `TRUE` only for single-column unique constraints (`key_column_count = 1`) |
| `is_foreign_key` | `BOOLEAN` | `NO` | `FALSE` | `TRUE` if part of one or more foreign keys |
| `fk_constraint_name` | `VARCHAR(120)` | `YES` | `NULL` | Primary FK constraint name summary if applicable |
| `referenced_schema` | `VARCHAR(120)` | `YES` | `NULL` | Referenced schema summary if FK |
| `referenced_table` | `VARCHAR(120)` | `YES` | `NULL` | Referenced table summary if FK |
| `referenced_column` | `VARCHAR(120)` | `YES` | `NULL` | Referenced column summary if FK |
| `is_active` | `BOOLEAN` | `NO` | `TRUE` | `FALSE` if column removed in later discovery |
| `last_seen_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Most recent discovery timestamp |
| `deactivated_at` | `TIMESTAMPTZ` | `YES` | `NULL` | Set when `is_active` becomes `FALSE` |
| `created_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Last update timestamp |

- **Unique Constraints**: `uq_asset_columns_asset_name` (`UNIQUE (asset_id, column_name)`)
- **Constraint Metadata Notes**:
  - **Composite Unique Constraints**: A composite unique constraint (e.g., `uq_order_items_order_product` on `(order_id, product_id)`) enforces uniqueness of the tuple, **not** of each individual column. Only single-column unique constraints (`key_column_count = 1` in Query 5 of [database/discovery_queries.sql](database/discovery_queries.sql)) should set `is_unique = TRUE`.
  - **Multiple Foreign Keys per Column**: A column may participate in multiple foreign key constraints. All FK relationships are captured in `asset_dependencies` (keyed per `constraint_name` with `column_mappings`), whereas `asset_columns` stores a quick single-FK summary (`fk_constraint_name`, `referenced_*`).

### 3.4 `public.asset_dependencies`

**Purpose**: Stores directed lineage relationships (`upstream_asset_id` → `downstream_asset_id`) discovered from foreign keys, SQL views, or registered manually by users.

| Column | Data Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `dependency_id` | `INTEGER` | `NO` | Identity | `PRIMARY KEY` (`GENERATED ALWAYS AS IDENTITY`) |
| `source_id` | `INTEGER` | `NO` | — | Source owning both endpoints |
| `upstream_asset_id` | `INTEGER` | `NO` | — | Referenced / parent asset |
| `downstream_asset_id` | `INTEGER` | `NO` | — | Referencing / dependent asset |
| `dependency_type` | `VARCHAR(20)` | `NO` | — | `CHECK (dependency_type IN ('FOREIGN_KEY','VIEW_REFERENCE','MANUAL'))` |
| `constraint_name` | `VARCHAR(120)` | `YES` | `NULL` | FK constraint name (`NULL` for view/manual) |
| `column_mappings` | `JSONB` | `NO` | `'[]'::jsonb` | `CHECK (jsonb_typeof(column_mappings) = 'array')` |
| `confidence_level` | `VARCHAR(20)` | `NO` | `'STRUCTURAL'` | `CHECK (confidence_level IN ('STRUCTURAL','DECLARED','INFERRED'))` |
| `description` | `TEXT` | `YES` | `NULL` | Optional notes (especially for `MANUAL` edges) |
| `is_active` | `BOOLEAN` | `NO` | `TRUE` | Soft-deactivation flag for dropped FKs/views |
| `last_seen_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Most recent discovery timestamp |
| `created_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Last update timestamp |

- **Same-Source Integrity Enforcement**:
  - `fk_asset_dependencies_upstream_same_source`: `FOREIGN KEY (source_id, upstream_asset_id) REFERENCES data_assets(source_id, asset_id) ON DELETE CASCADE`
  - `fk_asset_dependencies_downstream_same_source`: `FOREIGN KEY (source_id, downstream_asset_id) REFERENCES data_assets(source_id, asset_id) ON DELETE CASCADE`
  - These composite FKs make cross-source dependency edges impossible at the database level.
- **Duplicate Prevention**:
  - `uq_asset_dependencies_edge`: `UNIQUE NULLS NOT DISTINCT (source_id, upstream_asset_id, downstream_asset_id, dependency_type, constraint_name)`. Uses PostgreSQL `NULLS NOT DISTINCT` so duplicate `MANUAL` or `VIEW_REFERENCE` edges (where `constraint_name` is `NULL`) are rejected.
- **Cycles Allowed**: Self-loops (`categories` → `categories`) and multi-node cycles are permitted; backend traversal maintains a `visited` set for cycle-safe BFS/DFS.

### 3.5 `public.proposed_changes`

**Purpose**: Records simulated schema change requests without modifying the target database.

| Column | Data Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `change_id` | `INTEGER` | `NO` | Identity | `PRIMARY KEY` (`GENERATED ALWAYS AS IDENTITY`) |
| `source_id` | `INTEGER` | `YES` | `NULL` | `FK` → `data_sources(source_id)` `ON DELETE SET NULL` |
| `source_name_snapshot` | `VARCHAR(120)` | `NO` | — | Snapshot of `source_name` |
| `target_asset_id` | `INTEGER` | `YES` | `NULL` | `FK` → `data_assets(asset_id)` `ON DELETE SET NULL` |
| `target_schema_name` | `VARCHAR(120)` | `NO` | — | Snapshot of schema name |
| `target_asset_name` | `VARCHAR(120)` | `NO` | — | Snapshot of asset name |
| `target_column_id` | `INTEGER` | `YES` | `NULL` | `FK` → `asset_columns(column_id)` `ON DELETE SET NULL`; must be `NULL` for `ADD_COLUMN` |
| `target_column_name` | `VARCHAR(120)` | `NO` | — | Snapshot or proposed column name (`CHECK (length(btrim(target_column_name)) > 0)`) |
| `change_type` | `VARCHAR(40)` | `NO` | — | `CHECK (change_type IN ('ADD_COLUMN','DELETE_COLUMN','RENAME_COLUMN','MODIFY_TYPE'))` |
| `change_details` | `JSONB` | `NO` | `'{}'::jsonb` | Change parameters such as `new_type`, `new_name`, `data_type` (`CHECK` JSON object) |
| `rationale` | `TEXT` | `YES` | `NULL` | User justification or ticket reference |
| `proposed_by` | `VARCHAR(100)` | `NO` | `'system'` | Initiator name |
| `status` | `VARCHAR(20)` | `NO` | `'ANALYZED'` | `CHECK (status IN ('PENDING','ANALYZED','ARCHIVED'))` |
| `created_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Simulation timestamp |

- **Check Constraints**:
  - `chk_proposed_changes_type`: `change_type IN ('ADD_COLUMN', 'DELETE_COLUMN', 'RENAME_COLUMN', 'MODIFY_TYPE')`
  - `chk_proposed_changes_column_name_required`: `length(btrim(target_column_name)) > 0`
  - `chk_proposed_changes_add_column_no_existing_id`: `change_type <> 'ADD_COLUMN' OR target_column_id IS NULL` (ensures `ADD_COLUMN` simulates cleanly without an existing column row)

### 3.6 `public.risk_assessments`

**Purpose**: Stores explainable rule-based risk scores, severity levels (`LOW`, `MEDIUM`, `HIGH`), impact counts, score breakdown, and mitigation recommendations (1:1 with `proposed_changes`).

| Column | Data Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `assessment_id` | `INTEGER` | `NO` | Identity | `PRIMARY KEY` (`GENERATED ALWAYS AS IDENTITY`) |
| `change_id` | `INTEGER` | `NO` | — | `UNIQUE`, `FK` → `proposed_changes(change_id)` `ON DELETE CASCADE` |
| `risk_score` | `INTEGER` | `NO` | — | `CHECK (risk_score BETWEEN 0 AND 100)` |
| `risk_level` | `VARCHAR(15)` | `NO` | — | `CHECK (risk_level IN ('LOW','MEDIUM','HIGH'))` |
| `direct_impact_count` | `INTEGER` | `NO` | `0` | `CHECK (>= 0)` |
| `indirect_impact_count` | `INTEGER` | `NO` | `0` | `CHECK (>= 0)` |
| `total_impact_count` | `INTEGER` | `NO` | `0` | `CHECK (total_impact_count = direct_impact_count + indirect_impact_count)` |
| `max_traversal_depth` | `INTEGER` | `NO` | `0` | `CHECK (>= 0)` |
| `score_breakdown` | `JSONB` | `NO` | `'{}'::jsonb` | Heuristic rule weights (`CHECK` JSON object) |
| `recommendations` | `JSONB` | `NO` | `'[]'::jsonb` | Array of actionable recommendations (`CHECK` JSON array) |
| `summary` | `TEXT` | `NO` | — | Human-readable summary for reports and viva demo |
| `assessed_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Assessment timestamp |

### 3.7 `public.impacted_assets`

**Purpose**: Lists every direct (`hop_distance = 1`) and indirect (`hop_distance >= 2`) impacted asset discovered during simulation traversal.

| Column | Data Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `impact_id` | `INTEGER` | `NO` | Identity | `PRIMARY KEY` (`GENERATED ALWAYS AS IDENTITY`) |
| `assessment_id` | `INTEGER` | `NO` | — | `FK` → `risk_assessments(assessment_id)` `ON DELETE CASCADE` |
| `asset_id` | `INTEGER` | `YES` | `NULL` | `FK` → `data_assets(asset_id)` `ON DELETE SET NULL` |
| `asset_schema_name` | `VARCHAR(120)` | `NO` | — | Snapshot of schema name |
| `asset_name` | `VARCHAR(120)` | `NO` | — | Snapshot of asset name |
| `asset_type_snapshot` | `VARCHAR(20)` | `NO` | — | `CHECK (asset_type_snapshot IN ('TABLE', 'VIEW'))` |
| `criticality_snapshot` | `VARCHAR(10)` | `NO` | — | `CHECK (criticality_snapshot IN ('LOW', 'MEDIUM', 'HIGH'))` |
| `impact_type` | `VARCHAR(10)` | `NO` | — | `CHECK` (`DIRECT` requires `hop_distance = 1`; `INDIRECT` requires `hop_distance >= 2`) |
| `hop_distance` | `INTEGER` | `NO` | — | Traversal depth from target asset (`>= 1`) |
| `dependency_path` | `JSONB` | `NO` | `'[]'::jsonb` | Ordered path array (e.g., `["customers","orders","order_items"]`) |
| `impact_reason` | `TEXT` | `NO` | — | Explanation of why the asset is impacted |
| `created_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Creation timestamp |

- **Unique Constraint**: `uq_impacted_assets_assessment_target` (`UNIQUE (assessment_id, asset_schema_name, asset_name)`)

### 3.8 `public.audit_logs`

**Purpose**: Immutable operational audit trail for source registrations, discovery runs, criticality changes, manual dependency edits, and simulations.

| Column | Data Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `log_id` | `INTEGER` | `NO` | Identity | `PRIMARY KEY` (`GENERATED ALWAYS AS IDENTITY`) |
| `source_id` | `INTEGER` | `YES` | `NULL` | `FK` → `data_sources(source_id)` `ON DELETE SET NULL` |
| `event_type` | `VARCHAR(50)` | `NO` | — | Event code (e.g., `DISCOVERY_COMPLETED`, `SIMULATION_EXECUTED`) |
| `entity_type` | `VARCHAR(50)` | `NO` | — | Target entity type (e.g., `DATA_SOURCE`, `PROPOSED_CHANGE`) |
| `entity_id` | `INTEGER` | `YES` | `NULL` | Optional affected record ID |
| `actor` | `VARCHAR(100)` | `NO` | `'system'` | User or service name |
| `action_summary` | `TEXT` | `NO` | — | Concise description of action |
| `details` | `JSONB` | `NO` | `'{}'::jsonb` | Structured metadata (`CHECK` JSON object) |
| `created_at` | `TIMESTAMPTZ` | `NO` | `NOW()` | Event timestamp |

---

## 4. `datatrace_db` Indexes

| Index Name | Table | Columns / Expression | Purpose |
| :--- | :--- | :--- | :--- |
| `idx_data_assets_source_active` | `data_assets` | `(source_id, is_active)` | Fast listing of active discovered assets per source |
| `idx_data_assets_criticality` | `data_assets` | `(criticality)` | Filtering assets by criticality |
| `idx_asset_columns_asset_pos` | `asset_columns` | `(asset_id, ordinal_position)` | Ordered column display in asset details |
| `idx_asset_columns_fk_lookup` | `asset_columns` | `(asset_id, is_foreign_key) WHERE is_foreign_key = TRUE` | Partial index for FK column inspection |
| `idx_asset_dependencies_upstream` | `asset_dependencies` | `(source_id, upstream_asset_id) WHERE is_active = TRUE` | Downstream BFS/DFS impact traversal |
| `idx_asset_dependencies_downstream` | `asset_dependencies` | `(source_id, downstream_asset_id) WHERE is_active = TRUE` | Upstream lineage lookup |
| `idx_proposed_changes_source_created` | `proposed_changes` | `(source_id, created_at DESC)` | Simulation history feed per source |
| `idx_proposed_changes_target_asset` | `proposed_changes` | `(target_asset_id)` | Simulations targeting a specific asset |
| `idx_risk_assessments_level_assessed` | `risk_assessments` | `(risk_level, assessed_at DESC)` | Dashboard risk distribution and recent reports |
| `idx_impacted_assets_assessment_type` | `impacted_assets` | `(assessment_id, impact_type, hop_distance)` | Grouping direct vs indirect impacts in reports |
| `idx_impacted_assets_asset_id` | `impacted_assets` | `(asset_id)` | Finding simulations that impacted a given asset |
| `idx_audit_logs_source_created` | `audit_logs` | `(source_id, created_at DESC)` | Source-scoped activity logs |
| `idx_audit_logs_event_created` | `audit_logs` | `(event_type, created_at DESC)` | Event-type filtering |

---

## 5. `ecommerce_db` Target Schema Specifications

Defined in [database/demo_company.sql](database/demo_company.sql) and seeded by [database/sample_data.sql](database/sample_data.sql).

### 5.1 Tables Summary

| Table | Primary Key | Foreign Keys | Key Unique / Check Constraints |
| :--- | :--- | :--- | :--- |
| `public.customers` | `customer_id` | None | `UNIQUE (customer_code)`, `UNIQUE (email)`, `account_status IN ('ACTIVE','INACTIVE','SUSPENDED')` |
| `public.categories` | `category_id` | `parent_category_id` → `categories(category_id)` (`ON DELETE SET NULL`) | `UNIQUE (category_code)`, `UNIQUE (category_name)` |
| `public.products` | `product_id` | `category_id` → `categories(category_id)` (`ON DELETE RESTRICT`) | `UNIQUE (sku)`, `unit_price > 0`, `stock_quantity >= 0` |
| `public.orders` | `order_id` | `customer_id` → `customers(customer_id)` (`ON DELETE RESTRICT`) | `UNIQUE (order_number)`, `order_status` enum check, `total_amount = subtotal_amount + tax_amount + shipping_fee` |
| `public.order_items` | `order_item_id` | `order_id` → `orders(order_id)` (`ON DELETE CASCADE`), `product_id` → `products(product_id)` (`ON DELETE RESTRICT`) | `UNIQUE (order_id, product_id)`, `quantity > 0`, `unit_price > 0`, `line_total = quantity * unit_price` |
| `public.payments` | `payment_id` | `order_id` → `orders(order_id)` (`ON DELETE RESTRICT`) | `UNIQUE (payment_reference)`, `payment_method` check, `payment_status` check, `amount > 0` |
| `public.shipments` | `shipment_id` | `order_id` → `orders(order_id)` (`ON DELETE RESTRICT`) | `UNIQUE (tracking_number)`, `shipment_status` check, `delivered_at >= shipped_at` |

### 5.2 Reporting View

- **`public.order_fulfillment_summary`**: Joins `orders`, `customers`, `payments`, and `shipments` to demonstrate `VIEW` discovery and `pg_depend` view dependency edges.

### 5.3 Relationships & Cardinalities

- `customers` (1) → (0..N) `orders`
- `categories` (0..1) → (0..N) `categories` (self-referencing parent/child hierarchy)
- `categories` (1) → (0..N) `products`
- `orders` (1) → (1..N) `order_items`
- `products` (1) → (0..N) `order_items`
- `orders` (1) → (0..N) `payments`
- `orders` (1) → (0..N) `shipments`
- `customers`, `orders`, `payments`, `shipments` → `order_fulfillment_summary` (`VIEW_REFERENCE`)

### 5.4 Multi-Level Lineage Chains Demonstrated

- **Level 0 → Level 1 → Level 2**:
  - `public.customers` → `public.orders` → `public.order_items`
  - `public.customers` → `public.orders` → `public.payments`
  - `public.customers` → `public.orders` → `public.shipments`
  - `public.categories` → `public.products` → `public.order_items`
- **View Fan-In**:
  - `public.customers`, `public.orders`, `public.payments`, `public.shipments` → `public.order_fulfillment_summary`
- **Self-Cycle**:
  - `public.categories` → `public.categories` (`fk_categories_parent`)

### 5.5 Target FK Supporting Indexes

- `idx_categories_parent` on `categories(parent_category_id)`
- `idx_products_category` on `products(category_id)`
- `idx_orders_customer` on `orders(customer_id)`
- `idx_order_items_order` on `order_items(order_id)`
- `idx_order_items_product` on `order_items(product_id)`
- `idx_payments_order` on `payments(order_id)`
- `idx_shipments_order` on `shipments(order_id)`

---

## 6. Dependency Direction & Semantics

All lineage edges in `asset_dependencies` follow one consistent direction:

$$\text{upstream\_asset (Referenced / Parent)} \longrightarrow \text{downstream\_asset (Referencing / Dependent)}$$

For example, because `orders.customer_id` references `customers.customer_id`:
- `upstream_asset_id` = `public.customers`
- `downstream_asset_id` = `public.orders`
- If `customers.customer_id` is altered or dropped, `orders` is directly impacted (Hop 1), and `order_items`, `payments`, `shipments`, and `order_fulfillment_summary` are indirectly impacted (Hop 2).

### Important Caveats for Viva Explanation

1. **Structural vs. Runtime Lineage**: Foreign key edges represent **structural schema dependencies** enforced by database constraints, not verified runtime ETL or application data flows.
2. **View Dependencies**: `pg_depend` + `pg_rewrite` (Query 8 in [database/discovery_queries.sql](database/discovery_queries.sql)) accurately captures static SQL references inside views, but does not discover dynamic SQL inside stored procedures or application code. Manual dependencies (`dependency_type = 'MANUAL'`) cover those non-FK relationships.

---

## 7. Security & Database Permissions

Defined in [database/roles.sql](database/roles.sql):

- **Role Isolation**:
  - `datatrace_app`: `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, `NOINHERIT`. Granted `CONNECT` on `datatrace_db`, `USAGE` on `public`, `SELECT/INSERT/UPDATE/DELETE` on 7 core tables, **append-only `SELECT/INSERT` on `audit_logs`** (`UPDATE`, `DELETE`, `TRUNCATE` explicitly revoked), and `USAGE/SELECT` on identity sequences. Denied access to `ecommerce_db`.
  - `datatrace_reader`: `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, `NOINHERIT`. Granted `CONNECT` on `ecommerce_db`, `USAGE` on `public`, and `SELECT` on all tables/views. Explicitly denied `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `CREATE`, `ALTER`, `DROP`, and access to `datatrace_db`.
- **`PUBLIC` Hardening**: `REVOKE ALL ON DATABASE ... FROM PUBLIC` and `REVOKE ALL ON SCHEMA public FROM PUBLIC` are applied in both databases.
- **Non-Ownership**: Database and table objects remain owned by the PostgreSQL admin/setup user, never by `datatrace_app` or `datatrace_reader`.
- **Credential Allowlist & Secret Handling**:
  - `data_sources.credential_env_key` must be resolved **only** against an explicit backend allowlist of approved target database password environment variable names (for example, `new Set(['TARGET_DB_PASSWORD'])`), **never** via arbitrary `process.env[source.credential_env_key]` lookup.
  - Password values, raw connection strings containing passwords, and internal environment variable values must never be included in API responses, error payloads, `audit_logs.details`, or application logs.

---

## 8. Risk Scoring Algorithm & Simulation Storage Design

### 8.1 Heuristic Risk Scoring Algorithm

Impact analysis and risk scoring are deterministic, explainable, and computed without external AI/ML services:

1. **Dependency Traversal (Cycle-Safe BFS)**:
   - Starting from the changed asset (`target_asset_id`), perform **Breadth-First Search (BFS)** along active `asset_dependencies` (`is_active = TRUE`) in the `upstream_asset_id → downstream_asset_id` direction.
   - Track a `visited` set of `asset_id`s so cycles (including `categories → categories`) terminate cleanly.
   - Record each **distinct** downstream impacted asset **once** at its **shortest dependency depth** (`hop_distance >= 1`):
     - `DIRECT`: `hop_distance = 1`
     - `INDIRECT`: `hop_distance >= 2`
   - **Exclude the changed asset itself** from downstream impact counts (`direct_impact_count`, `indirect_impact_count`, `total_impact_count`), even if a cyclic edge loops back to it.

2. **Scoring Constants**:

| Input | Value / Mapping |
| :--- | :--- |
| `DELETE_COLUMN` severity | `100` |
| `MODIFY_TYPE` severity | `80` |
| `RENAME_COLUMN` severity | `60` |
| `ADD_COLUMN` severity | `10` (for a simple nullable addition) |
| `LOW` asset criticality | `25` |
| `MEDIUM` asset criticality | `60` |
| `HIGH` asset criticality | `100` |

3. **Formula & Risk Level Thresholds**:

$$\text{risk\_score} = \text{ROUND}\Big(0.40 \times \text{severity} + 0.35 \times \max_{\text{asset} \in \{\text{changed}\} \cup \text{impacted}} \text{criticality\_score}(\text{asset}) + 0.25 \times \min\big(20 \times \text{distinct\_downstream\_count},\ 100\big)\Big)$$

- **Risk Level Mapping**:
  - `HIGH`: `risk_score >= 70`
  - `MEDIUM`: `risk_score >= 40` and `< 70`
  - `LOW`: `risk_score < 40`

### 8.2 Simulation History & Metadata Refresh Design

When the backend re-runs schema discovery on a data source:

1. **Discovered Assets & Columns**: Upsert `(source_id, schema_name, asset_name)` in `data_assets` (setting `is_active = TRUE`, `deactivated_at = NULL`, `last_seen_at = NOW()`). Any previously active asset or column not returned by the new discovery scan is updated to `is_active = FALSE, deactivated_at = NOW()` rather than deleted.
2. **Manual Dependencies Protected**: During metadata refresh, deactivate missing edges **only** where `dependency_type IN ('FOREIGN_KEY', 'VIEW_REFERENCE')`. Rows with `dependency_type = 'MANUAL'` must **never** be deactivated by automated discovery refresh.
3. **Renamed or Deleted Source Assets**:
   - If a table is **deleted** in `ecommerce_db`, its `data_assets` row becomes `is_active = FALSE`. Existing `proposed_changes` and `impacted_assets` retain `target_schema_name`, `target_asset_name`, `asset_schema_name`, `asset_name`, and `criticality_snapshot`.
   - If a table is **renamed** in `ecommerce_db`, discovery marks the old name `is_active = FALSE` and inserts the new name as a new active asset, preserving historical simulations under the asset name active when each simulation ran.
   - Even if an asset row is manually purged later, `ON DELETE SET NULL` plus snapshot columns keep `risk_assessments` and `impacted_assets` reports readable.

---

## 9. Backend Integration Reference (`node-postgres` / `pg`)

> **Team Coordination Note**: [API_CONTRACT.md](API_CONTRACT.md) and [backend/.env.example](backend/.env.example) are currently placeholder files in the repository. Confirm endpoint payload shapes and `.env.example` contents with your backend teammate before finalizing backend routes.

### 9.1 Required Environment Variables

| Variable | Target | Example / Value |
| :--- | :--- | :--- |
| `APP_DB_HOST` | `datatrace_db` | `localhost` |
| `APP_DB_PORT` | `datatrace_db` | `5432` |
| `APP_DB_NAME` | `datatrace_db` | `datatrace_db` |
| `APP_DB_USER` | `datatrace_db` | `datatrace_app` |
| `APP_DB_PASSWORD` | `datatrace_db` | *(local secret, never committed)* |
| `TARGET_DB_HOST` | `ecommerce_db` | `localhost` |
| `TARGET_DB_PORT` | `ecommerce_db` | `5432` |
| `TARGET_DB_NAME` | `ecommerce_db` | `ecommerce_db` |
| `TARGET_DB_USER` | `ecommerce_db` | `datatrace_reader` |
| `TARGET_DB_PASSWORD` | `ecommerce_db` | *(local secret, never committed)* |

### 9.2 Enumerated Values & Quick Reference

- **Supported `proposed_changes.change_type`**: `ADD_COLUMN`, `DELETE_COLUMN`, `RENAME_COLUMN`, `MODIFY_TYPE`
- **Supported `risk_assessments.risk_level`**: `LOW`, `MEDIUM`, `HIGH`
- **Supported `data_assets.asset_type`**: `TABLE`, `VIEW`
- **Supported `data_assets.criticality`**: `LOW`, `MEDIUM`, `HIGH`
- **Supported `asset_dependencies.dependency_type`**: `FOREIGN_KEY`, `VIEW_REFERENCE`, `MANUAL`

### 9.3 Expected JSONB Formats

1. **`asset_dependencies.column_mappings`** (`JSONB` array):
```json
[
  {
    "upstream_column": "customer_id",
    "downstream_column": "customer_id",
    "position": 1
  }
]
```

2. **`proposed_changes.change_details`** (`JSONB` object):
- For `ADD_COLUMN` (`target_column_id` must be `NULL`):
```json
{
  "data_type": "varchar(100)",
  "is_nullable": true,
  "default_value": null
}
```
- For `DELETE_COLUMN`:
```json
{
  "previous_data_type": "varchar(25)",
  "is_nullable": true
}
```
- For `RENAME_COLUMN`:
```json
{
  "new_column_name": "customer_email"
}
```
- For `MODIFY_TYPE`:
```json
{
  "old_data_type": "numeric(10,2)",
  "new_data_type": "numeric(12,2)"
}
```

3. **`risk_assessments.score_breakdown`** (`JSONB` object):
```json
{
  "severity": 100,
  "severity_weight": 0.4,
  "max_criticality": "HIGH",
  "max_criticality_score": 100,
  "criticality_weight": 0.35,
  "distinct_downstream_count": 4,
  "impact_breadth_score": 80,
  "breadth_weight": 0.25,
  "final_score": 95
}
```

4. **`risk_assessments.recommendations`** (`JSONB` array):
```json
[
  "Remove or update dependent foreign keys before deleting this column.",
  "Update downstream view public.order_fulfillment_summary before applying changes.",
  "Schedule a maintenance window and verify staging backups first."
]
```

5. **`impacted_assets.dependency_path`** (`JSONB` array):
```json
[
  "public.customers",
  "public.orders",
  "public.order_items"
]
```

6. **`audit_logs.details`** (`JSONB` object — must never contain secrets):
```json
{
  "assets_discovered": 8,
  "dependencies_discovered": 11,
  "duration_ms": 42
}
```

### 9.4 Connection Pools, Transactions & Query Rules

1. **Separate Internal R/W & Target R/O Connection Pools**:
   - `appPool` connects to `datatrace_db` using `APP_DB_*` (`datatrace_app` — controlled read/write, append-only `audit_logs`, `SELECT`-only reporting views, `EXECUTE` on helper functions).
   - Dynamic target pools connect **only** to PostgreSQL target databases (`db_engine = 'POSTGRESQL'`, starting with `ecommerce_db`) using `db_username` (such as `datatrace_reader`) and an **allowlist-validated** `credential_env_key` lookup for the target password.
2. **Parameterized SQL Queries**: Always pass dynamic values (source filters, schema/table names, asset IDs, simulation inputs) using `$1`, `$2`, ... bind parameters (see Query 9 in [database/discovery_queries.sql](database/discovery_queries.sql))—never string interpolation.
3. **Single Checked-Out Client Per Transaction**:
   - Acquire one dedicated client (`const client = await appPool.connect()`) for every multi-statement write workflow (`BEGIN ... COMMIT`, with `ROLLBACK` on error and `client.release()` in `finally`). Never execute transactional steps across independent `appPool.query(...)` calls (see [database/transactions.sql](database/transactions.sql)).
   - Wrap metadata discovery sync (`data_assets`, `asset_columns`, `asset_dependencies`, `audit_logs`) and simulation persistence (`proposed_changes`, `risk_assessments`, `impacted_assets`, `audit_logs`) in atomic transactions.
4. **Trigger-Enforced Integrity Rules for Backend Writes**:
   - **Active & Same-Source Validation**: New `proposed_changes` rows require a valid `source_id` and a non-`NULL`, active (`is_active = TRUE`), same-source `target_asset_id`. New `impacted_assets` rows require a valid, active, same-source `asset_id` matching the parent simulation's `source_id`.
   - **Target Column Rules by `change_type`**: `ADD_COLUMN` requires `target_column_id IS NULL` (with non-empty `target_column_name`); `DELETE_COLUMN`, `RENAME_COLUMN`, and `MODIFY_TYPE` require a non-`NULL`, active `target_column_id` belonging to `target_asset_id`.
   - **Append-Only `audit_logs`**: Backend code may only `SELECT` and `INSERT` into `audit_logs` (or query `public.v_audit_history`); `UPDATE`, `DELETE`, and `TRUNCATE` are blocked by both role privileges (`SQLSTATE 42501`) and database triggers.
   - **Immutable Ownership References**: Once created, `data_assets.source_id`, `asset_columns.asset_id`, `risk_assessments.change_id`, `proposed_changes.{source_id, target_asset_id, target_column_id, change_type}`, and `impacted_assets.{assessment_id, asset_id}` cannot be reassigned by updates (only PostgreSQL `ON DELETE SET NULL` cleanup can clear nullable historical FKs).
5. **No Actual Target DDL & No Credential Exposure**: Never run DDL or write operations against `ecommerce_db` or any registered target source during simulation. Never expose `db_username`, `credential_env_key`, passwords, connection strings, or raw secrets in API responses, error payloads, `audit_logs.details`, or reporting views (which intentionally project only safe non-credential source metadata).
6. **Cycle-Safe BFS Traversal & Catalog-Only Discovery**: Maintain a `visited` set of `asset_id`s in `impactAnalyzer.js` (excluding the starting asset from downstream counts), and query only `pg_catalog` and `information_schema` on target pools.

---

## 10. SQL Execution Order

Execute scripts in this exact order using **pgAdmin 4 Query Tool** (or `psql`), matching the required database and PostgreSQL user for every step:

| Order | Step / Script | Target Database | User / Role | Notes |
| :---: | :--- | :--- | :--- | :--- |
| **1** | Database creation (`CREATE DATABASE datatrace_db;`, `CREATE DATABASE ecommerce_db;`) | `postgres` | PostgreSQL admin | Run one statement at a time if databases do not yet exist |
| **2** | Role creation ([database/roles.sql](database/roles.sql), Section 1 + local `ALTER ROLE ... WITH PASSWORD`) | `postgres` | PostgreSQL admin | Creates `datatrace_app` and `datatrace_reader`; set strong local passwords outside Git |
| **3** | Internal schema ([database/schema.sql](database/schema.sql)) | `datatrace_db` | PostgreSQL admin | Installs the 8 internal tables and 13 indexes |
| **4** | Demo company schema ([database/demo_company.sql](database/demo_company.sql)) | `ecommerce_db` | PostgreSQL admin | Installs 7 e-commerce tables, 7 FK indexes, and `order_fulfillment_summary` view |
| **5** | Demo sample data ([database/sample_data.sql](database/sample_data.sql)) | `ecommerce_db` | PostgreSQL admin | Seeds 126 fictional sample rows idempotently |
| **6** | Role permissions ([database/roles.sql](database/roles.sql), Sections 2, 3, and 4 verification) | Section 2 on `datatrace_db`; Section 3 on `ecommerce_db`; Section 4 on respective DBs | PostgreSQL admin | Applies `PUBLIC` hardening, table/sequence grants, and append-only `audit_logs` rules |
| **7** | Discovery verification ([database/discovery_queries.sql](database/discovery_queries.sql)) | `ecommerce_db` | `datatrace_reader` (or PostgreSQL admin) | Verifies catalog-only discovery queries against `ecommerce_db` |
| **8** | Functions ([database/functions.sql](database/functions.sql)) | `datatrace_db` | PostgreSQL admin | Installs 4 `STABLE SECURITY INVOKER` functions and grants `EXECUTE` to `datatrace_app` |
| **9** | Triggers ([database/triggers.sql](database/triggers.sql)) | `datatrace_db` | PostgreSQL admin | Validates `current_database() = 'datatrace_db'`; installs 5 trigger functions and 11 triggers |
| **10** | Reporting views ([database/views.sql](database/views.sql)) | `datatrace_db` | PostgreSQL admin | Validates `current_database() = 'datatrace_db'`; installs 7 `security_invoker=true` views with `SELECT`-only access for `datatrace_app` |

> **Important Re-Execution Warning (`roles.sql` vs. `views.sql`)**: Section 2 of [database/roles.sql](database/roles.sql) executes `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO datatrace_app` (which in PostgreSQL includes views). If you re-run Section 2 of `roles.sql` **after** installing [database/views.sql](database/views.sql), write privileges (`INSERT`, `UPDATE`, `DELETE`) are re-granted on the views, so you **must re-run [database/views.sql](database/views.sql) immediately afterward** to revoke write/DDL privileges and restore `SELECT`-only view permissions.

---

## 11. Advanced SQL Modules & Testing Status

### 11.1 Implemented Advanced SQL Modules (`datatrace_db`)

| Module | Objects / Patterns | Purpose & Security Model |
| :--- | :--- | :--- |
| [database/functions.sql](database/functions.sql) | **4 `STABLE SECURITY INVOKER` functions**: `public.get_source_summary(INTEGER)`, `public.get_asset_dependencies(INTEGER, INTEGER)`, `public.get_downstream_assets(INTEGER, INTEGER)`, `public.get_risk_summary(INTEGER)` | Source summaries, direct lineage inspection, cycle-safe iterative PL/pgSQL BFS downstream traversal, and simulation risk aggregation; `PUBLIC` revoked, `EXECUTE` granted to `datatrace_app`. |
| [database/joins.sql](database/joins.sql) | **8 reporting queries** | Demonstrates `INNER JOIN`, `LEFT JOIN`, `RIGHT JOIN`, `FULL OUTER JOIN`, `SELF JOIN`, Multi-Table `JOIN`, `JOIN + GROUP BY`, and `JOIN + Aggregation` with snapshot preservation and join-multiplication prevention. |
| [database/transactions.sql](database/transactions.sql) | **5 transaction patterns** | Node.js `pg` single-client rules + 3 commented production templates (`Example 1`: atomic discovery sync with `FOR UPDATE` serialization and `MANUAL` edge preservation; `Example 2`: atomic simulation persistence; `Example 3`: criticality update + audit log) + 2 executable rolled-back demos (`Example 4`: full `ROLLBACK`; `Example 5`: `SAVEPOINT` / `ROLLBACK TO SAVEPOINT`). |
| [database/triggers.sql](database/triggers.sql) | **5 `SECURITY INVOKER` trigger functions & 11 triggers** | `current_database()` guard, automatic `updated_at` timestamps across 4 metadata tables, privilege + trigger-level append-only `audit_logs` protection, `proposed_changes` and `impacted_assets` integrity enforcement, and parent ownership immutability while preserving historical records on deactivation and `ON DELETE SET NULL`. |
| [database/views.sql](database/views.sql) | **7 `WITH (security_invoker = true)` views**: `v_source_overview`, `v_asset_catalog`, `v_data_lineage`, `v_simulation_history`, `v_impact_details`, `v_risk_dashboard`, `v_audit_history` | Safe reporting projections omitting `db_username` and `credential_env_key`, with `PUBLIC` revoked and `SELECT`-only grants for `datatrace_app`. |

### 11.2 Automated Database Test Suites & Scope Boundary

All standalone Phase 2 database suites run in `datatrace_db` wrapped inside `BEGIN ... ROLLBACK` (leaving **0 permanent test rows** across all 8 internal tables; note that PostgreSQL `GENERATED ALWAYS AS IDENTITY` sequences advance across rolled-back inserts):

| Suite / Script | Scope Verified | Verified Result (`database/TEST_RESULTS.md`) |
| :--- | :--- | :--- |
| [database/test_functions.sql](database/test_functions.sql) | All 4 helper functions, cycle-safe BFS, empty/NULL cases, `SECURITY INVOKER` & grants | **17/17 `[PASS]`** (`160 ms`) |
| [database/test_joins.sql](database/test_joins.sql) | All 8 JOIN query patterns, snapshot preservation, trigger-compatible fixtures | **11/11 `[PASS]`** (`134 ms`) |
| [database/transactions.sql](database/transactions.sql) (Examples 4–5) | Full rollback after controlled `check_violation` & `SAVEPOINT` recovery | **4/4 `[PASS]`** (`99 ms`) |
| [database/test_triggers.sql](database/test_triggers.sql) | All 5 trigger functions & 11 triggers, `updated_at`, append-only audit, 10 negative change checks, ownership protection, `ON DELETE SET NULL` | **10/10 `[PASS]`** (`163 ms`) |
| [database/test_views.sql](database/test_views.sql) | All 7 views, `security_invoker=true`, `SELECT`-only privileges, 0 `PUBLIC` grants, credential exclusion, aggregation accuracy | **11/11 `[PASS]`** (`211 ms`) |
| **Combined Phase 2 Total** | **All 5 advanced SQL modules** | **53/53 `[PASS]`** (`767 ms`) |

- **Completed**: Phase 1 schema, sample data, roles/privilege isolation, catalog discovery execution (`116 ms`), and all Phase 2 SQL module installations and standalone rolled-back database test suites (**53/53 `[PASS]`**, **767 ms**).
- **Pending (Not Yet Executed)**:
  - Node.js + Express (`pg`) backend integration (`API_CONTRACT.md` and `backend/.env.example` remain placeholder files).
  - Individual discovery query validation per result set (beyond the full `discovery_queries.sql` execution).
  - Live runtime verification of the commented production transaction templates (Examples 1–3 in [database/transactions.sql](database/transactions.sql)).
  - Full end-to-end application testing (React + Express + PostgreSQL).
