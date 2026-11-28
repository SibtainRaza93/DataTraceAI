# DataTrace AI

## Objective
A local PostgreSQL metadata analysis application that helps developers understand dependencies and assess potential consequences of proposed schema changes before executing them. No external AI API or trained ML model is required: risk scoring is a transparent heuristic.

## Scope and features
1. Connection and schema discovery: accept host, port, database, username, password and schema; test a read-only connection and import visible tables, views, columns, types, PKs and FKs. Never query business records. Import FK edges from referenced table to referencing table. Support PostgreSQL only initially.
2. Asset management: browse/search imported assets and columns, edit criticality and descriptions, manually add dependencies for reports or queries not discovered automatically. Preserve history; do not hard-delete referenced assets.
3. Lineage: interactive directed graph with arrows upstream to downstream, source filter, labels and dependency type. FK relationships are structural proxies, not proof of actual data flow.
4. Change simulator: choose an asset and existing column for DELETE, RENAME or MODIFY_TYPE; choose a new name/type for ADD_COLUMN. Validate inputs; never execute ALTER/DROP against target.
5. Impact analysis: traverse downstream edges, avoid cycles, exclude target, deduplicate and keep shortest distance. Depth 1 = direct, greater = indirect. Results are conservative table-level potential impacts, not guaranteed failures. ADD_COLUMN may overestimate impact.
6. Risk: severity DELETE=100, MODIFY_TYPE=80, RENAME=60, ADD_COLUMN=10; criticality LOW=25, MEDIUM=60, HIGH=100. Score = round(0.4*severity + 0.35*maximum criticality among target and affected assets + 0.25*min(20*affected count,100)). HIGH >=70, MEDIUM >=40, otherwise LOW. Recommend checking constraints, queries and dependent reports according to operation. Score is not a probability.
7. History and reports: save proposed changes, assessment and affected assets atomically; show history, details, counts and CSV export. Audit changes to metadata.

## Architecture
Streamlit UI -> Python backend facade -> PostgreSQL. Two databases: datatrace_db (read/write metadata and history) and ecommerce_db (fictional target, read-only from application). Use psycopg2, parameterized SQL, NetworkX or recursive CTE, Plotly, pandas, python-dotenv. Keep UI independent of backend. No Django, React, Docker or external AI. Future connectors can normalize other DBMS metadata into the same model; enterprise scalability is not tested.

## Responsibilities (actual three-person development team)
- Backend owner: backend/; connection, discovery, import, asset operations, graph data, analysis, scoring, persistence, API facade and backend tests.
- Frontend owner: frontend/ and app.py; dashboard, connection form, assets, graph, simulator, history, CSV; use mock provider matching API_CONTRACT.md until backend is ready. Never silently fall back to mock in real mode.
- Database owner: database/; implement DATABASE_SPEC.md, demo database, constraints, views, triggers, functions, joins, transaction examples and SQL tests. Share executable scripts early. No credentials or database binaries in Git.
- Shared documentation and contracts: agree changes together before editing; one owner commits shared changes. Tests should have distinct filenames.

## Local setup (Windows PowerShell)
Install Python 3.12, Git, PostgreSQL and optionally pgAdmin. From repo root:
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```
Edit .env with local internal DB credentials. Create datatrace_db and ecommerce_db using pgAdmin (owner appropriate local development role). Execute schema.sql, views.sql, triggers.sql, functions.sql in datatrace_db, then optional sample_data.sql; execute demo_company.sql in ecommerce_db. These scripts are placeholders until database teammate implements them. joins.sql and transactions.sql are demonstrations, not startup scripts. Database owner must document any changed order. Set up a separate non-owner target reader role with CONNECT, schema USAGE and SELECT on intended tables/views so metadata is visible; no write or DDL grants. Use read-only transactions as additional protection. Do not use real company data in development. Target credentials are entered at runtime and not persisted or logged. Metadata can itself be confidential.

Run after implementation:
```powershell
.\.venv\Scripts\python.exe -m streamlit run app.py
.\.venv\Scripts\python.exe -m pytest
```
The starter app is only a placeholder, not the completed product.

## Git workflow
Seed main once, then each member clones and creates a branch (backend, frontend, database). Push incremental commits and open pull requests. Merge database schema early, backend next, frontend after contract tests. Before merging, commit local work, fetch and merge origin/main into your feature branch; resolve conflicts with the relevant owner. Never force push main. After merge, switch main and pull. Do not commit .env, virtual environments or credentials. If a contract changes, update all callers and mocks together.

## Two-day plan
Day 1: agree contracts, create DB scripts, build discovery and analysis, develop mock UI. Merge schema early and test one real connection before the day ends. Day 2: integrate all pages, validate persistence, test failure cases, prepare demo and viva. Prioritize a working end-to-end flow over extra styling or optional features.

## Demo and acceptance criteria
Connect ecommerce_db; discover customers, orders, payments, products, order_items and sales report; show graph; simulate deleting customers.customer_id; identify orders as direct and payments as indirect; manually register report dependency if necessary; show risk and recommendations; save and reload history; export CSV. Verify original schema unchanged. Test invalid credentials, repeated import without duplicates, cycle, diamond graph, isolated asset, invalid column, failed transaction rollback and no secret leakage. No claim of production readiness.

## DBMS coverage
ER model, PK/FK/candidate/composite keys, constraints, 1NF–3NF with functional dependencies, DDL/DML/DQL/DCL/TCL, CRUD, inner/left/right/full/self/cross joins, aggregates, GROUP BY/HAVING, subqueries, set operations, views, indexes, triggers, stored functions/procedures, transactions/ACID and recursive CTE. Database owner documents examples and verifies exact teacher rubric separately (not available in this starter).
