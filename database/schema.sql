-- ============================================================================
-- DataTrace AI - Internal Application Database Schema (datatrace_db)
-- Target Engine : PostgreSQL 19.0 (compatible with PostgreSQL 15+)
-- Execution DB  : datatrace_db (run as PostgreSQL admin / database owner)
-- Tooling       : pgAdmin 4 Query Tool or psql
-- Notes         : Non-destructive initialization wrapped in a transaction.
--                 No plaintext credentials are stored in this schema.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. data_sources
-- Stores registered target PostgreSQL databases to be discovered and analyzed.
-- Passwords are NEVER stored here; credential_env_key names an approved
-- backend environment variable (validated against an explicit allowlist).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.data_sources (
    source_id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_name         VARCHAR(120) NOT NULL,
    description         TEXT,
    db_engine           VARCHAR(30)  NOT NULL DEFAULT 'POSTGRESQL',
    host                VARCHAR(255) NOT NULL,
    port                INTEGER      NOT NULL DEFAULT 5432,
    database_name       VARCHAR(120) NOT NULL,
    default_schema      VARCHAR(120) NOT NULL DEFAULT 'public',
    db_username         VARCHAR(120) NOT NULL,
    credential_env_key  VARCHAR(120) NOT NULL DEFAULT 'TARGET_DB_PASSWORD',
    ssl_mode            VARCHAR(20)  NOT NULL DEFAULT 'disable',
    is_read_only        BOOLEAN      NOT NULL DEFAULT TRUE,
    status              VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    last_connected_at   TIMESTAMPTZ,
    last_discovered_at  TIMESTAMPTZ,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_data_sources_name UNIQUE (source_name),
    CONSTRAINT chk_data_sources_engine CHECK (db_engine IN ('POSTGRESQL')),
    CONSTRAINT chk_data_sources_port CHECK (port BETWEEN 1 AND 65535),
    CONSTRAINT chk_data_sources_ssl_mode CHECK (
        ssl_mode IN ('disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full')
    ),
    CONSTRAINT chk_data_sources_status CHECK (
        status IN ('PENDING', 'CONNECTED', 'ERROR', 'DISABLED')
    )
);

-- ----------------------------------------------------------------------------
-- 2. data_assets
-- Stores discovered TABLE and VIEW assets per data source.
-- Soft-deactivation (is_active = FALSE) preserves simulation history across
-- metadata refreshes if a table or view is dropped or renamed at the source.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.data_assets (
    asset_id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id        INTEGER      NOT NULL,
    schema_name      VARCHAR(120) NOT NULL,
    asset_name       VARCHAR(120) NOT NULL,
    asset_type       VARCHAR(20)  NOT NULL,
    criticality      VARCHAR(10)  NOT NULL DEFAULT 'MEDIUM',
    description      TEXT,
    view_definition  TEXT,
    is_active        BOOLEAN      NOT NULL DEFAULT TRUE,
    discovered_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_seen_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deactivated_at   TIMESTAMPTZ,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_data_assets_source
        FOREIGN KEY (source_id)
        REFERENCES public.data_sources (source_id)
        ON DELETE CASCADE,

    CONSTRAINT uq_data_assets_source_schema_name
        UNIQUE (source_id, schema_name, asset_name),

    -- Supports same-source composite FKs in asset_dependencies
    CONSTRAINT uq_data_assets_source_asset_id
        UNIQUE (source_id, asset_id),

    CONSTRAINT chk_data_assets_type
        CHECK (asset_type IN ('TABLE', 'VIEW')),

    CONSTRAINT chk_data_assets_criticality
        CHECK (criticality IN ('LOW', 'MEDIUM', 'HIGH')),

    CONSTRAINT chk_data_assets_active_state
        CHECK (
            (is_active = TRUE AND deactivated_at IS NULL)
            OR (is_active = FALSE)
        )
);

