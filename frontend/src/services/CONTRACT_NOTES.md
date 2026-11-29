# API Contract & Database Spec Alignment Notes (Frontend Mock Layer)

This document records assumptions and minor discrepancies observed between `API_CONTRACT.md`, `DATABASE_SPEC.md`, and the current repository state while building the Phase 5 and Phase 6 frontend mock layers.

1. **Implementation Status**
   - `API_CONTRACT.md` and `DATABASE_SPEC.md` are proposed specifications; `backend/` currently implements only `GET /` and `GET /api/health/db`, and `database/*.sql` files are placeholders.
   - All frontend metrics, connection workflows, and schema discovery run against centralized mock services (`src/services/mockCatalogData.ts`, `src/services/mockDashboardData.ts`, `src/services/dashboardService.ts`, `src/services/connectionService.ts`) in **Demo Mode**.

2. **Schema Counts (`API_CONTRACT.md` vs. `DATABASE_SPEC.md`)**
   - `API_CONTRACT.md` (`GET /api/dashboard` example) illustrates `total_assets: 7`, `total_columns: 42`, `total_dependencies: 11` (`foreign_keys: 4`, `view_dependencies: 7`).
   - `DATABASE_SPEC.md` defines 5 tables (`customers`, `products`, `orders`, `order_items`, `payments`) and 2 views (`order_summary`, `sales_report`) totaling **45 columns** (`7+8+5+5+6+9+5`) and **9 directed edges** (`4` FK edges + `5` view edges).
   - Both `MOCK_DEMO_COMPANY_SCHEMA` (used by Schema Discovery) and `MOCK_DASHBOARD_DATA` (used by Dashboard) derive from the exact same `45`-column / `9`-dependency dataset so counts match across pages.

3. **`recent_runs` Shape Inside `GET /api/dashboard`**
   - Section 7.3 of `API_CONTRACT.md` shows `"recent_runs": []` without an item schema inline.
   - The frontend types `DashboardData.recent_runs` using the `AnalysisRunSummary` item shape defined in Section 7.1 (`GET /api/reports`) and `datatrace.analysis_runs` in `DATABASE_SPEC.md`.

4. **Connection Parameters & SSL Configuration (`API_CONTRACT.md` Section 3)**
   - `API_CONTRACT.md` defines `GET /api/connection/status` and `GET /api/connection/schema` against a single server-configured `pg.Pool` (`backend/config/db.js`). It does **not** define a `POST /api/connection` endpoint or SSL/TLS request fields.
   - The Phase 6 Connection form collects host, port, database, username, ephemeral password, and schema for interactive UI simulation, and displays an informational note explaining that SSL/TLS transport configuration is server-managed and not exposed by `API_CONTRACT.md`.
   - Passwords are never stored in `localStorage`, session storage, logs, or source code.

5. **`top_critical_assets` Downstream Count Semantics**
   - `API_CONTRACT.md` Section 7.3 models `top_critical_assets` with `asset_id`, `asset_name`, `asset_type`, and `downstream_count`.
   - Mock rankings reflect direct downstream dependencies (`orders: 3`, `customers: 2`, `products: 1`, `order_items: 1`, `order_summary: 1`).
