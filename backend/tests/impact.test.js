/**
 * Impact Analysis & Risk Engine Tests — backend/tests/impact.test.js
 *
 * Tests:
 *  - Risk engine deterministic formula, weights, thresholds, recommendations
 *  - Input validation (missing fields, unsupported change types, invalid IDs, VIEW target)
 *  - Recursive CTE traversal & shortest-path deduplication (mocked & live)
 *  - Self-referencing FK exclusion & cycle safety
 *  - Atomic transaction persistence & rollback on DB failure
 *  - Live end-to-end simulation on ecommerce_db -> datatrace_db
 *    (DELETE_COLUMN on public.customers.customer_id) + verification that
 *    ecommerce_db schema and business records remain untouched.
 */

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { appPool, targetPool, closePools } = require("../config/db");
const { startServer } = require("../server");
const {
    calculateRiskAssessment,
    getRiskLevel
} = require("../services/riskEngine");
const impactAnalyzer = require("../services/impactAnalyzer");

function hasDualDbEnvConfigured() {
    const requiredKeys = [
        "APP_DB_HOST", "APP_DB_NAME", "APP_DB_USER",
        "TARGET_DB_HOST", "TARGET_DB_NAME", "TARGET_DB_USER"
    ];
    return (
        requiredKeys.every((key) => Boolean(process.env[key])) &&
        typeof process.env.APP_DB_PASSWORD === "string" &&
        typeof process.env.TARGET_DB_PASSWORD === "string"
    );
}

describe("Risk Engine Unit Tests", () => {
    it("computes exact weighted score for DELETE_COLUMN with 5 MEDIUM impacted assets (expected 86, HIGH)", () => {
        const targetAsset = {
            schema_name: "public",
            asset_name: "customers",
            criticality: "MEDIUM"
        };
        const targetColumn = {
            column_name: "customer_id",
            is_primary_key: true
        };
        const impactedAssets = [
            { asset_schema_name: "public", asset_name: "orders", criticality_snapshot: "MEDIUM", impact_type: "DIRECT", via_dependency_type: "FOREIGN_KEY" },
            { asset_schema_name: "public", asset_name: "order_fulfillment_summary", criticality_snapshot: "MEDIUM", impact_type: "DIRECT", via_dependency_type: "VIEW_REFERENCE" },
            { asset_schema_name: "public", asset_name: "order_items", criticality_snapshot: "MEDIUM", impact_type: "INDIRECT", via_dependency_type: "FOREIGN_KEY" },
            { asset_schema_name: "public", asset_name: "payments", criticality_snapshot: "MEDIUM", impact_type: "INDIRECT", via_dependency_type: "FOREIGN_KEY" },
            { asset_schema_name: "public", asset_name: "shipments", criticality_snapshot: "MEDIUM", impact_type: "INDIRECT", via_dependency_type: "FOREIGN_KEY" }
        ];

        const result = calculateRiskAssessment({
            changeType: "DELETE_COLUMN",
            targetAsset,
            targetColumn,
            targetColumnName: "customer_id",
            impactedAssets
        });

        // 0.40 * 100 + 0.35 * 60 + 0.25 * 100 = 40 + 21 + 25 = 86
        assert.equal(result.risk_score, 86);
        assert.equal(result.risk_level, "HIGH");
        assert.equal(result.direct_impact_count, 2);
        assert.equal(result.indirect_impact_count, 3);
        assert.equal(result.total_impact_count, 5);
        assert.equal(result.score_breakdown.severity, 100);
        assert.equal(result.score_breakdown.max_criticality, "MEDIUM");
        assert.equal(result.score_breakdown.max_criticality_score, 60);
        assert.equal(result.score_breakdown.impact_breadth_score, 100);
        assert.ok(Array.isArray(result.recommendations) && result.recommendations.length > 0);
        assert.ok(result.summary.includes("86"));
    });

    it("computes LOW risk for ADD_COLUMN on LOW asset with 0 impacted assets", () => {
        const result = calculateRiskAssessment({
            changeType: "ADD_COLUMN",
            targetAsset: { schema_name: "public", asset_name: "notes", criticality: "LOW" },
            targetColumn: null,
            targetColumnName: "extra_note",
            impactedAssets: []
        });

        // 0.40 * 10 + 0.35 * 25 + 0.25 * 0 = 4 + 8.75 + 0 = 12.75 -> 13 (LOW)
        assert.equal(result.risk_score, 13);
        assert.equal(result.risk_level, "LOW");
    });

    it("computes MEDIUM risk for RENAME_COLUMN with 1 MEDIUM asset (0.4*60 + 0.35*60 + 0.25*20 = 50)", () => {
        const result = calculateRiskAssessment({
            changeType: "RENAME_COLUMN",
            targetAsset: { schema_name: "public", asset_name: "orders", criticality: "MEDIUM" },
            targetColumn: { column_name: "status", is_primary_key: false },
            targetColumnName: "status",
            impactedAssets: [
                { asset_schema_name: "public", asset_name: "order_fulfillment_summary", criticality_snapshot: "MEDIUM", impact_type: "DIRECT", via_dependency_type: "VIEW_REFERENCE" }
            ]
        });

        assert.equal(result.risk_score, 50);
        assert.equal(result.risk_level, "MEDIUM");
    });

    it("maps boundary thresholds accurately (LOW < 40, MEDIUM 40-69, HIGH >= 70)", () => {
        assert.equal(getRiskLevel(39), "LOW");
        assert.equal(getRiskLevel(40), "MEDIUM");
        assert.equal(getRiskLevel(69), "MEDIUM");
        assert.equal(getRiskLevel(70), "HIGH");
    });
});