-- ----------------------------------------------------------------------------
-- 3. asset_columns
-- Stores column-level metadata and primary/foreign key indicators per asset.
-- Notes:
--   - numeric_scale may be negative in PostgreSQL (no >= 0 check).
--   - is_unique applies to single-column unique constraints only; composite
--     unique constraints do not make individual columns unique.
--   - If a column participates in multiple FKs, asset_columns stores a primary
--     FK summary while asset_dependencies records every FK constraint edge.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.asset_columns (
    column_id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asset_id                  INTEGER      NOT NULL,
    column_name               VARCHAR(120) NOT NULL,
    ordinal_position          INTEGER      NOT NULL,
    data_type                 VARCHAR(120) NOT NULL,
    udt_name                  VARCHAR(120),
    character_maximum_length  INTEGER,
    numeric_precision         INTEGER,
    numeric_scale             INTEGER,
    is_nullable               BOOLEAN      NOT NULL DEFAULT TRUE,
    column_default            TEXT,
    is_primary_key            BOOLEAN      NOT NULL DEFAULT FALSE,
    is_unique                 BOOLEAN      NOT NULL DEFAULT FALSE,
    is_foreign_key            BOOLEAN      NOT NULL DEFAULT FALSE,
    fk_constraint_name        VARCHAR(120),
    referenced_schema         VARCHAR(120),
    referenced_table          VARCHAR(120),
    referenced_column         VARCHAR(120),
    is_active                 BOOLEAN      NOT NULL DEFAULT TRUE,
    last_seen_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deactivated_at            TIMESTAMPTZ,
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_asset_columns_asset
        FOREIGN KEY (asset_id)
        REFERENCES public.data_assets (asset_id)
        ON DELETE CASCADE,

    CONSTRAINT uq_asset_columns_asset_name
        UNIQUE (asset_id, column_name),

    CONSTRAINT chk_asset_columns_ordinal
        CHECK (ordinal_position >= 1),

    CONSTRAINT chk_asset_columns_char_len
        CHECK (character_maximum_length IS NULL OR character_maximum_length > 0),

    CONSTRAINT chk_asset_columns_num_prec
        CHECK (numeric_precision IS NULL OR numeric_precision > 0),

    CONSTRAINT chk_asset_columns_active_state
        CHECK (
            (is_active = TRUE AND deactivated_at IS NULL)
            OR (is_active = FALSE)
        )
);

