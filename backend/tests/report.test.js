/**
 * Reports & Dashboard API Tests — backend/tests/report.test.js
 *
 * Tests:
 *  - GET /api/reports (mocked: list, filters, pagination, validation errors)
 *  - GET /api/reports/:id (mocked: found by assessment_id, 404, 400)
 *  - GET /api/dashboard (mocked: aggregate counts, risk distribution, top assets, recent)
 *  - Sensitive DB error sanitization
 *  - Live PostgreSQL Integration Tests (skipped unless credentials configured):
 *      - GET /api/reports
 *      - GET /api/reports/3
 *      - GET /api/dashboard
 */

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { appPool, closePools } = require("../config/db");
const { startServer } = require("../server");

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

describe("Reports & Dashboard API", () => {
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

    describe("GET /api/reports (mocked)", () => {
        it("returns paginated simulation history", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async () => {
                callCount++;
                if (callCount === 1) {
                    return { rows: [{ total: 1 }] };
                }
                return {
                    rows: [
                        {
                            assessment_id: 3,
                            change_id: 3,
                            source_id: 1,
                            source_name_snapshot: "ecommerce_db",
                            target_asset_id: 1,
                            target_schema_name: "public",
                            target_asset_name: "customers",
                            target_column_id: 1,
                            target_column_name: "customer_id",
                            change_type: "DELETE_COLUMN",
                            risk_score: 86,
                            risk_level: "HIGH",
                            direct_impact_count: 2,
                            indirect_impact_count: 3,
                            total_impact_count: 5,
                            max_traversal_depth: 2,
                            summary: "DELETE_COLUMN on public.customers.customer_id",
                            proposed_by: "system",
                            assessed_at: "2026-11-29T03:05:00.000Z"
                        }
                    ]
                };
            };

            try {
                const res = await fetch(`${baseUrl}/api/reports?risk_level=HIGH&limit=10&offset=0`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.total, 1);
                assert.equal(body.data.limit, 10);
                assert.equal(body.data.offset, 0);
                assert.equal(body.data.reports.length, 1);
                assert.equal(body.data.reports[0].assessment_id, 3);
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 400 for invalid risk_level or limit", async () => {
            const res1 = await fetch(`${baseUrl}/api/reports?risk_level=CRITICAL`);
            const body1 = await res1.json();
            assert.equal(res1.status, 400);
            assert.equal(body1.error.code, "VALIDATION_ERROR");

            const res2 = await fetch(`${baseUrl}/api/reports?limit=500`);
            const body2 = await res2.json();
            assert.equal(res2.status, 400);
            assert.equal(body2.error.code, "VALIDATION_ERROR");
        });
    });

    describe("GET /api/reports/:id (mocked)", () => {
        it("returns complete saved assessment details by assessment_id", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async () => {
                callCount++;
                if (callCount === 1) {
                    return {
                        rows: [
                            {
                                assessment_id: 3,
                                change_id: 3,
                                target_asset_name: "customers",
                                target_column_name: "customer_id",
                                change_type: "DELETE_COLUMN",
                                risk_score: 86,
                                risk_level: "HIGH",
                                direct_impact_count: 2,
                                indirect_impact_count: 3,
                                total_impact_count: 5,
                                score_breakdown: { final_score: 86 },
                                recommendations: ["Review FKs"],
                                summary: "Summary"
                            }
                        ]
                    };
                }
                return {
                    rows: [
                        {
                            impact_id: 1,
                            assessment_id: 3,
                            asset_name: "orders",
                            impact_type: "DIRECT",
                            hop_distance: 1,
                            dependency_path: ["public.customers", "public.orders"]
                        }
                    ]
                };
            };

            try {
                const res = await fetch(`${baseUrl}/api/reports/3`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.assessment.assessment_id, 3);
                assert.equal(body.data.impacted_assets.length, 1);
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 404 when assessment_id does not exist", async () => {
            const originalQuery = appPool.query.bind(appPool);
            appPool.query = async () => ({ rows: [] });

            try {
                const res = await fetch(`${baseUrl}/api/reports/99999`);
                const body = await res.json();

                assert.equal(res.status, 404);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "REPORT_NOT_FOUND");
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 400 for non-integer report id", async () => {
            const res = await fetch(`${baseUrl}/api/reports/abc`);
            const body = await res.json();

            assert.equal(res.status, 400);
            assert.equal(body.success, false);
            assert.equal(body.error.code, "VALIDATION_ERROR");
        });
    });

    describe("GET /api/dashboard (mocked)", () => {
        it("returns aggregate stats, risk distribution, top assets, and recent assessments", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async () => {
                callCount++;
                if (callCount === 1) return { rows: [{ total_assets: 8, tables: 7, views: 1, total_columns: 42 }] };
                if (callCount === 2) return { rows: [{ total_dependencies: 11, foreign_keys: 7, view_references: 4, manual: 0 }] };
                if (callCount === 3) return { rows: [{ total_simulations: 3, high_count: 2, medium_count: 0, low_count: 1 }] };
                if (callCount === 4) return { rows: [{ asset_id: 4, asset_name: "orders", downstream_count: 4 }] };
                return { rows: [{ assessment_id: 3, risk_score: 86, risk_level: "HIGH" }] };
            };

            try {
                const res = await fetch(`${baseUrl}/api/dashboard`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.asset_stats.total_assets, 8);
                assert.equal(body.data.dependency_stats.total_dependencies, 11);
                assert.equal(body.data.simulation_stats.total_simulations, 3);
                assert.equal(body.data.simulation_stats.risk_distribution.HIGH, 2);
                assert.equal(body.data.top_critical_assets.length, 1);
                assert.equal(body.data.recent_assessments.length, 1);
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("does not expose raw DB error messages or secrets on 500 error", async () => {
            const originalQuery = appPool.query.bind(appPool);
            appPool.query = async () => {
                throw new Error("password authentication failed secret_pw_123");
            };

            try {
                const res = await fetch(`${baseUrl}/api/dashboard`);
                const body = await res.json();

                assert.equal(res.status, 500);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "INTERNAL_SERVER_ERROR");
                assert.ok(!JSON.stringify(body).includes("secret_pw_123"));
            } finally {
                appPool.query = originalQuery;
            }
        });
    });

    describe("Live PostgreSQL Integration Tests", () => {
        it(
            "GET /api/reports returns saved simulation history",
            {
                skip: hasDualDbEnvConfigured()
                    ? false
                    : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
            },
            async () => {
                const res = await fetch(`${baseUrl}/api/reports`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.ok(body.data.total >= 1);
                assert.ok(Array.isArray(body.data.reports));
            }
        );

        it(
            "GET /api/reports/3 retrieves live saved assessment ID 3",
            {
                skip: hasDualDbEnvConfigured()
                    ? false
                    : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
            },
            async () => {
                const res = await fetch(`${baseUrl}/api/reports/3`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.assessment.assessment_id, 3);
                assert.ok(body.data.assessment.risk_score >= 0);
                assert.ok(Array.isArray(body.data.impacted_assets));
            }
        );

        it(
            "GET /api/dashboard returns live aggregate counts and up to 5 recent assessments",
            {
                skip: hasDualDbEnvConfigured()
                    ? false
                    : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
            },
            async () => {
                const res = await fetch(`${baseUrl}/api/dashboard`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.ok(body.data.asset_stats.total_assets >= 8);
                assert.ok(body.data.dependency_stats.total_dependencies >= 11);
                assert.ok(body.data.simulation_stats.total_simulations >= 1);
                assert.ok(body.data.recent_assessments.length <= 5);
            }
        );
    });
});
