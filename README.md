# DataTrace AI

### Intelligent Data Lineage & Schema Change Impact Analysis System

[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19.0%20%7C%2015%2B-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Node.js](https://img.shields.io/badge/Node.js-v20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express-v5.3.0-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![React](https://img.shields.io/badge/React-v19.0.0-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-v6.0.7-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v3.4.17-06B6D4?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![React Flow](https://img.shields.io/badge/@xyflow/react-v13.0.3-FF0072)](https://reactflow.dev/)
[![Tests](https://img.shields.io/badge/Tests-62%20Passed-success)](backend/tests/)

---

## Table of Contents

1. [Project Overview](#1-project-overview)
   - [Problem Statement](#problem-statement)
   - [Proposed Solution](#proposed-solution)
   - [Project Objectives](#project-objectives)
   - [Real-World Use Cases](#real-world-use-cases)
   - [Deterministic Rule-Based Intelligence](#deterministic-rule-based-intelligence)
2. [Main Application Features](#2-main-application-features)
   - [1. Overview Dashboard](#1-overview-dashboard)
   - [2. Database Connection & Schema Discovery](#2-database-connection--schema-discovery)
   - [3. Asset Catalog](#3-asset-catalog)
   - [4. Interactive Data Lineage](#4-interactive-data-lineage)
   - [5. Schema Change Impact Simulator](#5-schema-change-impact-simulator)
   - [6. Simulation Reports & History](#6-simulation-reports--history)
   - [Export Capabilities (PDF & CSV)](#export-capabilities-pdf--csv)
3. [Technology Stack](#3-technology-stack)
4. [System Architecture](#4-system-architecture)
   - [Architecture Diagram](#architecture-diagram)
   - [Request-Response Flow](#request-response-flow)
5. [Repository Structure](#5-repository-structure)
6. [Database Architecture](#6-database-architecture)
   - [Dual-Database Architecture](#dual-database-architecture)
   - [Application Database Schema (`datatrace_db`)](#application-database-schema-datatrace_db)
   - [Target Database Schema (`ecommerce_db`)](#target-database-schema-ecommerce_db)
   - [Entity-Relationship Diagrams](#entity-relationship-diagrams)
   - [Database Roles and Least-Privilege Access](#database-roles-and-least-privilege-access)
7. [DBMS Concepts Implemented](#7-dbms-concepts-implemented)
8. [Data Lineage & Dependency Traversal](#8-data-lineage--dependency-traversal)
   - [Dependency Direction Convention](#dependency-direction-convention)
   - [Cycle-Safe Recursive CTE Traversal](#cycle-safe-recursive-cte-traversal)
   - [Worked Traversal Example](#worked-traversal-example)
   - [Structural vs Runtime Impact](#structural-vs-runtime-impact)
9. [Risk Scoring Engine](#9-risk-scoring-engine)
   - [Mathematical Formula](#mathematical-formula)
   - [Formula Parameters and Scoring Weights](#formula-parameters-and-scoring-weights)
   - [Risk Classification Levels](#risk-classification-levels)
   - [Complete Numerical Walkthrough](#complete-numerical-walkthrough)
10. [Supported Schema Operations](#10-supported-schema-operations)
11. [REST API Contract & Endpoints](#11-rest-api-contract--endpoints)
    - [Conventions & Standard Envelopes](#conventions--standard-envelopes)
    - [Endpoint Inventory](#endpoint-inventory)
    - [Detailed Endpoint Specifications](#detailed-endpoint-specifications)
12. [Installation & Setup Guide](#12-installation--setup-guide)
    - [Prerequisites](#prerequisites)
    - [Step 1: Clone Repository](#step-1-clone-repository)
    - [Step 2: Create Databases in PostgreSQL](#step-2-create-databases-in-postgresql)
    - [Step 3: Execute SQL Scripts in Exact Order](#step-3-execute-sql-scripts-in-exact-order)
    - [Step 4: Configure Database User Passwords](#step-4-configure-database-user-passwords)
    - [Step 5: Configure Backend Environment Variables](#step-5-configure-backend-environment-variables)
    - [Step 6: Install Backend Dependencies & Start Server](#step-6-install-backend-dependencies--start-server)
    - [Step 7: Install Frontend Dependencies & Start App](#step-7-install-frontend-dependencies--start-app)
13. [Testing & Verification](#13-testing--verification)
    - [Automated Backend Test Suite](#automated-backend-test-suite)
    - [Frontend Production Build](#frontend-production-build)
    - [Database Verification Queries](#database-verification-queries)
14. [Classroom & Viva Demonstration Guide](#14-classroom--viva-demonstration-guide)
15. [Security & Limitations](#15-security--limitations)
    - [Security Safeguards](#security-safeguards)
    - [Technical Limitations](#technical-limitations)
16. [Documentation References](#16-documentation-references)

---

## 1. Project Overview

**DataTrace AI** is an intelligent database metadata management, dependency lineage visualization, and schema change impact analysis system designed as a college Database Management Systems (DBMS) prototype.

### Problem Statement
In modern production databases, schemas continuously evolve. Database administrators (DBAs) and developers frequently need to add, rename, modify, or drop columns and tables. However, executing DDL operations directly in production carries severe risks:
- Foreign key constraint violations (`FOREIGN KEY ... REFERENCES`).
- Breaking downstream SQL views, materializations, and analytical queries.
- Breaking application backend models, ORM mappings, and API contracts.
- Cascading schema failures that propagate across multi-hop dependencies.

Traditional database tools lack pre-migration blast-radius intelligence, forcing engineers to manually inspect catalogs or rely on trial-and-error migrations.

### Proposed Solution
DataTrace AI introduces a **non-destructive, pre-flight simulation paradigm**:
1. **Automated Schema Discovery**: Live-inspects PostgreSQL system catalogs (`pg_catalog`, `information_schema`) to discover tables, views, primary keys, foreign keys, self-referencing relationships, and SQL view dependencies without reading business records.
2. **Deterministic Metadata Modeling**: Replicates discovered structural metadata into a dedicated management database (`datatrace_db`).
3. **Interactive Visual Lineage**: Renders an interactive DAG (Directed Acyclic Graph) showing upstream parent entities, downstream child tables, foreign keys, and SQL view references using React Flow.
4. **Pre-Migration Blast Radius Simulation**: Allows developers to simulate schema alterations (`DELETE_COLUMN`, `MODIFY_TYPE`, `RENAME_COLUMN`, `ADD_COLUMN`) in memory without altering the live target database (`ecommerce_db`).
5. **Deterministic Risk Scoring**: Evaluates the potential blast radius using a mathematically weighted risk engine (severity, asset criticality, and dependency breadth) and generates actionable migration advice.
6. **Auditing and Report Export**: Stores all assessments in an audit log and allows developers to download full PDF assessment dossiers and CSV historical logs.

### Project Objectives
- Demonstrate advanced DBMS principles: recursive queries, system catalogs, ACID transactions, referential integrity, triggers, stored functions, and least-privilege security roles.
- Provide a clean, presentation-ready web application for visualizing database dependencies.
- Ensure 100% safety: zero DDL execution on target databases and zero exposure of database credentials.

### Real-World Use Cases
- **Database Migration Pre-Flight**: Simulating a column drop before running Alembic, Flyway, or Liquibase scripts.
- **Microservices Refactoring**: Identifying which downstream services or reports depend on a legacy table column.
- **Compliance & Data Governance**: Maintaining an automated, queryable audit trail of schema changes and risk profiles.
- **Incident Prevention**: Stopping high-risk schema changes before they reach staging or production environments.

### Deterministic Rule-Based Intelligence
> [!NOTE]
> The "AI" in DataTrace AI refers to **deterministic schema intelligence**, not an opaque generative neural network or machine learning model.
>
> All dependency graphs are computed using **parameterized recursive Common Table Expressions (CTEs)** over relational foreign keys and view references. All risk scores are calculated using a **transparent, weighted mathematical formula**. Results are 100% reproducible, verifiable, explainable, and audit-compliant.

---

## 2. Main Application Features

The DataTrace AI frontend is organized into six interconnected, presentation-ready modules:

### 1. Overview Dashboard
- **Global KPI Summary**: Real-time counts of discovered assets, tables, SQL views, columns, foreign keys, view references, and total executed simulations.
- **Risk Severity Breakdown**: Clean SVG donut chart and summary cards displaying the distribution of simulated risk levels (`HIGH`, `MEDIUM`, `LOW`).
- **Most Dependent Entities**: Identifies top central hub tables with the highest downstream cascade counts (e.g., `orders`, `customers`).
- **Recent Simulations Audit**: Displays recent change assessments with deep-links to inspect their full impact dossiers.

### 2. Database Connection & Schema Discovery
- **Dual Connection Monitor**: Real-time status indicators for both `appPool` (`datatrace_db`) and `targetPool` (`ecommerce_db`).
- **Read-Only Safeguard Status**: Confirms that target queries execute strictly within `BEGIN READ ONLY ... COMMIT` transactions.
- **Live Schema Inspector**: Inspects target tables, columns, constraints, and dependencies directly from PostgreSQL catalogs before syncing.
- **Metadata Synchronization Trigger**: One-click transactional discovery (`POST /api/assets/sync`) that updates application metadata idempotently with soft-deactivation tracking.

### 3. Asset Catalog
- **Master-Detail Asset Browser**: Filterable directory of all discovered tables and views with schema names, column counts, and criticality ratings.
- **Comprehensive Column Metadata**: Monospace grid detailing column names, data types, nullability, defaults, primary keys, and foreign-key targets.
- **View Definition Viewer**: Syntax-highlighted SQL query viewer for database views (e.g., `order_fulfillment_summary`).
- **DDL Copy Utility**: Instant generation of standard PostgreSQL DDL for tables and views.

### 4. Interactive Data Lineage
- **DAG Visualization**: Powered by `@xyflow/react` with custom styled nodes, smooth Bézier curves, and directional arrows.
- **Edge Differentiation**: Visually distinguishes `FOREIGN_KEY` relationships (blue lines) from `VIEW_REFERENCE` dependencies (green lines).
- **Self-Referencing Loops**: Displays self-referential relationships (such as hierarchical `categories.parent_category_id → categories.category_id`).
- **Filter Controls**: Toggle edge types (All, FK Only, Views Only), search assets by name, and focus the camera on selected nodes.
- **Side Inspector**: Slide-out panel detailing direct upstream parents, downstream dependents, and constraint names.

### 5. Schema Change Impact Simulator
- **Interactive Simulation Form**: Select a base table, pick an operation (`ADD_COLUMN`, `DELETE_COLUMN`, `RENAME_COLUMN`, `MODIFY_TYPE`), choose target columns, and specify proposed properties.
- **Non-Destructive Execution**: Evaluates impact against persisted metadata without executing `ALTER TABLE` or `DROP` statements on the target database.
- **Visual Risk Score Gauge**: Semicircular SVG gauge rendering calculated risk scores (0–100) with color-coded severity tiers.
- **3-Factor Score Breakdown**: Progress bars displaying exact sub-scores for Operation Severity, Asset Criticality, and Dependency Breadth.
- **Cascading Impact Path Table**: Detailed list of all affected downstream tables and views with exact hop distances and propagation paths (e.g., `customers → orders → order_items`).
- **Actionable Migration Advice**: Context-aware recommendations (e.g., advising removal of referencing foreign keys or recreating affected views).
- **Instant Dossier PDF Export**: One-click download of the complete simulation assessment.

### 6. Simulation Reports & History
- **Persistent Assessment Log**: Complete audit log of all simulations stored in `datatrace_db`.
- **Multi-Dimensional Filters**: Filter reports by severity (`HIGH`, `MEDIUM`, `LOW`), operation type, or search by table and column names.
- **Side-by-Side Inspection Drawer**: Inspect historical risk scores, impacted entity paths, and original rationale without leaving the page.
- **Deep Navigation**: Jump directly from a historical report back to the Simulator pre-populated with the target table.

### Export Capabilities (PDF & CSV)
- **Client-Side CSV Export (`csvExport.js`)**:
  - Paginates through all simulation reports in batches of 100.
  - Respects active severity and operation filters as well as search queries.
  - **Formula Injection Protection**: Sanitizes spreadsheet formula injection risks by escaping leading characters (`=`, `+`, `-`, `@`, `\t`, `\r`) with a single quote (`'`).
  - **UTF-8 BOM**: Prepends `\uFEFF` for seamless character rendering in Microsoft Excel and LibreOffice Calc.
- **Client-Side PDF Export (`pdfExport.js`)**:
  - Built using `jspdf` and `jspdf-autotable`.
  - Generates a portrait A4 document with branding, target object specs, risk score badge, 3-factor breakdown table, direct vs. indirect counts, transitive cascade paths table, migration recommendations, and safety disclaimers.

---

## 3. Technology Stack

| Layer | Technology | Version | Purpose in DataTrace AI |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React | `^19.0.0` | Declarative user interface, custom hooks, and state management |
| **Build Tool & Dev Server**| Vite | `^6.0.7` | Fast HMR (Hot Module Replacement) and optimized production rollup bundling |
| **Client-Side Routing** | React Router DOM | `^7.1.0` | Client-side routing across all 6 pages with search parameter synchronization |
| **CSS & Design System** | Tailwind CSS | `^3.4.17` | Utility-first styling, responsive grids, and design system |
| **CSS Post-Processing** | PostCSS / Autoprefixer | `^8.4.49` / `^10.4.20` | Vendor prefixing and modern CSS compilation |
| **Graph Visualization** | @xyflow/react | `^13.0.3` | Interactive node-edge DAG canvas for database dependency lineage |
| **PDF Generation** | jsPDF | `^4.2.1` | Client-side vector PDF generation for simulation assessment reports |
| **PDF Tables Plugin** | jsPDF-AutoTable | `^5.0.9` | Structured tabular rendering of impacted assets and score breakdowns in PDF |
| **Backend Runtime** | Node.js | `>=20.0.0` | Asynchronous JavaScript runtime for server-side REST API |
| **Web Server Framework**| Express.js | `^5.3.0` | REST API routing, centralized validation, and error-handling middleware |
| **PostgreSQL Driver** | pg (node-postgres) | `^8.23.1` | Dual connection pooling (`appPool`, `targetPool`), parameterized queries, transactions |
| **CORS Middleware** | cors | `^2.8.6` | Cross-Origin Resource Sharing control between Vite frontend and Express API |
| **Environment Config** | dotenv | `^18.0.10` | Secure environment variable loading from `.env` |
| **Development Monitor** | nodemon | `^3.1.14` | Automatic backend server restarts on file changes |
| **Automated Testing** | Node.js Test Runner | Native (`node:test`) | Unit, integration, and mock testing suite (62 automated tests) |
| **Primary Databases** | PostgreSQL | `19.0` (15+ compat) | Relational storage for application metadata (`datatrace_db`) and target data (`ecommerce_db`) |
| **Database GUI** | pgAdmin 4 | Latest | Visual database administration, query tool, and schema verification |

---

## 4. System Architecture

### Architecture Diagram

```mermaid
flowchart TD
    subgraph Client["Frontend Client (Browser: localhost:5173)"]
        UI["React 19 UI (Tailwind CSS 3)"]
        Router["React Router v7"]
        Flow["Lineage Graph (@xyflow/react)"]
        PDF["PDF Generator (jsPDF)"]
        CSV["CSV Exporter (Sanitized UTF-8)"]
    end

    subgraph Server["Backend API (Express 5: localhost:5000)"]
        API["Express REST API"]
        Val["Validation & Error Middleware"]
        Ctrl["Controllers (Asset, Lineage, Impact, Reports)"]
        
        subgraph Services["Domain Services"]
            Disc["Schema Discovery Service"]
            Lineage["Lineage Service"]
            Traverse["Recursive CTE Traversal Engine"]
            Risk["Risk Scoring Engine"]
            ReportSvc["Report & Audit Service"]
        end
    end

    subgraph Storage["Dual PostgreSQL Databases (localhost:5432)"]
        subgraph AppDB["Application Database: datatrace_db"]
            AppRole["Role: datatrace_app (Read/Write)"]
            T_Meta["Metadata (data_sources, data_assets, asset_columns, asset_dependencies)"]
            T_Sim["Simulations (proposed_changes, risk_assessments, impacted_assets)"]
            T_Audit["Audit Trail (audit_logs)"]
        end

        subgraph TargetDB["Target Database: ecommerce_db"]
            TargetRole["Role: datatrace_reader (Read-Only)"]
            Catalogs["Catalogs (pg_catalog, information_schema)"]
            BizData["Target Schema (customers, orders, products, views...)"]
        end
    end

    %% Client Interactions
    UI -->|HTTP Requests| Router
    Router -->|Fetch API| API
    UI -->|Client-Side Render| Flow
    UI -->|Download Dossier| PDF
    UI -->|Download History| CSV

    %% Server Internal Routing
    API --> Val
    Val --> Ctrl
    Ctrl --> Services

    %% Service to Database Connections
    Disc -->|SELECT Catalogs ONLY\nBEGIN READ ONLY| TargetRole
    TargetRole --> Catalogs
    
    Traverse -->|Cycle-Safe Recursive CTE| AppRole
    Risk --> ReportSvc
    ReportSvc -->|INSERT Assessment & Audit\nwithTransaction| AppRole
    AppRole --> T_Meta
    AppRole --> T_Sim
    AppRole --> T_Audit

    %% Note: Target data is never queried or modified
    BizData -.->|Untouched During Simulation| TargetDB
```

### Request-Response Flow
1. **Schema Discovery (`POST /api/assets/sync`)**:
   - The user triggers sync from the UI.
   - `schemaDiscovery.js` acquires a client from `targetPool` under `datatrace_reader` with `BEGIN READ ONLY`.
   - It queries `information_schema.tables`, `information_schema.columns`, `pg_constraint`, and `pg_rewrite`.
   - Discovered structures are returned to `assetManager.js`.
   - `assetManager.js` acquires a client from `appPool` under `datatrace_app` and executes a single ACID transaction (`withTransaction`) that updates `data_sources`, upserts `data_assets`, `asset_columns`, and `asset_dependencies`, soft-deactivates missing assets, and logs the event in `audit_logs`.
2. **Interactive Lineage (`GET /api/lineage`)**:
   - The Lineage page requests the active dependency graph.
   - `dependencyEngine.js` queries `datatrace_db` for active `data_assets` and `asset_dependencies`.
   - The backend maps records into React Flow-compatible `{ nodes, edges }` structures.
   - The frontend automatically lays out nodes and renders directional Bézier curves.
3. **Impact Simulation (`POST /api/impact/analyze`)**:
   - The user selects a target table and column and submits an operation (e.g., `DELETE_COLUMN`).
   - `impactAnalyzer.js` validates that the target column exists in `datatrace_db`.
   - It executes a **parameterized recursive CTE** with cycle protection over `asset_dependencies` in `datatrace_db`.
   - Downstream impacted assets are identified with their shortest propagation hop distances.
   - `riskEngine.js` calculates a deterministic score (0–100) and categorizes it as `LOW`, `MEDIUM`, or `HIGH`.
   - The simulation results, risk score, score breakdown, impacted assets, and audit log entry are committed to `datatrace_db` in a single transaction.
   - **Target database `ecommerce_db` is completely untouched**.

---

## 5. Repository Structure

```
DataTraceAI/
├── backend/                             # Express.js REST API Backend
│   ├── config/
│   │   └── db.js                        # Dual PostgreSQL connection pools (appPool, targetPool)
│   ├── controllers/                     # HTTP Request/Response Controllers
│   │   ├── assetController.js           # Handles /api/assets endpoints
│   │   ├── connectionController.js      # Handles /api/connection endpoints
│   │   ├── dashboardController.js       # Handles /api/dashboard endpoint
│   │   ├── impactController.js          # Handles /api/impact/analyze endpoint
│   │   ├── lineageController.js         # Handles /api/lineage endpoints
│   │   └── reportController.js          # Handles /api/reports endpoints
│   ├── middleware/
│   │   ├── errorHandler.js              # Centralized error handler & AppError class
│   │   └── validation.js                # Schema and parameter validation helpers
│   ├── routes/                          # Express Route Definitions
│   │   ├── assetRoutes.js
│   │   ├── connectionRoutes.js
│   │   ├── dashboardRoutes.js
│   │   ├── healthRoutes.js
│   │   ├── impactRoutes.js
│   │   ├── lineageRoutes.js
│   │   └── reportRoutes.js
│   ├── services/                        # Core Business & DBMS Logic
│   │   ├── assetManager.js              # Metadata persistence and soft-deactivation
│   │   ├── dependencyEngine.js          # Dependency mapping and lineage extraction
│   │   ├── impactAnalyzer.js            # Recursive CTE traversal & simulation orchestration
│   │   ├── reportService.js             # Reports retrieval and dashboard metrics
│   │   ├── riskEngine.js                # Deterministic mathematical risk scoring formula
│   │   └── schemaDiscovery.js           # Live PostgreSQL catalog inspection queries
│   ├── tests/                           # Node.js Native Automated Test Suite
│   │   ├── assets.test.js
│   │   ├── connection.test.js
│   │   ├── db.test.js
│   │   ├── health.test.js
│   │   ├── impact.test.js
│   │   ├── lineage.test.js
│   │   └── reports.test.js
│   ├── .env.example                     # Sample backend environment configuration
│   ├── app.js                           # Express application setup and middleware registration
│   ├── package.json                     # Backend dependencies and test scripts
│   └── server.js                        # HTTP server entrypoint (port 5000)
│
├── database/                            # PostgreSQL SQL DDL, DML & Demonstration Scripts
│   ├── demo_company.sql                 # Target database schema (ecommerce_db tables & view)
│   ├── discovery_queries.sql            # Standalone verification queries against pg_catalog
│   ├── functions.sql                    # Standalone DBMS stored functions for datatrace_db
│   ├── joins.sql                        # Standalone demonstration of all SQL join types
│   ├── README.md                        # Database setup and execution order guide
│   ├── roles.sql                        # Least-privilege roles setup (datatrace_app, datatrace_reader)
│   ├── sample_data.sql                  # Fictional seed dataset for ecommerce_db (126 rows)
│   ├── schema.sql                       # Application database schema (datatrace_db 8 core tables)
│   ├── test_functions.sql               # Verification tests for database functions
│   ├── test_joins.sql                   # Verification tests for SQL joins
│   ├── test_triggers.sql                # Verification tests for database triggers
│   ├── test_views.sql                   # Verification tests for reporting views
│   ├── transactions.sql                 # Standalone ACID transaction demonstration scripts
│   ├── triggers.sql                     # Standalone audit and validation triggers
│   └── views.sql                        # Standalone reporting views on datatrace_db
│
├── frontend/                            # React 19 + Vite 6 Frontend Application
│   ├── public/                          # Static assets and icons
│   ├── src/
│   │   ├── components/                  # Shared Reusable UI Components
│   │   │   ├── LineageGraph.jsx         # Custom React Flow graph canvas
│   │   │   ├── Navbar.jsx               # Top navigation bar with status and breadcrumbs
│   │   │   ├── RiskBadge.jsx            # Standardized risk level pill badge
│   │   │   └── Sidebar.jsx              # Navigation sidebar with connection pill
│   │   ├── pages/                       # The Six Application Page Views
│   │   │   ├── Assets.jsx               # Page 3: Asset Catalog & DDL Viewer
│   │   │   ├── Connection.jsx           # Page 2: Connection Monitor & Schema Discovery
│   │   │   ├── Dashboard.jsx            # Page 1: Overview Dashboard & KPI Summary
│   │   │   ├── Lineage.jsx              # Page 4: Interactive Data Lineage
│   │   │   ├── Reports.jsx              # Page 6: Simulation Reports & History
│   │   │   └── Simulator.jsx            # Page 5: Schema Change Impact Simulator
│   │   ├── services/
│   │   │   └── api.js                   # Centralized API client functions
│   │   ├── utils/                       # Export & Data Transformation Utilities
│   │   │   ├── csvExport.js             # Formula-injection-safe CSV exporter with UTF-8 BOM
│   │   │   └── pdfExport.js             # Client-side jsPDF assessment report generator
│   │   ├── App.jsx                      # App root component and page route wrapper
│   │   ├── index.css                    # Tailwind CSS directives and custom typography
│   │   └── main.jsx                     # Vite DOM entrypoint
│   ├── index.html                       # HTML template with Google Fonts (Inter, JetBrains Mono)
│   ├── package.json                     # Frontend dependencies and scripts
│   ├── tailwind.config.js               # Tailwind CSS theme configuration
│   └── vite.config.js                   # Vite configuration with proxy to port 5000
│
├── API_CONTRACT.md                      # Exhaustive REST API specification
├── DATABASE_SPEC.md                     # Exhaustive database specification and schemas
└── README.md                            # Root project documentation (this document)
```

---

## 6. Database Architecture

### Dual-Database Architecture
DataTrace AI strictly enforces isolation between application state and inspected targets:
1. **`datatrace_db` (Application Metadata DB)**:
   - Stores registered data sources, discovered tables, columns, constraints, foreign keys, views, simulated change requests, risk assessment outputs, impacted downstream lists, and immutable audit logs.
   - Connected via `appPool` using the restricted role `datatrace_app`.
2. **`ecommerce_db` (Target Demonstration DB)**:
   - Represents a production e-commerce relational database.
   - Contains 7 tables, 1 view, 7 foreign keys, and 126 sample records.
   - Connected via `targetPool` using the strictly read-only role `datatrace_reader`.

### Application Database Schema (`datatrace_db`)
The schema contains 8 core tables defined in `database/schema.sql`:

1. `data_sources`: Registered target databases (host, port, database, credentials env key, status).
2. `data_assets`: Tables and views discovered from target databases with soft-deactivation tracking.
3. `asset_columns`: Column-level attributes (type, nullability, defaults, PK/FK flags, ordinal position).
4. `asset_dependencies`: Directed dependency edges (`FOREIGN_KEY`, `VIEW_REFERENCE`, `MANUAL`) with column mappings stored in JSONB.
5. `proposed_changes`: Requested schema change proposals (`ADD_COLUMN`, `DELETE_COLUMN`, `RENAME_COLUMN`, `MODIFY_TYPE`) with snapshot details.
6. `risk_assessments`: Calculated risk outputs, total impact counts, traversal depth, score breakdowns, and recommendations.
7. `impacted_assets`: Individual downstream assets impacted by an assessment, including hop distance and dependency path.
8. `audit_logs`: Immutable chronological log of metadata synchronization and simulation events.

### Target Database Schema (`ecommerce_db`)
The schema represents an online commerce system defined in `database/demo_company.sql`:

- `customers`: Customer account profiles, emails, and geographical locations.
- `categories`: Product categories featuring a **self-referencing parent foreign key** (`parent_category_id → category_id`).
- `products`: Items for sale referencing `categories(category_id)`.
- `orders`: Order headers referencing `customers(customer_id)`.
- `order_items`: Line items referencing both `orders(order_id)` and `products(product_id)`.
- `payments`: Transaction records referencing `orders(order_id)`.
- `shipments`: Carrier fulfillment details referencing `orders(order_id)`.
- `order_fulfillment_summary` (SQL View): Multi-table join view aggregating `orders`, `customers`, `payments`, and `shipments`.

### Entity-Relationship Diagrams

#### `datatrace_db` Entity-Relationship Diagram

```mermaid
erDiagram
    data_sources ||--o{ data_assets : "registers"
    data_sources ||--o{ proposed_changes : "scopes"
    data_sources ||--o{ audit_logs : "logs"

    data_assets ||--o{ asset_columns : "contains"
    data_assets ||--o{ asset_dependencies : "upstream_in"
    data_assets ||--o{ asset_dependencies : "downstream_in"
    data_assets ||--o{ proposed_changes : "targets"
    data_assets ||--o{ impacted_assets : "referenced_by"

    asset_columns ||--o{ proposed_changes : "targets_column"

    proposed_changes ||--|| risk_assessments : "produces"
    risk_assessments ||--o{ impacted_assets : "records"

    data_sources {
        integer source_id PK
        varchar source_name UK
        varchar db_engine
        varchar host
        integer port
        varchar database_name
        varchar db_username
        varchar credential_env_key
        boolean is_read_only
        varchar status
    }

    data_assets {
        integer asset_id PK
        integer source_id FK
        varchar schema_name
        varchar asset_name
        varchar asset_type
        varchar criticality
        boolean is_active
    }

    asset_columns {
        integer column_id PK
        integer asset_id FK
        varchar column_name
        varchar data_type
        boolean is_nullable
        boolean is_primary_key
        boolean is_foreign_key
        boolean is_active
    }

    asset_dependencies {
        integer dependency_id PK
        integer source_id FK
        integer upstream_asset_id FK
        integer downstream_asset_id FK
        varchar dependency_type
        varchar constraint_name
        jsonb column_mappings
        boolean is_active
    }

    proposed_changes {
        integer change_id PK
        integer source_id FK
        integer target_asset_id FK
        integer target_column_id FK
        varchar change_type
        jsonb change_details
        varchar proposed_by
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
    }

    impacted_assets {
        integer impact_id PK
        integer assessment_id FK
        integer asset_id FK
        varchar impact_type
        integer hop_distance
        jsonb dependency_path
        text impact_reason
    }

    audit_logs {
        integer log_id PK
        varchar event_type
        varchar actor
        text action_summary
        jsonb details
        timestamptz created_at
    }
```

#### `ecommerce_db` Entity-Relationship Diagram

```mermaid
erDiagram
    customers ||--o{ orders : "places (fk_orders_customer)"
    categories ||--o{ categories : "parent_of (fk_categories_parent)"
    categories ||--o{ products : "classifies (fk_products_category)"
    orders ||--|{ order_items : "contains (fk_order_items_order)"
    products ||--o{ order_items : "ordered_in (fk_order_items_product)"
    orders ||--o{ payments : "paid_by (fk_payments_order)"
    orders ||--o{ shipments : "fulfilled_by (fk_shipments_order)"

    customers {
        integer customer_id PK
        varchar customer_code UK
        varchar first_name
        varchar last_name
        varchar email UK
    }

    categories {
        integer category_id PK
        varchar category_code UK
        varchar category_name UK
        integer parent_category_id FK
    }

    products {
        integer product_id PK
        varchar sku UK
        varchar product_name
        integer category_id FK
        numeric unit_price
    }

    orders {
        integer order_id PK
        varchar order_number UK
        integer customer_id FK
        timestamptz order_date
        numeric total_amount
    }

    order_items {
        integer order_item_id PK
        integer order_id FK
        integer product_id FK
        integer quantity
        numeric line_total
    }

    payments {
        integer payment_id PK
        varchar payment_reference UK
        integer order_id FK
        numeric amount
    }

    shipments {
        integer shipment_id PK
        varchar tracking_number UK
        integer order_id FK
        varchar carrier_name
    }
```

### Database Roles and Least-Privilege Access
The application uses two specialized, non-superuser roles defined in `database/roles.sql`:

1. `datatrace_app` (used by backend `appPool`):
   - Scope: `datatrace_db`.
   - Privileges: `CONNECT`, `USAGE ON SCHEMA public`, `SELECT, INSERT, UPDATE, DELETE` on application tables.
   - Restricted privileges: **Append-only** permissions on `audit_logs` (`SELECT, INSERT` only; `UPDATE` and `DELETE` are revoked). `SELECT`-only permissions on reporting views. `EXECUTE` on database functions.
   - **No DDL privileges**: Cannot drop or alter tables.
2. `datatrace_reader` (used by backend `targetPool`):
   - Scope: `ecommerce_db`.
   - Privileges: `CONNECT`, `USAGE ON SCHEMA public`, `SELECT` on all tables, views, and system catalogs.
   - **Zero write privileges**: `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, and DDL are strictly forbidden.

---

## 7. DBMS Concepts Implemented

The project demonstrates key DBMS concepts both in the live running application and in dedicated SQL modules:

| DBMS Concept | Implementation in Running Application | Demonstration in Standalone SQL Modules |
| :--- | :--- | :--- |
| **Primary Keys** | Enforced on all 8 application tables (`GENERATED ALWAYS AS IDENTITY`) and all 7 target tables | Verified in `database/schema.sql` and `database/demo_company.sql` |
| **Foreign Keys** | Referential integrity between assets, columns, dependencies, changes, and assessments | Demonstrated with cascading and self-referencing relationships in `demo_company.sql` |
| **Unique Constraints** | Enforced on `source_name`, `(source_id, schema_name, asset_name)`, column names, and order numbers | Tested in `database/schema.sql` and `database/demo_company.sql` |
| **Check Constraints** | Validates enumerated status strings, port ranges (1–65535), and positive scores | Enforced in `database/schema.sql` (e.g., `CHECK (risk_score BETWEEN 0 AND 100)`) |
| **SQL Joins** | Extensive `INNER JOIN` and `LEFT JOIN` in controllers and discovery services | All join types (`INNER`, `LEFT`, `RIGHT`, `FULL OUTER`, `CROSS`, `SELF`) demonstrated in `database/joins.sql` |
| **Aggregate Functions** | `COUNT()`, `MAX()`, `MIN()`, `ROUND()`, `FILTER (WHERE ...)` in reporting queries | Comprehensive statistical rollups demonstrated in `database/views.sql` |
| **GROUP BY & HAVING** | Used in dashboard statistics to group risk counts and dependency metrics | Aggregations with `HAVING` filters demonstrated in `database/views.sql` |
| **SQL Views** | Live discovery of `order_fulfillment_summary` via PostgreSQL system catalogs | 7 reporting views with `WITH (security_invoker = true)` created in `database/views.sql` |
| **Stored Functions** | Discovery queries executed via parameterized driver queries | 4 PL/pgSQL stored functions (`SECURITY INVOKER`) implemented in `database/functions.sql` |
| **Database Triggers** | Application logs changes to `audit_logs` using transactional service functions | 5 PL/pgSQL trigger functions and 11 triggers implemented in `database/triggers.sql` |
| **ACID Transactions** | All metadata sync and simulation operations wrapped in `withTransaction` (`BEGIN ... COMMIT / ROLLBACK`) | Multi-step bank transfer and order placement transactions demonstrated in `database/transactions.sql` |
| **Recursive CTEs** | Cycle-safe `WITH RECURSIVE traversal AS (...)` in `impactAnalyzer.js` for dependency traversal | Recursive tree traversal demonstrated in `impactAnalyzer.js` and standalone queries |
| **Database Normalization** | Relational schemas strictly normalized to Third Normal Form (3NF/BCNF) | Documented and verified in `DATABASE_SPEC.md` |
| **Information Schema** | Queries `information_schema.tables` and `information_schema.columns` for portable metadata | Used in `schemaDiscovery.js` and `database/discovery_queries.sql` |
| **PostgreSQL Catalogs** | Queries `pg_catalog.pg_constraint`, `pg_depend`, and `pg_rewrite` for FKs and view definitions | Used in `schemaDiscovery.js` and `database/discovery_queries.sql` |
| **JSONB Storage** | Stores structured score breakdowns, recommendations, column mappings, and audit details | Native PostgreSQL JSONB querying in `schema.sql` and `impactAnalyzer.js` |
| **Roles & Privileges** | Separate non-superuser database users (`datatrace_app`, `datatrace_reader`) | Role isolation and privilege lockdown demonstrated in `database/roles.sql` |
| **Parameterized SQL** | 100% of SQL queries use `$1, $2, ...` bind parameters to eliminate SQL injection | Applied throughout all backend queries in `services/` |

---

## 8. Data Lineage & Dependency Traversal

### Dependency Direction Convention
To avoid ambiguity, DataTrace AI defines lineage direction based on data flow and references:
- **Upstream (Parent / Referenced Asset)**: The entity that provides the referenced key or schema definition.
- **Downstream (Child / Referencing Asset)**: The entity that depends on the upstream parent (holds the foreign key or references the parent in its view definition).

```
[ Upstream Parent: customers ] <--- (fk_orders_customer) --- [ Downstream Child: orders ]
```

When an upstream column in `customers` is modified or deleted, the impact flows **downstream** to `orders`.

### Cycle-Safe Recursive CTE Traversal
Downstream impact propagation is evaluated in `backend/services/impactAnalyzer.js` using a PostgreSQL recursive CTE over `asset_dependencies` in `datatrace_db`:

```sql
WITH RECURSIVE traversal AS (
    -- Anchor member: Direct (hop 1) downstream dependents
    SELECT
        da.asset_id,
        da.schema_name AS asset_schema_name,
        da.asset_name,
        da.asset_type AS asset_type_snapshot,
        da.criticality AS criticality_snapshot,
        1 AS hop_distance,
        ARRAY[$2::integer, da.asset_id] AS visited_ids,
        ARRAY[$3::text, (da.schema_name || '.' || da.asset_name)] AS dependency_path,
        ad.dependency_type AS via_dependency_type,
        ad.constraint_name AS via_constraint_name
    FROM public.asset_dependencies ad
    JOIN public.data_assets da
      ON da.asset_id = ad.downstream_asset_id
     AND da.source_id = ad.source_id
    WHERE ad.source_id = $1
      AND ad.upstream_asset_id = $2
      AND ad.is_active = TRUE
      AND da.is_active = TRUE
      AND ad.downstream_asset_id <> $2

    UNION ALL

    -- Recursive member: Multi-hop (hop > 1) downstream cascades
    SELECT
        da.asset_id,
        da.schema_name AS asset_schema_name,
        da.asset_name,
        da.asset_type AS asset_type_snapshot,
        da.criticality AS criticality_snapshot,
        t.hop_distance + 1 AS hop_distance,
        t.visited_ids || da.asset_id,
        t.dependency_path || (da.schema_name || '.' || da.asset_name),
        ad.dependency_type AS via_dependency_type,
        ad.constraint_name AS via_constraint_name
    FROM traversal t
    JOIN public.asset_dependencies ad
      ON ad.upstream_asset_id = t.asset_id
     AND ad.source_id = $1
     AND ad.is_active = TRUE
    JOIN public.data_assets da
      ON da.asset_id = ad.downstream_asset_id
     AND da.source_id = ad.source_id
     AND da.is_active = TRUE
    WHERE t.hop_distance < 20
      AND ad.downstream_asset_id <> $2
      AND NOT (ad.downstream_asset_id = ANY(t.visited_ids))
),
deduped AS (
    -- Deduplication: Retain the shortest dependency path per impacted asset
    SELECT DISTINCT ON (asset_id)
        asset_id,
        asset_schema_name,
        asset_name,
        asset_type_snapshot,
        criticality_snapshot,
        hop_distance,
        dependency_path,
        via_dependency_type,
        via_constraint_name,
        CASE WHEN hop_distance = 1 THEN 'DIRECT' ELSE 'INDIRECT' END AS impact_type
    FROM traversal
    ORDER BY asset_id, hop_distance ASC
)
SELECT * FROM deduped ORDER BY hop_distance ASC, asset_name ASC;
```

#### Cycle Protection Mechanisms:
1. `visited_ids` Array Tracking: `NOT (ad.downstream_asset_id = ANY(t.visited_ids))` prevents infinite loops in self-referencing or cyclic graphs.
2. Max Traversal Depth: `t.hop_distance < 20` guarantees execution termination even in pathological graphs.
3. Self-Loop Exclusion: `ad.downstream_asset_id <> $2` prevents tables from recursing on themselves.
4. Deduplication: `DISTINCT ON (asset_id) ... ORDER BY asset_id, hop_distance ASC` preserves the shortest path when an asset is reachable via multiple paths.

### Worked Traversal Example
When simulating a change on `public.customers.customer_id`:
- **Direct Downstream (Hop 1)**:
  - `public.orders` (via `FOREIGN KEY fk_orders_customer`)
  - `public.order_fulfillment_summary` (via `VIEW_REFERENCE`)
- **Indirect Downstream (Hop 2)**:
  - `public.order_items` (via `orders → order_items`)
  - `public.payments` (via `orders → payments`)
  - `public.shipments` (via `orders → shipments`)
- **Total Impact Count**: 5 distinct downstream entities (2 direct, 3 indirect).

### Structural vs Runtime Impact
> [!IMPORTANT]
> The traversal engine identifies **structural dependencies**. A detected structural dependency indicates potential impact and highlights objects requiring review. It does not guarantee runtime failure. For example:
> - Dropping an unreferenced column from a table referenced by a view will only break the view if the view explicitly selects that column or uses `SELECT *`.
> - Adding a nullable column does not break existing foreign key constraints.
>
> DataTrace AI highlights structural blast radius so teams can make informed migration decisions.

---

## 9. Risk Scoring Engine

### Mathematical Formula
The risk scoring engine (`backend/services/riskEngine.js`) calculates a deterministic risk score between 0 and 100 using a multi-factor weighted equation:

$$\text{Risk Score} = \text{ROUND}\Big(0.40 \times S + 0.35 \times C_{\max} + 0.25 \times B\Big)$$

Where:
- $S$ = **Operation Severity** (weight $0.40$)
- $C_{\max}$ = **Maximum Asset Criticality** (weight $0.35$)
- $B$ = **Dependency Breadth** (weight $0.25$)

### Formula Parameters and Scoring Weights

#### 1. Operation Severity ($S$)
Reflects the inherent danger of the requested DDL operation:

| Change Type | Severity Score ($S$) | Rationale |
| :--- | :---: | :--- |
| `DELETE_COLUMN` | **100** | Destructive; permanently drops stored data and breaks referencing constraints |
| `MODIFY_TYPE` | **80** | High risk; can trigger type conversion errors or table rewrites |
| `RENAME_COLUMN` | **60** | Moderate risk; invalidates referencing queries, views, and application code |
| `ADD_COLUMN` | **10** | Low risk; non-destructive when adding nullable columns or safe defaults |

#### 2. Maximum Asset Criticality ($C_{\max}$)
Identifies the highest business criticality rating among the target asset and all discovered downstream assets:

$$C_{\max} = \max\Big(\text{Criticality}(A_{\text{target}}),\ \max_{i} \text{Criticality}(A_{\text{downstream}, i})\Big)$$

| Criticality Tier | Score | Typical Assets |
| :--- | :---: | :--- |
| `HIGH` | **100** | Financial transactions, orders, billing, payments |
| `MEDIUM` | **60** | Customers, products, inventory, reporting views |
| `LOW` | **25** | Lookup tables, audit logs, metadata archives |

#### 3. Dependency Breadth ($B$)
Quantifies the reach of the potential blast radius based on the number of distinct downstream assets affected ($N$):

$$B = \min\big(20 \times N,\ 100\big)$$

- If $N = 0 \implies B = 0$
- If $N = 1 \implies B = 20$
- If $N = 3 \implies B = 60$
- If $N \ge 5 \implies B = 100$ (capped at 100)

### Risk Classification Levels

| Calculated Score | Risk Level | Meaning & Recommended Action |
| :---: | :---: | :--- |
| **$\ge 70$** | `HIGH` | Critical blast radius; requires a planned maintenance window, manual review, and full database backups |
| **$40 - 69$** | `MEDIUM` | Moderate impact; requires staging verification and updates to dependent views or queries |
| **$< 40$** | `LOW` | Minimal blast radius; safe for routine deployment with standard staging tests |

### Complete Numerical Walkthrough

#### Scenario: Simulating `DELETE_COLUMN` on `public.customers.customer_id`
1. **Target Asset**: `public.customers` (Criticality: `MEDIUM`)
2. **Operation**: `DELETE_COLUMN` $\implies S = 100$
3. **Downstream Assets Discovered**:
   - `public.orders` (`TABLE`, Criticality: `HIGH` or `MEDIUM`)
   - `public.order_fulfillment_summary` (`VIEW`, Criticality: `MEDIUM`)
   - `public.order_items` (`TABLE`, Criticality: `MEDIUM`)
   - `public.payments` (`TABLE`, Criticality: `MEDIUM`)
   - `public.shipments` (`TABLE`, Criticality: `MEDIUM`)
4. **Calculations**:
   - Maximum Criticality: In our dataset, `customers` and downstream assets evaluate to $C_{\max} = 60$ (`MEDIUM`).
   - Distinct Downstream Count: $N = 5$
   - Dependency Breadth: $B = \min(20 \times 5, 100) = 100$
5. **Weighted Score Computation**:
   $$\text{Raw Score} = (0.40 \times 100) + (0.35 \times 60) + (0.25 \times 100)$$
   $$\text{Raw Score} = 40.0 + 21.0 + 25.0 = 86.0$$
   $$\text{Risk Score} = \text{ROUND}(86.0) = \mathbf{86}$$
6. **Classification**:
   - Score $86 \ge 70 \implies \mathbf{HIGH\ RISK}$.
   - Result matches the live API verification output: `risk_score: 86`, `risk_level: "HIGH"`.

---

## 10. Supported Schema Operations

DataTrace AI supports four common column-level schema alterations:

| Operation | Target Object | Column Required? | Required Input Fields | Validation & Safety Rules |
| :--- | :---: | :---: | :--- | :--- |
| `ADD_COLUMN` | Base `TABLE` | No (`null`) | `target_column_name`, `data_type`, `is_nullable`, optional `default_value` | Rejects duplicate column names on target table. Cannot target views. |
| `DELETE_COLUMN` | Base `TABLE` | Yes | `target_column_id` | Validates that column exists and is active. Captures data type snapshot. |
| `RENAME_COLUMN` | Base `TABLE` | Yes | `target_column_id`, `new_column_name` | Rejects identical names and collisions with existing columns on the table. |
| `MODIFY_TYPE` | Base `TABLE` | Yes | `target_column_id`, `new_data_type` | Rejects identical types; requires a valid PostgreSQL data type string. |

> [!CAUTION]
> The Simulator **never executes DDL statements** (`ALTER TABLE`, `DROP COLUMN`) against `ecommerce_db`. All evaluations are performed in-memory and recorded in `datatrace_db`.

---

## 11. REST API Contract & Endpoints

### Conventions & Standard Envelopes
- **Base URL**: `http://localhost:5000`
- **Content-Type**: `application/json`
- **Standard Success Envelope**:
  ```json
  {
    "success": true,
    "data": { ... }
  }
  ```
- **Standard Error Envelope**:
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable description",
      "details": { ... }
    }
  }
  ```

### Endpoint Inventory

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Root server health and status check |
| `GET` | `/api/health/db` | Verifies dual connectivity to `datatrace_db` and `ecommerce_db` |
| `GET` | `/api/connection/status` | Reports dual connection health, versions, and schema status |
| `GET` | `/api/connection/schema` | Live inspection of target tables, views, PKs, FKs, and dependencies |
| `POST` | `/api/assets/sync` | Atomically discovers and persists target metadata into `datatrace_db` |
| `GET` | `/api/assets` | Retrieves all active discovered assets with optional search and type filters |
| `GET` | `/api/assets/:id` | Retrieves full metadata and column specifications for an asset |
| `GET` | `/api/assets/:id/columns` | Retrieves ordered column dropdown data for an asset |
| `GET` | `/api/lineage` | Returns full node and edge graph data for React Flow visualization |
| `GET` | `/api/lineage/:id` | Returns direct upstream and downstream dependencies for a specific asset |
| `POST` | `/api/impact/analyze` | Simulates a proposed schema change and computes the risk score |
| `GET` | `/api/reports` | Retrieves paginated historical assessments with filtering |
| `GET` | `/api/reports/:id` | Retrieves the complete assessment dossier by assessment ID |
| `GET` | `/api/dashboard` | Returns aggregated metrics, risk distribution, and hub assets |

### Detailed Endpoint Specifications

#### `POST /api/impact/analyze`
**Request Payload**:
```json
{
  "target_asset_id": 1,
  "target_column_id": 1,
  "change_type": "DELETE_COLUMN",
  "proposed_details": {},
  "rationale": "Evaluating blast radius for customer_id removal",
  "proposed_by": "dba_admin"
}
```

**Success Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "change_id": 4,
    "assessment_id": 4,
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
      "rationale": "Evaluating blast radius for customer_id removal",
      "proposed_by": "dba_admin"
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
        "asset_id": 4,
        "asset_schema_name": "public",
        "asset_name": "orders",
        "asset_type_snapshot": "TABLE",
        "criticality_snapshot": "HIGH",
        "impact_type": "DIRECT",
        "hop_distance": 1,
        "dependency_path": ["public.customers", "public.orders"],
        "via_dependency_type": "FOREIGN_KEY",
        "via_constraint_name": "fk_orders_customer",
        "impact_reason": "Potential direct structural impact: public.orders has a FOREIGN_KEY dependency (fk_orders_customer) on public.customers."
      }
    ],
    "assessed_at": "2026-11-29T18:00:00.000Z"
  }
}
```

---

## 12. Installation & Setup Guide

### Prerequisites
- **Operating System**: Windows 10/11, macOS, or Linux.
- **Node.js**: v20.x or higher installed ([nodejs.org](https://nodejs.org/)).
- **PostgreSQL**: PostgreSQL 19.0 (compatible with 15+) running locally on port `5432` ([postgresql.org](https://www.postgresql.org/)).
- **pgAdmin 4**: Or the standard `psql` command-line utility.
- **Git**: Installed and configured.

---

### Step 1: Clone Repository
Open Windows PowerShell and clone the project:

```powershell
git clone https://github.com/SibtainRaza93/DataTraceAI.git
cd DataTraceAI/DataTraceAI
```

---

### Step 2: Create Databases in PostgreSQL
> [!WARNING]
> If you are setting up an existing installation with populated data, **do not drop or recreate your databases**. Skip to Step 5.

Open **pgAdmin 4** (or `psql` as user `postgres`) and run the following two commands **one at a time** (PostgreSQL disallows `CREATE DATABASE` inside a multi-statement block):

```sql
CREATE DATABASE datatrace_db;
```

```sql
CREATE DATABASE ecommerce_db;
```

---

### Step 3: Execute SQL Scripts in Exact Order
To guarantee that tables, roles, permissions, functions, triggers, and views are established correctly, execute the scripts in the following order:

| Step | Script File | Target Database in pgAdmin | Executed By | Purpose |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `database/schema.sql` | `datatrace_db` | Superuser (`postgres`) | Creates the 8 application tables and 13 indexes |
| **2** | `database/demo_company.sql` | `ecommerce_db` | Superuser (`postgres`) | Creates 7 e-commerce tables, FK indexes, and 1 view |
| **3** | `database/sample_data.sql` | `ecommerce_db` | Superuser (`postgres`) | Seeds 126 sample records idempotently |
| **4** | `database/roles.sql` (Section 1) | `postgres` | Superuser (`postgres`) | Creates roles `datatrace_app` and `datatrace_reader` |
| **5** | Set Passwords (see Step 4) | `postgres` | Superuser (`postgres`) | Sets strong local passwords for both roles |
| **6** | `database/roles.sql` (Section 2) | `datatrace_db` | Superuser (`postgres`) | Grants `datatrace_app` read/write & append-only audit permissions |
| **7** | `database/roles.sql` (Section 3) | `ecommerce_db` | Superuser (`postgres`) | Grants `datatrace_reader` strictly read-only catalog access |
| **8** | `database/functions.sql` | `datatrace_db` | Superuser (`postgres`) | Installs 4 stored functions with `EXECUTE` granted to `datatrace_app` |
| **9** | `database/triggers.sql` | `datatrace_db` | Superuser (`postgres`) | Installs integrity and audit triggers |
| **10**| `database/views.sql` | `datatrace_db` | Superuser (`postgres`) | Installs 7 reporting views with `SELECT` granted to `datatrace_app` |

---

### Step 4: Configure Database User Passwords
Open a Query Tool tab connected to `postgres` and execute the following (replace `<your_app_password>` and `<your_reader_password>` with your chosen local passwords):

```sql
ALTER ROLE datatrace_app WITH PASSWORD '<your_app_password>';
ALTER ROLE datatrace_reader WITH PASSWORD '<your_reader_password>';
```

---

### Step 5: Configure Backend Environment Variables
Navigate to the `backend/` directory, copy the example environment file, and edit it:

```powershell
cd backend
Copy-Item .env.example .env
```

Open `backend/.env` in an editor and set your passwords:

```env
PORT=5000

APP_DB_HOST=localhost
APP_DB_PORT=5432
APP_DB_NAME=datatrace_db
APP_DB_USER=datatrace_app
APP_DB_PASSWORD=<your_app_password>

TARGET_DB_HOST=localhost
TARGET_DB_PORT=5432
TARGET_DB_NAME=ecommerce_db
TARGET_DB_USER=datatrace_reader
TARGET_DB_PASSWORD=<your_reader_password>
```

> [!CAUTION]
> Never commit real database passwords to version control. The `.env` file is ignored by `.gitignore`.

---

### Step 6: Install Backend Dependencies & Start Server
In the `backend/` directory, install packages and start the server:

```powershell
npm install
npm run dev
```

You should see:
```
[Database] Successfully connected to datatrace_db (app pool)
[Database] Successfully connected to ecommerce_db (target pool)
DataTrace AI running on port 5000
```

---

### Step 7: Install Frontend Dependencies & Start App
Open a **new** PowerShell terminal, navigate to the `frontend/` directory, install packages, and start the development server:

```powershell
cd frontend
npm install
npm run dev
```

Open your browser to:
```
http://localhost:5173
```

---

## 13. Testing & Verification

### Automated Backend Test Suite
The backend test suite uses the native Node.js test runner and tests all endpoints, controllers, recursive CTE traversals, risk scoring calculations, and error handlers:

```powershell
cd backend
node --test tests/*.test.js
```

**Verified Test Results**:
```
# tests 62
# suites 23
# pass 62
# fail 0
# cancelled 0
# skipped 0
# duration_ms 2873.02
```

### Frontend Production Build
Verify that the frontend compiles cleanly for production with zero bundle errors:

```powershell
cd frontend
npm run build
```

**Verified Build Output**:
```
vite v6.0.7 building for production...
✓ 323 modules transformed.
dist/index.html                              0.98 kB │ gzip:   0.53 kB
dist/assets/index-Cm7xqk8i.css              44.82 kB │ gzip:   8.38 kB
dist/assets/index-b84lnPBj.js            1,104.60 kB │ gzip: 344.17 kB
✓ built in 14.57s
```

### Database Verification Queries
Run these queries in **pgAdmin 4** to verify table and sample data counts:

```sql
-- In datatrace_db: Verify application tables
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;
-- Expected: 8 tables (asset_columns, asset_dependencies, audit_logs, data_assets, data_sources, impacted_assets, proposed_changes, risk_assessments)

-- In ecommerce_db: Verify seeded sample data
SELECT 'customers' AS tbl, count(*) FROM customers
UNION ALL SELECT 'categories', count(*) FROM categories
UNION ALL SELECT 'products', count(*) FROM products
UNION ALL SELECT 'orders', count(*) FROM orders
UNION ALL SELECT 'order_items', count(*) FROM order_items
UNION ALL SELECT 'payments', count(*) FROM payments
UNION ALL SELECT 'shipments', count(*) FROM shipments;
-- Expected total: 126 records across all 7 tables
```

---

## 14. Classroom & Viva Demonstration Guide

Follow this 7-step presentation flow for a classroom or viva demonstration:

1. **Step 1: System Overview & Dashboard (`/`)**
   - Show the Overview Dashboard. Point out the live KPI summary cards, the SVG risk distribution donut chart, and the top critical assets (`orders`, `customers`).
2. **Step 2: Dual Connection & Discovery (`/connection`)**
   - Navigate to Database Connection. Show the dual connection cards (`appPool` on `datatrace_db` and `targetPool` on `ecommerce_db`).
   - Highlight the **Read-Only Safeguard** pill (`BEGIN READ ONLY`).
   - Click **Sync Metadata**. Explain that this executes catalog discovery queries against `pg_catalog` without accessing customer records, then saves the metadata transactionally in `datatrace_db`.
3. **Step 3: Asset Catalog & DDL Viewer (`/assets`)**
   - Navigate to Asset Catalog. Select `customers` to show column metadata (PK, nullability, data types).
   - Click the **View Definition** tab on `order_fulfillment_summary` to show the underlying multi-table join SQL.
4. **Step 4: Interactive Lineage Canvas (`/lineage`)**
   - Open Interactive Lineage. Show the full DAG graph.
   - Point out the blue foreign key edges and green view reference edges.
   - Highlight the self-referencing loop on `categories`.
   - Click on `customers` to inspect its upstream parents and downstream dependents in the side drawer.
5. **Step 5: Blast Radius Simulation (`/simulator`)**
   - Navigate to Simulator.
   - Select Table: `customers`.
   - Select Operation: `DELETE_COLUMN`.
   - Select Column: `customer_id`.
   - Enter Rationale: `"Demonstration viva test: Dropping customer primary key"`.
   - Click **Run Simulation**.
   - Show the resulting **Risk Score of 86 (HIGH Risk)** on the gauge.
   - Walk through the 3-factor breakdown: Severity (100), Criticality (60), Breadth (100).
   - Review the impacted downstream cascade table (`orders`, `order_items`, `payments`, `shipments`, `order_fulfillment_summary`).
   - Review the context-aware migration recommendations.
6. **Step 6: Proof of Safety in pgAdmin**
   - Open **pgAdmin 4** on `ecommerce_db`. Run:
     ```sql
     SELECT column_name FROM information_schema.columns WHERE table_name = 'customers' AND column_name = 'customer_id';
     ```
   - Prove that `customer_id` is **still present and untouched**. Emphasize that the simulation was completely non-destructive.
7. **Step 7: Audit History, CSV & PDF Export (`/reports`)**
   - Open Simulation Reports & History. Show the new simulation recorded in the audit log.
   - Click **Download PDF** on the report row to generate the formal assessment dossier.
   - Click **Export CSV** in the header to download the complete sanitized audit log.

---

## 15. Security & Limitations

### Security Safeguards
- **Least-Privilege Database Roles**: `datatrace_reader` has read-only privileges on `ecommerce_db` and cannot modify data. `datatrace_app` has limited DML permissions on `datatrace_db` and cannot execute DDL.
- **Transactional Read-Only Enforcement**: Every discovery query executed on `targetPool` is wrapped in `BEGIN READ ONLY ... COMMIT`.
- **Zero Plaintext Passwords in DB**: Database tables store environment variable keys (e.g., `TARGET_DB_PASSWORD`) rather than raw passwords.
- **SQL Injection Prevention**: 100% of SQL queries use parameterized arguments (`$1, $2, ...`).
- **CSV Formula Injection Sanitization**: All exported CSV cells are checked for injection characters (`=`, `+`, `-`, `@`, `\t`, `\r`) and escaped with a single quote (`'`).
- **Sanitized Error Envelopes**: Production server errors never expose internal database stack traces, table structures, or system paths.

### Technical Limitations
- **PostgreSQL Specific**: The current catalog discovery queries leverage PostgreSQL-specific system catalogs (`pg_catalog.pg_constraint`, `pg_depend`, `pg_rewrite`). Expanding to MySQL or Oracle would require additional catalog adapters.
- **Structural vs. Runtime Lineage**: The engine evaluates structural dependencies defined by foreign keys and view definitions. It does not inspect dynamic SQL embedded inside external application code.
- **Column-Level Granularity**: View dependencies are tracked at the asset level (`VIEW_REFERENCE`). Column-level AST parsing of arbitrary SQL view definitions is planned for future iterations.

---

## 16. Documentation References

For further architectural and technical details, consult the following project documentation files:

- [DATABASE_SPEC.md](DATABASE_SPEC.md) — Complete database specification, table schemas, JSONB contracts, ER diagrams, and trigger specifications.
- [API_CONTRACT.md](API_CONTRACT.md) — Complete REST API contract, request payloads, response envelopes, error codes, and query parameters.
- [database/README.md](database/README.md) — Database installation, script execution order, and verification guide.
- [database/TEST_RESULTS.md](database/TEST_RESULTS.md) — Comprehensive verification results for SQL functions, joins, triggers, and views.

---

## Credits & License

**DataTrace AI** was developed as an educational Database Management Systems (DBMS) project.

- **Developer**: Sibtain Raza ([@SibtainRaza93](https://github.com/SibtainRaza93))
- **Course**: Database Management Systems (DBMS)
- **License**: MIT Open Source License