-- ----------------------------------------------------------------------------
-- 4. asset_dependencies
-- Directed structural or manually registered dependency edges:
--   upstream_asset_id (referenced) -> downstream_asset_id (referencing/dependent)
-- Composite FKs (source_id, *_asset_id) prevent invalid cross-source edges.
-- Cycles (including self-references) are permitted; backend uses cycle-safe BFS.
-- Metadata refresh reconciles only FOREIGN_KEY and VIEW_REFERENCE rows and
-- MUST NOT deactivate MANUAL dependencies.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.asset_dependencies (
    dependency_id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id            INTEGER      NOT NULL,
    upstream_asset_id    INTEGER      NOT NULL,
    downstream_asset_id  INTEGER      NOT NULL,
    dependency_type      VARCHAR(20)  NOT NULL,
    constraint_name      VARCHAR(120),
    column_mappings      JSONB        NOT NULL DEFAULT '[]'::jsonb,
    confidence_level     VARCHAR(20)  NOT NULL DEFAULT 'STRUCTURAL',
    description          TEXT,
    is_active            BOOLEAN      NOT NULL DEFAULT TRUE,
    last_seen_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_asset_dependencies_upstream_same_source
        FOREIGN KEY (source_id, upstream_asset_id)
        REFERENCES public.data_assets (source_id, asset_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_asset_dependencies_downstream_same_source
        FOREIGN KEY (source_id, downstream_asset_id)
        REFERENCES public.data_assets (source_id, asset_id)
        ON DELETE CASCADE,

    -- NULLS NOT DISTINCT (PostgreSQL 15+) prevents duplicate MANUAL / VIEW edges
    -- where constraint_name is NULL.
    CONSTRAINT uq_asset_dependencies_edge
        UNIQUE NULLS NOT DISTINCT (
            source_id,
            upstream_asset_id,
            downstream_asset_id,
            dependency_type,
            constraint_name
        ),

    CONSTRAINT chk_asset_dependencies_type
        CHECK (dependency_type IN ('FOREIGN_KEY', 'VIEW_REFERENCE', 'MANUAL')),

    CONSTRAINT chk_asset_dependencies_confidence
        CHECK (confidence_level IN ('STRUCTURAL', 'DECLARED', 'INFERRED')),

    CONSTRAINT chk_asset_dependencies_column_mappings_array
        CHECK (jsonb_typeof(column_mappings) = 'array')
);

-- ----------------------------------------------------------------------------
-- 5. proposed_changes
-- Stores simulated column-level schema changes (never executed on target DB).
-- Supported change_type values:
--   ADD_COLUMN, DELETE_COLUMN, RENAME_COLUMN, MODIFY_TYPE
-- ADD_COLUMN simulates a column that does not yet exist, so target_column_id
-- must be NULL while target_column_name carries the proposed column name.
-- Snapshot columns keep historical simulations readable across refreshes.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proposed_changes (
    change_id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id             INTEGER,
    source_name_snapshot  VARCHAR(120) NOT NULL,
    target_asset_id       INTEGER,
    target_schema_name    VARCHAR(120) NOT NULL,
    target_asset_name     VARCHAR(120) NOT NULL,
    target_column_id      INTEGER,
    target_column_name    VARCHAR(120) NOT NULL,
    change_type           VARCHAR(40)  NOT NULL,
    change_details        JSONB        NOT NULL DEFAULT '{}'::jsonb,
    rationale             TEXT,
    proposed_by           VARCHAR(100) NOT NULL DEFAULT 'system',
    status                VARCHAR(20)  NOT NULL DEFAULT 'ANALYZED',
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_proposed_changes_source
        FOREIGN KEY (source_id)
        REFERENCES public.data_sources (source_id)
        ON DELETE SET NULL,

    CONSTRAINT fk_proposed_changes_asset
        FOREIGN KEY (target_asset_id)
        REFERENCES public.data_assets (asset_id)
        ON DELETE SET NULL,

    CONSTRAINT fk_proposed_changes_column
        FOREIGN KEY (target_column_id)
        REFERENCES public.asset_columns (column_id)
        ON DELETE SET NULL,

    CONSTRAINT chk_proposed_changes_type CHECK (
        change_type IN (
            'ADD_COLUMN',
            'DELETE_COLUMN',
            'RENAME_COLUMN',
            'MODIFY_TYPE'
        )
    ),

    CONSTRAINT chk_proposed_changes_column_name_required
        CHECK (length(btrim(target_column_name)) > 0),

    CONSTRAINT chk_proposed_changes_add_column_no_existing_id
        CHECK (change_type <> 'ADD_COLUMN' OR target_column_id IS NULL),

    CONSTRAINT chk_proposed_changes_status
        CHECK (status IN ('PENDING', 'ANALYZED', 'ARCHIVED')),

    CONSTRAINT chk_proposed_changes_details_object
        CHECK (jsonb_typeof(change_details) = 'object')
);

-- ----------------------------------------------------------------------------
-- 6. risk_assessments
-- Stores explainable rule-based risk score, level (LOW / MEDIUM / HIGH),
-- impact counts, and recommendations (1:1 with proposed_changes).
-- Thresholds: HIGH >= 70, MEDIUM 40..69, LOW < 40.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.risk_assessments (
    assessment_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    change_id              INTEGER     NOT NULL,
    risk_score             INTEGER     NOT NULL,
    risk_level             VARCHAR(15) NOT NULL,
    direct_impact_count    INTEGER     NOT NULL DEFAULT 0,
    indirect_impact_count  INTEGER     NOT NULL DEFAULT 0,
    total_impact_count     INTEGER     NOT NULL DEFAULT 0,
    max_traversal_depth    INTEGER     NOT NULL DEFAULT 0,
    score_breakdown        JSONB       NOT NULL DEFAULT '{}'::jsonb,
    recommendations        JSONB       NOT NULL DEFAULT '[]'::jsonb,
    summary                TEXT        NOT NULL,
    assessed_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_risk_assessments_change
        FOREIGN KEY (change_id)
        REFERENCES public.proposed_changes (change_id)
        ON DELETE CASCADE,

    CONSTRAINT uq_risk_assessments_change
        UNIQUE (change_id),

    CONSTRAINT chk_risk_assessments_score
        CHECK (risk_score BETWEEN 0 AND 100),

    CONSTRAINT chk_risk_assessments_level
        CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH')),

    CONSTRAINT chk_risk_assessments_counts_non_negative
        CHECK (
            direct_impact_count >= 0
            AND indirect_impact_count >= 0
            AND total_impact_count >= 0
            AND max_traversal_depth >= 0
        ),

    CONSTRAINT chk_risk_assessments_total_consistent
        CHECK (total_impact_count = direct_impact_count + indirect_impact_count),

    CONSTRAINT chk_risk_assessments_breakdown_object
        CHECK (jsonb_typeof(score_breakdown) = 'object'),

    CONSTRAINT chk_risk_assessments_recommendations_array
        CHECK (jsonb_typeof(recommendations) = 'array')
);

-- ----------------------------------------------------------------------------
-- 7. impacted_assets
-- Stores each direct (hop_distance = 1) and indirect (hop_distance >= 2)
-- impacted asset found during dependency traversal, with snapshot attributes.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.impacted_assets (
    impact_id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assessment_id         INTEGER      NOT NULL,
    asset_id              INTEGER,
    asset_schema_name     VARCHAR(120) NOT NULL,
    asset_name            VARCHAR(120) NOT NULL,
    asset_type_snapshot   VARCHAR(20)  NOT NULL,
    criticality_snapshot  VARCHAR(10)  NOT NULL,
    impact_type           VARCHAR(10)  NOT NULL,
    hop_distance          INTEGER      NOT NULL,
    dependency_path       JSONB        NOT NULL DEFAULT '[]'::jsonb,
    impact_reason         TEXT         NOT NULL,
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_impacted_assets_assessment
        FOREIGN KEY (assessment_id)
        REFERENCES public.risk_assessments (assessment_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_impacted_assets_asset
        FOREIGN KEY (asset_id)
        REFERENCES public.data_assets (asset_id)
        ON DELETE SET NULL,

    CONSTRAINT uq_impacted_assets_assessment_target
        UNIQUE (assessment_id, asset_schema_name, asset_name),

    CONSTRAINT chk_impacted_assets_type
        CHECK (asset_type_snapshot IN ('TABLE', 'VIEW')),

    CONSTRAINT chk_impacted_assets_criticality
        CHECK (criticality_snapshot IN ('LOW', 'MEDIUM', 'HIGH')),

    CONSTRAINT chk_impacted_assets_impact_type_depth
        CHECK (
            (impact_type = 'DIRECT' AND hop_distance = 1)
            OR (impact_type = 'INDIRECT' AND hop_distance >= 2)
        ),

    CONSTRAINT chk_impacted_assets_path_array
        CHECK (jsonb_typeof(dependency_path) = 'array')
);

-- ----------------------------------------------------------------------------
-- 8. audit_logs
-- Records system activity (source registration, discovery, simulation, etc.).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    log_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id       INTEGER,
    event_type      VARCHAR(50)  NOT NULL,
    entity_type     VARCHAR(50)  NOT NULL,
    entity_id       INTEGER,
    actor           VARCHAR(100) NOT NULL DEFAULT 'system',
    action_summary  TEXT         NOT NULL,
    details         JSONB        NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_audit_logs_source
        FOREIGN KEY (source_id)
        REFERENCES public.data_sources (source_id)
        ON DELETE SET NULL,

    CONSTRAINT chk_audit_logs_details_object
        CHECK (jsonb_typeof(details) = 'object')
);

-- ----------------------------------------------------------------------------
-- Indexes for frequently queried relationships and filters
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_data_assets_source_active
    ON public.data_assets (source_id, is_active);

CREATE INDEX IF NOT EXISTS idx_data_assets_criticality
    ON public.data_assets (criticality);

CREATE INDEX IF NOT EXISTS idx_asset_columns_asset_pos
    ON public.asset_columns (asset_id, ordinal_position);

CREATE INDEX IF NOT EXISTS idx_asset_columns_fk_lookup
    ON public.asset_columns (asset_id, is_foreign_key)
    WHERE is_foreign_key = TRUE;

CREATE INDEX IF NOT EXISTS idx_asset_dependencies_upstream
    ON public.asset_dependencies (source_id, upstream_asset_id)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_asset_dependencies_downstream
    ON public.asset_dependencies (source_id, downstream_asset_id)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_proposed_changes_source_created
    ON public.proposed_changes (source_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_proposed_changes_target_asset
    ON public.proposed_changes (target_asset_id);

CREATE INDEX IF NOT EXISTS idx_risk_assessments_level_assessed
    ON public.risk_assessments (risk_level, assessed_at DESC);

CREATE INDEX IF NOT EXISTS idx_impacted_assets_assessment_type
    ON public.impacted_assets (assessment_id, impact_type, hop_distance);

CREATE INDEX IF NOT EXISTS idx_impacted_assets_asset_id
    ON public.impacted_assets (asset_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_source_created
    ON public.audit_logs (source_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_event_created
    ON public.audit_logs (event_type, created_at DESC);

COMMIT;
