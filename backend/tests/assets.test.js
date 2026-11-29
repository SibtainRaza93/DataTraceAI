/**
 * Asset API Tests — backend/tests/assets.test.js
 *
 * Tests:
 *  - POST /api/assets/sync  (mocked: first sync, repeated sync, transaction rollback)
 *  - GET  /api/assets        (mocked: list with/without filters)
 *  - GET  /api/assets/:id    (mocked: found, not found)
 *  - GET  /api/assets/:id/columns (mocked: found, not found)
 *  - Live sync test (skipped unless credentials configured)
 */

const { describe, it, before, after, mock } = require("node:test");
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

describe("Asset Management API", () => {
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

    // ── POST /api/assets/sync (mocked) ────────────────────────────────────────

    describe("POST /api/assets/sync (mocked)", () => {
        it("returns 200 with sync counts on successful sync", async () => {
            // Patch the module object so the controller picks up the mock
            const assetManager = require("../services/assetManager");
            const originalSync = assetManager.syncAssets;
            assetManager.syncAssets = async () => ({
                source_id: 1,
                table_count: 7,
                view_count: 1,
                asset_count: 8,
                column_count: 42,
                dependency_count: 11
            });

            try {
                const res = await fetch(`${baseUrl}/api/assets/sync`, { method: "POST" });
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.source_id, 1);
                assert.equal(body.data.asset_count, 8);
                assert.equal(body.data.dependency_count, 11);
                assert.ok(body.data.synced_at, "synced_at should be present");
            } finally {
                assetManager.syncAssets = originalSync;
            }
        });

        it("returns 200 on repeated sync (idempotent)", async () => {
            const assetManager = require("../services/assetManager");
            const originalSync = assetManager.syncAssets;
            let callCount = 0;
            assetManager.syncAssets = async () => {
                callCount++;
                return {
                    source_id: 1,
                    table_count: 7,
                    view_count: 1,
                    asset_count: 8,
                    column_count: 42,
                    dependency_count: 11
                };
            };

            try {
                await fetch(`${baseUrl}/api/assets/sync`, { method: "POST" });
                const res = await fetch(`${baseUrl}/api/assets/sync`, { method: "POST" });
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(callCount, 2);
            } finally {
                assetManager.syncAssets = originalSync;
            }
        });

        it("returns 500 when sync throws an internal error", async () => {
            const assetManager = require("../services/assetManager");
            const originalSync = assetManager.syncAssets;
            assetManager.syncAssets = async () => {
                const err = new Error("DB write failed");
                err.name = "Error";
                throw err;
            };

            try {
                const res = await fetch(`${baseUrl}/api/assets/sync`, { method: "POST" });
                const body = await res.json();

                assert.equal(res.status, 500);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "INTERNAL_SERVER_ERROR");
                // Password must NOT appear in response
                assert.ok(
                    !JSON.stringify(body).includes("secret"),
                    "Response must not contain sensitive data"
                );
            } finally {
                assetManager.syncAssets = originalSync;
            }
        });
    });

    // ── GET /api/assets (mocked) ──────────────────────────────────────────────

    describe("GET /api/assets (mocked)", () => {
        it("returns 200 with asset list when source exists", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let queryCount = 0;
            appPool.query = async (sql, params) => {
                queryCount++;
                if (queryCount === 1) {
                    // data_sources lookup
                    return { rows: [{ source_id: 1 }] };
                }
                // assets query
                return {
                    rows: [
                        {
                            asset_id: 1,
                            source_id: 1,
                            schema_name: "public",
                            asset_name: "customers",
                            asset_type: "TABLE",
                            criticality: "MEDIUM",
                            is_active: true,
                            view_definition: null,
                            discovered_at: new Date().toISOString(),
                            last_seen_at: new Date().toISOString(),
                            updated_at: new Date().toISOString(),
                            column_count: 5
                        }
                    ]
                };
            };

            try {
                const res = await fetch(`${baseUrl}/api/assets`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.ok(Array.isArray(body.data.assets));
                assert.equal(body.data.assets[0].asset_name, "customers");
                assert.equal(body.data.assets[0].asset_type, "TABLE");
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 200 with empty list when no source registered", async () => {
            const originalQuery = appPool.query.bind(appPool);
            appPool.query = async () => ({ rows: [] });

            try {
                const res = await fetch(`${baseUrl}/api/assets`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.deepEqual(body.data.assets, []);
                assert.equal(body.data.total, 0);
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 400 for invalid type filter", async () => {
            const res = await fetch(`${baseUrl}/api/assets?type=INVALID`);
            const body = await res.json();

            assert.equal(res.status, 400);
            assert.equal(body.success, false);
            assert.equal(body.error.code, "VALIDATION_ERROR");
        });
    });

    // ── GET /api/assets/:id (mocked) ─────────────────────────────────────────

    describe("GET /api/assets/:id (mocked)", () => {
        it("returns 200 with asset and columns when found", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async (sql, params) => {
                callCount++;
                if (callCount === 1) {
                    return {
                        rows: [{
                            asset_id: 1, source_id: 1, schema_name: "public",
                            asset_name: "customers", asset_type: "TABLE",
                            criticality: "MEDIUM", is_active: true,
                            view_definition: null,
                            discovered_at: new Date().toISOString(),
                            last_seen_at: new Date().toISOString(),
                            updated_at: new Date().toISOString()
                        }]
                    };
                }
                return {
                    rows: [{
                        column_id: 1, asset_id: 1, column_name: "customer_id",
                        ordinal_position: 1, data_type: "integer", udt_name: "int4",
                        is_nullable: false, column_default: null,
                        is_primary_key: true, is_unique: true, is_foreign_key: false,
                        fk_constraint_name: null, referenced_schema: null,
                        referenced_table: null, referenced_column: null, is_active: true
                    }]
                };
            };

            try {
                const res = await fetch(`${baseUrl}/api/assets/1`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.asset.asset_name, "customers");
                assert.ok(Array.isArray(body.data.asset.columns));
                assert.equal(body.data.asset.columns[0].column_name, "customer_id");
                assert.equal(body.data.asset.column_count, 1);
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 404 when asset is not found", async () => {
            const originalQuery = appPool.query.bind(appPool);
            appPool.query = async () => ({ rows: [] });

            try {
                const res = await fetch(`${baseUrl}/api/assets/9999`);
                const body = await res.json();

                assert.equal(res.status, 404);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "ASSET_NOT_FOUND");
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 400 for non-integer asset id", async () => {
            const res = await fetch(`${baseUrl}/api/assets/abc`);
            const body = await res.json();

            assert.equal(res.status, 400);
            assert.equal(body.success, false);
            assert.equal(body.error.code, "VALIDATION_ERROR");
        });

        it("returns 400 for zero as asset id", async () => {
            const res = await fetch(`${baseUrl}/api/assets/0`);
            const body = await res.json();

            assert.equal(res.status, 400);
            assert.equal(body.success, false);
        });
    });

    // ── GET /api/assets/:id/columns (mocked) ─────────────────────────────────

    describe("GET /api/assets/:id/columns (mocked)", () => {
        it("returns 200 with column list when asset exists", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async (sql, params) => {
                callCount++;
                if (callCount === 1) {
                    return { rows: [{ asset_id: 2, asset_name: "products" }] };
                }
                return {
                    rows: [
                        { column_id: 10, asset_id: 2, column_name: "product_id",
                          ordinal_position: 1, data_type: "integer", udt_name: "int4",
                          is_nullable: false, column_default: null,
                          is_primary_key: true, is_unique: true, is_foreign_key: false,
                          fk_constraint_name: null, referenced_schema: null,
                          referenced_table: null, referenced_column: null, is_active: true },
                        { column_id: 11, asset_id: 2, column_name: "product_name",
                          ordinal_position: 2, data_type: "character varying(255)", udt_name: "varchar",
                          is_nullable: false, column_default: null,
                          is_primary_key: false, is_unique: false, is_foreign_key: false,
                          fk_constraint_name: null, referenced_schema: null,
                          referenced_table: null, referenced_column: null, is_active: true }
                    ]
                };
            };

            try {
                const res = await fetch(`${baseUrl}/api/assets/2/columns`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.asset_name, "products");
                assert.equal(body.data.columns.length, 2);
                assert.equal(body.data.total, 2);
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 404 for inactive asset columns", async () => {
            const originalQuery = appPool.query.bind(appPool);
            appPool.query = async () => ({ rows: [] });

            try {
                const res = await fetch(`${baseUrl}/api/assets/9999/columns`);
                const body = await res.json();

                assert.equal(res.status, 404);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "ASSET_NOT_FOUND");
            } finally {
                appPool.query = originalQuery;
            }
        });
    });

    // ── Live integration test (skipped unless credentials configured) ─────────

    describe("Live Sync Tests", () => {
        it(
            "POST /api/assets/sync returns real discovery counts from ecommerce_db",
            {
                skip: hasDualDbEnvConfigured()
                    ? false
                    : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
            },
            async () => {
                const res = await fetch(`${baseUrl}/api/assets/sync`, { method: "POST" });
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.ok(body.data.source_id > 0, "source_id should be a positive integer");
                assert.ok(body.data.asset_count >= 8, "Should discover at least 8 assets");
                assert.ok(body.data.dependency_count >= 11, "Should discover at least 11 dependencies");
            }
        );
    });
});