describe("Impact Analysis API (POST /api/impact/analyze)", () => {
    let server;
    let baseUrl;

    before(async () => {
        server = startServer(0);
        await new Promise((resolve) => server.once("listening", resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        if (server) {
            await new Promise((resolve, reject) => {
                server.close((err) => (err ? reject(err) : resolve()));
                if (typeof server.closeAllConnections === "function") {
                    server.closeAllConnections();
                }
            });
        }
        await closePools();
    });

    describe("Validation & Error Handling (mocked)", () => {
        it("returns 400 when required fields are missing", async () => {
            const res = await fetch(`${baseUrl}/api/impact/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({})
            });
            const body = await res.json();

            assert.equal(res.status, 400);
            assert.equal(body.success, false);
            assert.equal(body.error.code, "VALIDATION_ERROR");
        });

        it("returns 400 for unsupported change_type (e.g. DROP_TABLE)", async () => {
            const res = await fetch(`${baseUrl}/api/impact/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    target_asset_id: 1,
                    change_type: "DROP_TABLE"
                })
            });
            const body = await res.json();

            assert.equal(res.status, 400);
            assert.equal(body.success, false);
            assert.equal(body.error.code, "VALIDATION_ERROR");
        });

        it("returns 400 for invalid target_asset_id", async () => {
            const res = await fetch(`${baseUrl}/api/impact/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    target_asset_id: "not-an-int",
                    change_type: "DELETE_COLUMN",
                    target_column_id: 1
                })
            });
            const body = await res.json();

            assert.equal(res.status, 400);
            assert.equal(body.success, false);
            assert.equal(body.error.code, "VALIDATION_ERROR");
        });

        it("returns 404 when asset does not exist", async () => {
            const originalQuery = appPool.query.bind(appPool);
            appPool.query = async () => ({ rows: [] });

            try {
                const res = await fetch(`${baseUrl}/api/impact/analyze`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        target_asset_id: 9999,
                        target_column_id: 1,
                        change_type: "DELETE_COLUMN"
                    })
                });
                const body = await res.json();

                assert.equal(res.status, 404);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "ASSET_NOT_FOUND");
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 404 when column does not belong to asset", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async () => {
                callCount++;
                if (callCount === 1) {
                    return {
                        rows: [{
                            asset_id: 1, source_id: 1, source_name: "ecommerce_db",
                            schema_name: "public", asset_name: "customers",
                            asset_type: "TABLE", criticality: "MEDIUM"
                        }]
                    };
                }
                return { rows: [] }; // no matching columns
            };

            try {
                const res = await fetch(`${baseUrl}/api/impact/analyze`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        target_asset_id: 1,
                        target_column_id: 9999,
                        change_type: "DELETE_COLUMN"
                    })
                });
                const body = await res.json();

                assert.equal(res.status, 404);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "COLUMN_NOT_FOUND");
            } finally {
                appPool.query = originalQuery;
            }
        });
    });

    describe("Mocked Traversal, Deduplication & Transaction Rollback", () => {
        it("validates shortest-path deduplication & self-loop exclusion via mocked DB", async () => {
            const originalQuery = appPool.query.bind(appPool);
            const originalConnect = appPool.connect.bind(appPool);
            const queriesExecuted = [];

            appPool.query = async (sql) => {
                if (sql.includes("FROM public.data_assets da")) {
                    return {
                        rows: [{
                            asset_id: 1, source_id: 1, source_name: "ecommerce_db",
                            schema_name: "public", asset_name: "categories",
                            asset_type: "TABLE", criticality: "MEDIUM"
                        }]
                    };
                }
                if (sql.includes("FROM public.asset_columns")) {
                    return {
                        rows: [{
                            column_id: 10, column_name: "category_name",
                            data_type: "character varying(100)",
                            is_nullable: false, is_primary_key: false,
                            is_unique: true, is_foreign_key: false
                        }]
                    };
                }
                if (sql.includes("WITH RECURSIVE traversal")) {
                    // Simulate deduplicated shortest-path rows (target asset excluded)
                    return {
                        rows: [
                            {
                                asset_id: 2, asset_schema_name: "public", asset_name: "products",
                                asset_type_snapshot: "TABLE", criticality_snapshot: "MEDIUM",
                                hop_distance: 1,
                                dependency_path: ["public.categories", "public.products"],
                                via_dependency_type: "FOREIGN_KEY",
                                via_constraint_name: "fk_products_category"
                            },
                            {
                                asset_id: 3, asset_schema_name: "public", asset_name: "order_items",
                                asset_type_snapshot: "TABLE", criticality_snapshot: "HIGH",
                                hop_distance: 2,
                                dependency_path: ["public.categories", "public.products", "public.order_items"],
                                via_dependency_type: "FOREIGN_KEY",
                                via_constraint_name: "fk_order_items_product"
                            }
                        ]
                    };
                }
                return { rows: [] };
            };

            appPool.connect = async () => ({
                query: async (sql) => {
                    queriesExecuted.push(sql);
                    if (sql.includes("INSERT INTO public.proposed_changes")) {
                        return { rows: [{ change_id: 101, created_at: "2026-11-29T03:00:00.000Z" }] };
                    }
                    if (sql.includes("INSERT INTO public.risk_assessments")) {
                        return { rows: [{ assessment_id: 201, assessed_at: "2026-11-29T03:00:00.000Z" }] };
                    }
                    return { rows: [] };
                },
                release: () => {}
            });

            try {
                const res = await fetch(`${baseUrl}/api/impact/analyze`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        target_asset_id: 1,
                        target_column_id: 10,
                        change_type: "MODIFY_TYPE",
                        proposed_details: { new_data_type: "varchar(255)" }
                    })
                });
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.change_id, 101);
                assert.equal(body.data.assessment_id, 201);
                assert.equal(body.data.counts.direct, 1);
                assert.equal(body.data.counts.indirect, 1);
                assert.equal(body.data.counts.total, 2);
                // 0.40 * 80 + 0.35 * 100 (HIGH) + 0.25 * 40 = 32 + 35 + 10 = 77 (HIGH)
                assert.equal(body.data.risk_score, 77);
                assert.equal(body.data.risk_level, "HIGH");
                assert.ok(queriesExecuted.some((q) => q === "BEGIN"));
                assert.ok(queriesExecuted.some((q) => q === "COMMIT"));
            } finally {
                appPool.query = originalQuery;
                appPool.connect = originalConnect;
            }
        });

        it("rolls back transaction cleanly if persistence fails mid-way", async () => {
            const originalQuery = appPool.query.bind(appPool);
            const originalConnect = appPool.connect.bind(appPool);
            const txLog = [];

            appPool.query = async (sql) => {
                if (sql.includes("FROM public.data_assets da")) {
                    return {
                        rows: [{
                            asset_id: 1, source_id: 1, source_name: "ecommerce_db",
                            schema_name: "public", asset_name: "customers",
                            asset_type: "TABLE", criticality: "MEDIUM"
                        }]
                    };
                }
                if (sql.includes("FROM public.asset_columns")) {
                    return {
                        rows: [{
                            column_id: 1, column_name: "email",
                            data_type: "character varying(255)",
                            is_nullable: false, is_primary_key: false,
                            is_unique: true, is_foreign_key: false
                        }]
                    };
                }
                return { rows: [] };
            };

            appPool.connect = async () => ({
                query: async (sql) => {
                    txLog.push(sql.trim().split(/\s+/)[0]);
                    if (sql.includes("INSERT INTO public.risk_assessments")) {
                        throw new Error("Simulated constraint failure");
                    }
                    if (sql.includes("INSERT INTO public.proposed_changes")) {
                        return { rows: [{ change_id: 55, created_at: "2026-11-29T03:00:00.000Z" }] };
                    }
                    return { rows: [] };
                },
                release: () => { txLog.push("RELEASE"); }
            });

            try {
                const res = await fetch(`${baseUrl}/api/impact/analyze`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        target_asset_id: 1,
                        target_column_id: 1,
                        change_type: "DELETE_COLUMN"
                    })
                });
                const body = await res.json();

                assert.equal(res.status, 500);
                assert.equal(body.success, false);
                assert.ok(txLog.includes("BEGIN"));
                assert.ok(txLog.includes("ROLLBACK"));
                assert.ok(txLog.includes("RELEASE"));
                assert.ok(!txLog.includes("COMMIT"));
            } finally {
                appPool.query = originalQuery;
                appPool.connect = originalConnect;
            }
        });
    });

    describe("Live PostgreSQL Integration Tests", () => {
        it(
            "simulates DELETE_COLUMN on public.customers.customer_id dynamically and leaves ecommerce_db untouched",
            {
                skip: hasDualDbEnvConfigured()
                    ? false
                    : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
            },
            async () => {
                // Ensure metadata is synced first
                const syncRes = await fetch(`${baseUrl}/api/assets/sync`, { method: "POST" });
                assert.equal(syncRes.status, 200);

                // Snapshot ecommerce_db row counts before simulation
                const beforeCountsRes = await targetPool.query(`
                    SELECT
                        (SELECT COUNT(*)::int FROM public.customers) AS customers,
                        (SELECT COUNT(*)::int FROM public.orders) AS orders,
                        (SELECT COUNT(*)::int FROM public.order_items) AS order_items,
                        (SELECT COUNT(*)::int FROM public.payments) AS payments,
                        (SELECT COUNT(*)::int FROM public.shipments) AS shipments
                `);
                const beforeCounts = beforeCountsRes.rows[0];

                // Dynamically discover customers asset_id and customer_id column_id
                const assetsRes = await fetch(`${baseUrl}/api/assets?search=customers`);
                const assetsBody = await assetsRes.json();
                const customersAsset = assetsBody.data.assets.find(
                    (a) => a.asset_name === "customers"
                );
                assert.ok(customersAsset, "customers asset should be discovered");

                const colsRes = await fetch(`${baseUrl}/api/assets/${customersAsset.asset_id}/columns`);
                const colsBody = await colsRes.json();
                const customerIdCol = colsBody.data.columns.find(
                    (c) => c.column_name === "customer_id"
                );
                assert.ok(customerIdCol, "customer_id column should be discovered");

                // Execute live simulation
                const simRes = await fetch(`${baseUrl}/api/impact/analyze`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        target_asset_id: customersAsset.asset_id,
                        target_column_id: customerIdCol.column_id,
                        change_type: "DELETE_COLUMN",
                        rationale: "Phase 5 automated live verification"
                    })
                });
                const simBody = await simRes.json();

                assert.equal(simRes.status, 200);
                assert.equal(simBody.success, true);
                assert.ok(simBody.data.change_id > 0);
                assert.ok(simBody.data.assessment_id > 0);

                const directNames = simBody.data.impacted_assets
                    .filter((a) => a.impact_type === "DIRECT")
                    .map((a) => a.asset_name)
                    .sort();
                const indirectNames = simBody.data.impacted_assets
                    .filter((a) => a.impact_type === "INDIRECT")
                    .map((a) => a.asset_name)
                    .sort();

                assert.deepEqual(directNames, ["order_fulfillment_summary", "orders"]);
                assert.deepEqual(indirectNames, ["order_items", "payments", "shipments"]);
                assert.equal(simBody.data.counts.direct, 2);
                assert.equal(simBody.data.counts.indirect, 3);
                assert.equal(simBody.data.counts.total, 5);
                assert.equal(simBody.data.risk_score, 86);
                assert.equal(simBody.data.risk_level, "HIGH");

                // Verify persistence in datatrace_db
                const persistedCheck = await appPool.query(
                    `SELECT pc.change_id, ra.assessment_id, ra.risk_score,
                            (SELECT COUNT(*)::int FROM public.impacted_assets ia WHERE ia.assessment_id = ra.assessment_id) AS persisted_impacts
                     FROM public.proposed_changes pc
                     JOIN public.risk_assessments ra ON ra.change_id = pc.change_id
                     WHERE pc.change_id = $1`,
                    [simBody.data.change_id]
                );
                assert.equal(persistedCheck.rows.length, 1);
                assert.equal(persistedCheck.rows[0].persisted_impacts, 5);

                // Verify ecommerce_db business records & schema remain completely unchanged
                const afterCountsRes = await targetPool.query(`
                    SELECT
                        (SELECT COUNT(*)::int FROM public.customers) AS customers,
                        (SELECT COUNT(*)::int FROM public.orders) AS orders,
                        (SELECT COUNT(*)::int FROM public.order_items) AS order_items,
                        (SELECT COUNT(*)::int FROM public.payments) AS payments,
                        (SELECT COUNT(*)::int FROM public.shipments) AS shipments
                `);
                assert.deepEqual(afterCountsRes.rows[0], beforeCounts);

                const colStillExists = await targetPool.query(
                    `SELECT column_name FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'customers' AND column_name = 'customer_id'`
                );
                assert.equal(colStillExists.rows.length, 1);
            }
        );

        it(
            "handles self-referencing FK on public.categories without infinite loops or self-inclusion",
            {
                skip: hasDualDbEnvConfigured()
                    ? false
                    : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
            },
            async () => {
                const assetsRes = await fetch(`${baseUrl}/api/assets?search=categories`);
                const assetsBody = await assetsRes.json();
                const categoriesAsset = assetsBody.data.assets.find(
                    (a) => a.asset_name === "categories"
                );
                assert.ok(categoriesAsset, "categories asset should exist");

                const simRes = await fetch(`${baseUrl}/api/impact/analyze`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        target_asset_id: categoriesAsset.asset_id,
                        target_column_name: "category_notes",
                        change_type: "ADD_COLUMN",
                        proposed_details: { data_type: "text", is_nullable: true }
                    })
                });
                const simBody = await simRes.json();

                assert.equal(simRes.status, 200);
                assert.equal(simBody.success, true);

                const impactedNames = simBody.data.impacted_assets.map((a) => a.asset_name);
                assert.ok(!impactedNames.includes("categories"), "original asset must be excluded");
                assert.deepEqual(impactedNames.sort(), ["order_items", "products"]);
            }
        );
    });
});
