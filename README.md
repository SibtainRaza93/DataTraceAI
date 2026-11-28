# DataTrace AI

**Database metadata discovery, dependency visualization and schema change impact assessment**

DataTrace AI is a PostgreSQL-focused application designed to help developers and database administrators understand relationships between database assets and evaluate the potential consequences of schema changes before applying them. It combines relational metadata, directed dependency graphs, explainable risk scoring and assessment history in a Streamlit interface.

> **Project status:** Development-stage academic DBMS project. This repository contains the starter structure and implementation contracts. The capabilities described below are the intended system behavior, not a claim that all modules are already implemented or tested.

## Contents

- [Problem statement](#problem-statement)
- [Core features](#core-features)
- [System architecture](#system-architecture)
- [Technology stack](#technology-stack)
- [Database design](#database-design)
- [Impact analysis](#impact-analysis)
- [Risk assessment](#risk-assessment)
- [Repository structure](#repository-structure)
- [Installation and configuration](#installation-and-configuration)
- [Application workflow](#application-workflow)
- [Backend interface](#backend-interface)
- [Security and data integrity](#security-and-data-integrity)
- [Testing and validation](#testing-and-validation)
- [DBMS concepts](#dbms-concepts)
- [Team collaboration](#team-collaboration)
- [Limitations and future enhancements](#limitations-and-future-enhancements)

## Problem statement

Relational databases contain interconnected tables, columns, constraints, views and application-level dependencies. Renaming a column, changing its data type or removing a key can affect dependent queries, relationships and reports. Manually identifying these dependencies becomes increasingly difficult as a schema grows.

DataTrace AI addresses this problem by discovering database metadata, organizing it into a dependency model and providing a non-destructive environment for assessing proposed changes. Its objective is to support informed decisions rather than automatically modify a database or guarantee that a migration will succeed.

## Core features

| Feature | Intended capability |
| --- | --- |
| Automatic Database Connection & Schema Discovery | Connect to PostgreSQL and import visible schema metadata. |
| Data Asset Management | Browse assets and columns, assign criticality and register dependencies. |
| Interactive Data Lineage Visualization | Explore upstream and downstream structural relationships. |
| Schema Change Simulator | Evaluate hypothetical column-level changes without executing DDL. |
| Multi-Level Impact Analysis | Identify direct and indirect downstream assets. |
| Intelligent Risk Scoring & Recommendations | Calculate an explainable risk score and suggest review actions. |
| Assessment History & Reports | Persist assessments, inspect results and export CSV reports. |

### 1. Automatic Database Connection & Schema Discovery

The user supplies a source name, host, port, database, schema, username and password. The backend validates connectivity and reads PostgreSQL catalog or information schema metadata for accessible tables, views, column names, data types, nullability, primary keys and foreign keys. Composite foreign keys must be handled correctly. Business records are not queried or imported.

Discovered metadata is normalized into the internal database. Repeated discovery preserves stable identifiers and user-defined criticality, avoids duplicates and marks missing discovered objects inactive only after a successful scan. Manual dependencies must not be overwritten by discovery.

### 2. Data Asset Management

Assets are tables or views associated with a registered source. Users can browse and search assets, inspect columns, maintain descriptions and classify business criticality as LOW, MEDIUM or HIGH. Manual dependencies can represent known SQL queries, views or reporting relationships not captured by automatic foreign-key discovery. Dependencies are restricted to the same source in the initial implementation. Referenced assets are retained to protect assessment history.

### 3. Interactive Data Lineage Visualization

A directed graph represents assets as nodes and dependencies as edges. Arrows point from upstream to downstream: for a foreign key, from the referenced table to the referencing table. The interface is intended to provide source filtering, asset labels and dependency-type information. Foreign-key edges represent structural relationships, not verified runtime data movement or complete column-level lineage.

### 4. Schema Change Simulator

| Operation | Required input |
| --- | --- |
| `DELETE` | Existing asset and column |
| `RENAME` | Existing asset and column, proposed name |
| `MODIFY_TYPE` | Existing asset and column, proposed data type |
| `ADD_COLUMN` | Asset, proposed column name and type |

The backend validates inputs and records the proposed operation. It does not issue `ALTER TABLE`, `DROP` or other modifying statements against the target database. The initial ADD_COLUMN severity assumes a low-impact addition; constraints, defaults and migration costs are not fully modeled.

### 5. Multi-Level Impact Analysis

The analysis engine traverses downstream dependencies, distinguishes direct from indirect impact, handles cycles and deduplicates affected assets. It retains the shortest dependency distance for each asset and excludes the selected target itself from the affected list. Results represent conservative potential table-level impacts, not confirmed failures.

### 6. Intelligent Risk Scoring & Recommendations

The risk engine combines operation severity, asset criticality and the number of affected assets into a transparent score from 0 to 100. Recommendations are rule-based and operation-specific. No trained machine-learning model, external AI API or probabilistic prediction is required.

### 7. Assessment History & Reports

Proposed changes, assessment results and impacted assets are stored atomically in the internal database. The interface is intended to show previous assessments, risk levels, affected asset counts, dependency depths and recommendations, with CSV export. Metadata modifications are recorded through audit logging. History uses stable asset identifiers rather than immutable full-schema snapshots.

## System architecture

```mermaid
flowchart TD
    U[User] --> UI[Streamlit interface]
    UI --> API[Python backend facade]
    API --> D[Connection and schema discovery]
    API --> A[Asset management]
    API --> G[Dependency and impact engine]
    G --> R[Risk engine]
    API --> H[History and report service]
    D -->|Read-only metadata queries| T[(ecommerce_db / target PostgreSQL)]
    D -->|Metadata import| M[(datatrace_db)]
    A <--> M
    G -->|Read dependencies| M
    H <--> M
    R --> H
```

The presentation layer calls a Python interface rather than issuing SQL directly. The backend owns validation, database access, graph analysis and persistence. PostgreSQL enforces relational integrity. The target connection and internal application connection have distinct responsibilities and permissions.

## Technology stack

| Technology | Purpose |
| --- | --- |
| Python 3.12 | Application and analysis logic |
| Streamlit | Interactive web interface |
| PostgreSQL | Metadata persistence and demonstration source |
| SQL / PL/pgSQL | Queries, constraints, views, triggers and stored routines |
| psycopg2-binary | PostgreSQL connectivity |
| NetworkX | Directed graph traversal and dependency analysis |
| Plotly | Interactive visualizations |
| pandas | Tabular results and CSV processing |
| python-dotenv | Local environment configuration |
| pytest | Automated Python testing |
| Git and GitHub | Version control and collaboration |
| pgAdmin (optional) | Database administration and SQL execution |

## Database design

### Separation of databases

| Database | Purpose | Application access |
| --- | --- | --- |
| `datatrace_db` | Registered sources, metadata, dependencies, assessments and audit records | Read/write |
| `ecommerce_db` | Fictional e-commerce schema used to demonstrate discovery and impact analysis | Read-only |

The target can be another supported PostgreSQL database; the demo database is not a requirement of the metadata model. Credentials are not stored in metadata tables.

### Internal relational model

The proposed baseline is defined in [DATABASE_SPEC.md](DATABASE_SPEC.md).

| Table | Primary key | Responsibility |
| --- | --- | --- |
| `data_source` | `source_id` | Registered PostgreSQL source and schema identity |
| `data_asset` | `asset_id` | Tables/views, descriptions, criticality and active status |
| `asset_column` | `column_id` | Column metadata, type, key and nullability information |
| `dependency` | `dependency_id` | Directed asset relationships and discovery origin |
| `change_event` | `change_id` | Proposed schema operations |
| `impact_analysis` | `assessment_id` | Risk score, recommendations and assessment timestamp |
| `impacted_asset` | `impact_record_id` | Affected assets, dependency depth and reason |
| `audit_log` | `log_id` | Metadata operation history |

```mermaid
erDiagram
    data_source ||--o{ data_asset : contains
    data_asset ||--o{ asset_column : contains
    data_asset ||--o{ dependency : upstream
    data_asset ||--o{ dependency : downstream
    data_asset ||--o{ change_event : targets
    asset_column o|--o{ change_event : specifies
    change_event ||--o| impact_analysis : assessed_by
    impact_analysis ||--o{ impacted_asset : includes
    data_asset ||--o{ impacted_asset : references
```

`audit_log` is a separate operation log. Identity primary keys, foreign keys, uniqueness constraints, operation-specific checks and restrictive deletion rules protect the model. Risk level and affected count are derived rather than redundantly stored. Indexes support foreign-key lookups and graph traversal. The database owner should document functional dependencies and verify normalization through 3NF against the final implemented schema.

### Demonstration database

| Asset | Role |
| --- | --- |
| `customers` | Customer identity and details |
| `products` | Product catalog |
| `orders` | Orders associated with customers |
| `order_items` | Products and quantities associated with orders |
| `payments` | Payments associated with orders |
| `inventory` | Product stock quantities |
| `sales_report` | View joining orders and payments |

```mermaid
flowchart LR
    customers --> orders
    orders --> payments
    orders --> order_items
    products --> order_items
    products --> inventory
    orders -.-> sales_report
    payments -.-> sales_report
```

Solid arrows represent foreign-key-based dependencies; dashed arrows represent view/report dependencies to be registered manually unless view dependency discovery is implemented. All demonstration records are fictional.

## Impact analysis

Let each active asset be a node in a directed graph and each active dependency an edge from upstream to downstream. Breadth-first search (BFS), or an equivalent cycle-safe recursive SQL query, identifies reachable downstream assets.

```text
visited = {target}
queue = [(target, 0)]
results = []
while queue is not empty:
    current, depth = dequeue(queue)
    for downstream in active_successors(current):
        if downstream not in visited:
            add downstream to visited
            append (downstream, depth + 1) to results
            enqueue (downstream, depth + 1)
return results
```

- Depth 1: direct impact.
- Depth greater than 1: indirect impact.
- Unreachable assets: no impact identified by the available graph.

With adjacency lists, BFS takes O(V + E) time and O(V) auxiliary space for the reachable graph, excluding graph storage. Source isolation, active-status filtering and cycle handling are essential. Column-level proposals are evaluated against table-level dependencies in the baseline.

For example, deleting `customers.customer_id` identifies `orders` at depth 1 and `payments` and `order_items` at depth 2. A registered `sales_report` dependency may also be reached. This does not mean every affected asset will necessarily fail.

## Risk assessment

### Scoring model

```text
Risk = round(0.40 × S + 0.35 × C + 0.25 × B)
B = min(20 × N, 100)
```

Where S is change severity, C is maximum criticality across the target and affected assets, and N is the number of distinct affected downstream assets (excluding the target).

| Change | Severity |
| --- | ---: |
| DELETE | 100 |
| MODIFY_TYPE | 80 |
| RENAME | 60 |
| ADD_COLUMN | 10 |

| Criticality | Value |
| --- | ---: |
| LOW | 25 |
| MEDIUM | 60 |
| HIGH | 100 |

| Score | Risk level |
| --- | --- |
| 70–100 | HIGH |
| 40–69 | MEDIUM |
| 0–39 | LOW |

Illustrative calculation: a DELETE with HIGH maximum criticality and two affected assets yields `round(40 + 35 + 10) = 85`, classified as HIGH. This is a simplified example, not the complete e-commerce traversal result.

### Recommendations

| Operation | Suggested review |
| --- | --- |
| DELETE | Review keys, constraints, dependent queries and reports; plan a safe migration. |
| RENAME | Identify references and coordinate updates to queries, views and application code. |
| MODIFY_TYPE | Check conversion compatibility, foreign-key types and dependent consumers. |
| ADD_COLUMN | Review defaults, nullability, constraints and compatibility with existing consumers. |

The weights and thresholds are project-defined heuristics, not empirically calibrated probabilities. A low score does not guarantee safety.

## Repository structure

```text
DataTraceAI/
├── app.py
├── README.md
├── DATABASE_SPEC.md
├── API_CONTRACT.md
├── requirements.txt
├── .env.example
├── .gitignore
├── backend/
│   ├── __init__.py
│   ├── api.py
│   ├── db_connection.py
│   ├── schema_discovery.py
│   ├── asset_manager.py
│   ├── dependency_engine.py
│   ├── impact_analyzer.py
│   ├── risk_engine.py
│   └── report_service.py
├── frontend/
│   ├── __init__.py
│   ├── dashboard.py
│   ├── connection_page.py
│   ├── assets_page.py
│   ├── lineage_page.py
│   ├── simulator_page.py
│   ├── reports_page.py
│   └── mock_data.py
├── database/
│   ├── schema.sql
│   ├── demo_company.sql
│   ├── sample_data.sql
│   ├── views.sql
│   ├── triggers.sql
│   ├── functions.sql
│   ├── joins.sql
│   └── transactions.sql
└── tests/
    └── __init__.py
```

## Installation and configuration

### Prerequisites

Install Python 3.12, Git and a running PostgreSQL server. pgAdmin is optional. The following commands use Windows PowerShell and assume execution from the repository root.

### 1. Clone the repository

```powershell
git clone https://github.com/SibtainRaza93/DataTraceAI.git
cd DataTraceAI
```

Skip cloning if you already have the local repository.

### 2. Create a virtual environment and install dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 3. Configure the internal database connection

```powershell
Copy-Item .env.example .env
```

Edit `.env` locally using the variables defined in `.env.example`:

```dotenv
DB_HOST=localhost
DB_PORT=5432
DB_NAME=datatrace_db
DB_USER=postgres
DB_PASSWORD=replace_locally
```

The username shown matches the starter example; use a dedicated appropriately privileged application role where possible. Replace the password locally and never commit `.env`. Do not overwrite an existing configured `.env` unnecessarily. Target connection details are supplied at runtime through the application, not through these internal database variables.

### 4. Initialize PostgreSQL databases

Create `datatrace_db` and `ecommerce_db` using pgAdmin or PostgreSQL administration tools. Run the completed scripts against the correct database using its Query Tool.

| Order | Script | Database |
| --- | --- | --- |
| 1 | `database/schema.sql` | `datatrace_db` |
| 2 | `database/views.sql` | `datatrace_db` |
| 3 | `database/triggers.sql` | `datatrace_db` |
| 4 | `database/functions.sql` | `datatrace_db` |
| 5 (optional) | `database/sample_data.sql` | `datatrace_db` |
| Independent | `database/demo_company.sql` | `ecommerce_db` |

This is the baseline order from the starter documentation; the database owner must verify dependencies and update it if implementation requires a different order. The SQL files are initially placeholders. `joins.sql` and `transactions.sql` are educational demonstrations, not startup scripts. Avoid loading internal fixtures that conflict with live discovery.

Create a separate non-owner reader role for the target with database CONNECT, schema USAGE and SELECT on intended tables/views so metadata is visible. Do not grant target write or DDL privileges. Use read-only transactions as an additional safeguard.

### 5. Start the application

```powershell
.\.venv\Scripts\python.exe -m streamlit run app.py
```

Open the local URL printed by Streamlit (typically `http://localhost:8501`). The starter application is a placeholder until the modules and database scripts are implemented.

## Application workflow

1. Start PostgreSQL and initialize both databases.
2. Launch the Streamlit application and open the connection page.
3. Enter the demo source connection details using the target reader account.
4. Test the connection and import the visible schema metadata.
5. Browse assets, inspect columns and assign criticality.
6. Explore the dependency graph and register any known missing report dependencies.
7. Select an asset, column and proposed change in the simulator.
8. Review direct/indirect impacts, risk score and recommendations.
9. Inspect the saved assessment in history and export its report as CSV.
10. Verify that the original target schema remains unchanged.

## Backend interface

[API_CONTRACT.md](API_CONTRACT.md) defines the shared Python interface and return structures. The frontend uses `from backend import api` in real mode and `from frontend import mock_data as api` in explicit mock mode. There is no separate HTTP API in the baseline.

| Function | Responsibility |
| --- | --- |
| `test_connection(config)` | Validate source connectivity |
| `discover_schema(config)` | Import metadata atomically |
| `get_sources()` | List registered sources |
| `get_assets(source_id)` | List active assets |
| `get_columns(asset_id)` | List active columns |
| `update_asset(asset_id, criticality, description)` | Update metadata |
| `add_dependency(upstream_asset_id, downstream_asset_id, dependency_type)` | Register a manual edge |
| `get_dependencies(source_id)` | Retrieve active graph edges |
| `analyze_impact(asset_id, column_id, change_type, proposed_name=None, proposed_data_type=None)` | Analyze and persist assessment |
| `get_history(source_id)` | Retrieve previous assessments |
| `get_assessment(assessment_id)` | Retrieve assessment details |
| `get_statistics(source_id)` | Retrieve dashboard counts |

Both providers must return compatible dictionaries and lists. Validation failures use `ValueError`; sanitized connection/database failures use `RuntimeError`. Real mode must not silently fall back to mock data. Streamlit form submission and session state should prevent accidental repeated write operations on reruns.

## Security and data integrity

- Use separate internal and target connections with least-privilege roles.
- Query target metadata only; do not import business records or execute schema changes.
- Use parameterized SQL for values and safe identifier composition where necessary.
- Keep passwords out of Git, database metadata, reports, error messages and logs.
- Treat schema metadata as potentially confidential even without business records.
- Validate source ownership, asset identifiers, operation inputs and active status.
- Persist each assessment and its affected assets within one transaction; roll back on failure.
- Preserve historical references and use uniqueness constraints to prevent duplicate metadata.
- Do not expose the local development application publicly without additional authentication and security controls.

## Testing and validation

After tests have been implemented, run:

```powershell
.\.venv\Scripts\python.exe -m pytest
```

The starter contains a test directory, not a completed passing test suite. SQL scripts should also be tested on a fresh PostgreSQL database.

| Test scenario | Expected behavior |
| --- | --- |
| Valid / invalid credentials | Connect successfully or return a sanitized error |
| Repeated schema import | No duplicate assets or edges; stable IDs retained |
| Composite foreign key | Correct upstream/downstream relationship |
| Cyclic graph | Traversal terminates without including target |
| Diamond graph | Affected asset appears once at shortest depth |
| Isolated asset | Zero downstream impacts |
| Invalid column or change input | Validation rejects the proposal |
| Cross-source dependency | Rejected |
| Risk boundaries | Correct scores and LOW/MEDIUM/HIGH classification |
| Failed assessment transaction | No partial assessment records |
| History and CSV | Saved results are retrievable and exportable |
| Target safety | No target schema modification or business-record import |
| Credential handling | No secrets in repository, logs or error output |

## DBMS concepts

The database implementation and accompanying SQL examples are intended to demonstrate:

| Concept | Application or demonstration |
| --- | --- |
| ER modeling and relational design | Source, asset, dependency and assessment entities |
| Keys and constraints | Primary, foreign, candidate and composite keys; UNIQUE, CHECK, NOT NULL |
| Normalization | Functional dependencies and 1NF, 2NF, 3NF analysis |
| DDL / DML / DQL | Schema creation, metadata CRUD and retrieval |
| DCL / TCL | Reader permissions, transactions, commit and rollback |
| Joins | INNER, LEFT, RIGHT, FULL, SELF and CROSS join examples |
| Aggregation and filtering | GROUP BY, HAVING and dashboard summaries |
| Subqueries and set operations | SQL demonstration queries |
| Views | Assessment summaries and demo sales report |
| Indexes | Foreign-key lookups and dependency traversal |
| Triggers | Metadata audit logging |
| Stored functions/procedures | Reusable database logic |
| Recursive CTE | Downstream dependency traversal |
| ACID properties | Atomic assessment persistence and rollback demonstrations |

These are implementation and demonstration objectives; exact course rubric coverage must be verified separately.

## Team collaboration

| Branch | Ownership | Primary scope |
| --- | --- | --- |
| `main` | Shared | Reviewed, integrated application |
| `database` | Database developer | `database/`, SQL tests and database specification |
| `backend` | Backend developer | `backend/` and backend tests |
| `frontend` | Frontend developer | `frontend/`, `app.py` and interface integration |

Each branch contains the full repository. Developers should coordinate changes to shared contracts and use distinct test filenames. The database schema, Python interface and mock provider must remain compatible.

### Development workflow

```powershell
git fetch origin
git switch database
# Substitute backend or frontend for your assigned branch.
git merge origin/main
# Make and test your changes, then stage only intended files.
git add database/
git commit -m "Implement database schema"
git push -u origin database
```

The commands illustrate the database workflow; other developers stage their own files and push their assigned branch. Commit or safely stash existing local work before switching or merging. Open a pull request into `main`, review changes with the relevant owners and resolve conflicts collaboratively. Integrate the database contract before dependent backend work, then verify frontend integration. Never force-push `main`. After merging, update local branches from the latest integrated version.

## Limitations and future enhancements

### Current scope and limitations

- PostgreSQL is the only supported DBMS in the baseline.
- Foreign-key relationships and manually registered edges do not capture all application queries, dynamic SQL or runtime lineage.
- Impact analysis is conservative and table-level; column-specific dependency precision is limited.
- Risk scores are heuristic and do not predict failure probabilities.
- Assessment history does not preserve complete immutable schema snapshots.
- The simulator does not execute migrations or verify their actual runtime behavior.
- Enterprise scalability, authentication, multi-user isolation and production deployment have not been validated.

### Potential enhancements

- Additional database connectors using a normalized metadata interface.
- Automated view and SQL-query dependency extraction.
- Column-level lineage and more precise change-specific impact rules.
- Versioned schema snapshots and schema-drift detection.
- Configurable scoring policies and richer migration recommendations.
- Authentication, role-based access and expanded audit controls.
- Automated integration testing and deployment workflows.

## Project documentation

- [Database specification](DATABASE_SPEC.md): relational schema, constraints, demonstration database and SQL responsibilities.
- [Backend interface contract](API_CONTRACT.md): function signatures, configuration and response formats.

DataTrace AI is an academic database engineering project focused on safe metadata analysis, explainable dependency assessment and practical application of DBMS concepts. It is not a production migration engine.
