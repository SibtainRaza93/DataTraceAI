const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const { appPool, targetPool, closePools } = require("../config/db");
const { EXPECTED_APP_TABLES } = require("../services/schemaDiscovery");
const { startServer } = require("../server");

function hasDualDbEnvConfigured() {
    const requiredKeys = [
        "APP_DB_HOST",
        "APP_DB_NAME",
        "APP_DB_USER",
        "TARGET_DB_HOST",
        "TARGET_DB_NAME",
        "TARGET_DB_USER"
    ];
    return (
        requiredKeys.every((key) => Boolean(process.env[key])) &&
        typeof process.env.APP_DB_PASSWORD === "string" &&
        typeof process.env.TARGET_DB_PASSWORD === "string"
    );
}

describe("Dual DB Connection & Schema Discovery API", () => {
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

    describe("Real PostgreSQL Integration Tests (Read-Only)", () => {
        it(
            "GET /api/connection/status verifies datatrace_db app tables and ecommerce_db target schemas",
            {
                skip: hasDualDbEnvConfigured()
                    ? false
                    : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
            },
            async () => {
                const res = await fetch(`${baseUrl}/api/connection/status`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.connected, true);
                assert.equal(body.data.app_database.connected, true);
                assert.equal(body.data.target_database.connected, true);
                assert.equal(body.data.metadata_schema_ready, true);
                assert.equal(body.data.app_database.found_tables.length, 8);
                assert.deepEqual(body.data.app_database.missing_tables, []);
                assert.ok(body.data.available_schemas.includes("public"));
            }
        );

        it(
            "GET /api/connection/schema defaults to public and discovers ecommerce_db metadata",
            {
                skip: hasDualDbEnvConfigured()
                    ? false
                    : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
            },
            async () => {
                const res = await fetch(`${baseUrl}/api/connection/schema`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.schema_name, "public");
                assert.equal(body.data.summary.table_count, 7);
                assert.equal(body.data.summary.view_count, 1);
                assert.equal(body.data.summary.foreign_key_count, 7);
                assert.equal(body.data.summary.view_dependency_count, 4);
                assert.equal(body.data.summary.total_dependency_count, 11);
            }
        );

        it("Rejects blank and system schemas with HTTP 400", async () => {
            const blankRes = await fetch(`${baseUrl}/api/connection/schema?schema=%20%20`);
            const blankBody = await blankRes.json();
            assert.equal(blankRes.status, 400);
            assert.equal(blankBody.success, false);
            assert.equal(blankBody.error.code, "VALIDATION_ERROR");

            for (const restricted of ["pg_catalog", "information_schema", "pg_toast", "pg_temp_1"]) {
                const sysRes = await fetch(`${baseUrl}/api/connection/schema?schema=${encodeURIComponent(restricted)}`);
                const sysBody = await sysRes.json();
                assert.equal(sysRes.status, 400);
                assert.equal(sysBody.success, false);
                assert.equal(sysBody.error.code, "INVALID_SCHEMA");
            }
        });
    });

    describe("Mocked Dual-Pool Metadata & Error Handling Tests", () => {
        it("GET /api/connection/status checks 8 expected app tables and targetPool read-only", async () => {
            const appQueryMock = mock.method(appPool, "query", async (sql) => {
                if (sql.includes("current_database()")) {
                    return {
                        rows: [
                            {
                                database: "datatrace_db",
                                username: "datatrace_app",
                                raw_version: "PostgreSQL 18.0 on x86_64",
                                server_time: "2026-11-29T02:16:00.000Z"
                            }
                        ]
                    };
                }
                if (sql.includes("FROM information_schema.tables")) {
                    return {
                        rows: EXPECTED_APP_TABLES.map((table_name) => ({ table_name }))
                    };
                }
                throw new Error(`Unexpected appPool SQL: ${sql}`);
            });

            const targetQueries = [];
            let targetReleased = false;
            const targetConnectMock = mock.method(targetPool, "connect", async () => ({
                query: async (sql) => {
                    targetQueries.push(sql);
                    if (sql === "BEGIN READ ONLY" || sql === "COMMIT" || sql === "ROLLBACK") {
                        return { rows: [] };
                    }
                    if (sql.includes("current_database()")) {
                        return {
                            rows: [
                                {
                                    database: "ecommerce_db",
                                    username: "datatrace_reader",
                                    raw_version: "PostgreSQL 18.0 on x86_64",
                                    server_time: "2026-11-29T02:16:00.000Z"
                                }
                            ]
                        };
                    }
                    if (sql.includes("FROM pg_catalog.pg_namespace")) {
                        return {
                            rows: [
                                { schema_name: "pg_catalog" },
                                { schema_name: "public" }
                            ]
                        };
                    }
                    throw new Error(`Unexpected targetPool SQL: ${sql}`);
                },
                release: () => {
                    targetReleased = true;
                }
            }));

            try {
                const res = await fetch(`${baseUrl}/api/connection/status`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.metadata_schema_ready, true);
                assert.equal(body.data.app_database.database, "datatrace_db");
                assert.equal(body.data.app_database.expected_tables_count, 8);
                assert.equal(body.data.target_database.database, "ecommerce_db");
                assert.deepEqual(body.data.available_schemas, ["public"]);
                assert.equal(targetQueries[0], "BEGIN READ ONLY");
                assert.equal(targetQueries[targetQueries.length - 1], "COMMIT");
                assert.equal(targetReleased, true);
            } finally {
                appQueryMock.mock.restore();
                targetConnectMock.mock.restore();
            }
        });

        it("Discovers tables, views, composite & self-referencing FKs, and VIEW_REFERENCE dependencies", async () => {
            const targetQueries = [];
            let released = false;

            const targetConnectMock = mock.method(targetPool, "connect", async () => ({
                query: async (sql) => {
                    targetQueries.push(sql);
                    if (sql === "BEGIN READ ONLY" || sql === "COMMIT" || sql === "ROLLBACK") {
                        return { rows: [] };
                    }
                    if (sql.includes("WHERE n.nspname = $1") && !sql.includes("pg_class")) {
                        return { rows: [{ schema_name: "public" }] };
                    }
                    if (sql.includes("c.relkind IN ('r', 'p', 'v')")) {
                        return {
                            rows: [
                                { asset_name: "categories", asset_type: "TABLE", view_definition: null },
                                { asset_name: "order_items", asset_type: "TABLE", view_definition: null },
                                { asset_name: "orders", asset_type: "TABLE", view_definition: null },
                                {
                                    asset_name: "order_fulfillment_summary",
                                    asset_type: "VIEW",
                                    view_definition: "SELECT o.order_id FROM orders o"
                                }
                            ]
                        };
                    }
                    if (sql.includes("FROM information_schema.columns")) {
                        return {
                            rows: [
                                {
                                    asset_name: "categories",
                                    column_name: "category_id",
                                    ordinal_position: 1,
                                    data_type: "integer",
                                    udt_name: "int4",
                                    is_nullable: false,
                                    column_default: null
                                },
                                {
                                    asset_name: "categories",
                                    column_name: "parent_category_id",
                                    ordinal_position: 2,
                                    data_type: "integer",
                                    udt_name: "int4",
                                    is_nullable: true,
                                    column_default: null
                                },
                                {
                                    asset_name: "order_items",
                                    column_name: "order_id",
                                    ordinal_position: 1,
                                    data_type: "integer",
                                    udt_name: "int4",
                                    is_nullable: false,
                                    column_default: null
                                },
                                {
                                    asset_name: "order_items",
                                    column_name: "product_id",
                                    ordinal_position: 2,
                                    data_type: "integer",
                                    udt_name: "int4",
                                    is_nullable: false,
                                    column_default: null
                                },
                                {
                                    asset_name: "orders",
                                    column_name: "order_id",
                                    ordinal_position: 1,
                                    data_type: "integer",
                                    udt_name: "int4",
                                    is_nullable: false,
                                    column_default: null
                                },
                                {
                                    asset_name: "order_fulfillment_summary",
                                    column_name: "order_id",
                                    ordinal_position: 1,
                                    data_type: "integer",
                                    udt_name: "int4",
                                    is_nullable: true,
                                    column_default: null
                                }
                            ]
                        };
                    }
                    if (sql.includes("c.contype = 'p'")) {
                        return {
                            rows: [
                                { table_name: "categories", constraint_name: "categories_pkey", column_name: "category_id", key_position: 1 },
                                { table_name: "order_items", constraint_name: "order_items_pkey", column_name: "order_id", key_position: 1 },
                                { table_name: "order_items", constraint_name: "order_items_pkey", column_name: "product_id", key_position: 2 },
                                { table_name: "orders", constraint_name: "orders_pkey", column_name: "order_id", key_position: 1 }
                            ]
                        };
                    }
                    if (sql.includes("c.contype = 'u'")) {
                        return {
                            rows: [
                                { table_name: "order_items", column_name: "order_id", is_single_column_unique: false },
                                { table_name: "order_items", column_name: "product_id", is_single_column_unique: false }
                            ]
                        };
                    }
                    if (sql.includes("c.contype = 'f'")) {
                        return {
                            rows: [
                                // Self-referencing FK on categories
                                {
                                    constraint_name: "fk_categories_parent",
                                    upstream_schema: "public",
                                    upstream_table: "categories",
                                    upstream_column: "category_id",
                                    downstream_schema: "public",
                                    downstream_table: "categories",
                                    downstream_column: "parent_category_id",
                                    key_position: 1
                                },
                                // Composite FK edge
                                {
                                    constraint_name: "fk_order_items_composite",
                                    upstream_schema: "public",
                                    upstream_table: "orders",
                                    upstream_column: "order_id",
                                    downstream_schema: "public",
                                    downstream_table: "order_items",
                                    downstream_column: "order_id",
                                    key_position: 1
                                },
                                {
                                    constraint_name: "fk_order_items_composite",
                                    upstream_schema: "public",
                                    upstream_table: "orders",
                                    upstream_column: "order_id",
                                    downstream_schema: "public",
                                    downstream_table: "order_items",
                                    downstream_column: "product_id",
                                    key_position: 2
                                }
                            ]
                        };
                    }
                    if (sql.includes("FROM pg_catalog.pg_depend")) {
                        return {
                            rows: [
                                {
                                    upstream_schema: "public",
                                    upstream_asset: "orders",
                                    upstream_asset_type: "TABLE",
                                    downstream_schema: "public",
                                    downstream_view: "order_fulfillment_summary",
                                    dependency_type: "VIEW_REFERENCE"
                                }
                            ]
                        };
                    }
                    throw new Error(`Unexpected SQL in mock: ${sql}`);
                },
                release: () => {
                    released = true;
                }
            }));

            try {
                const res = await fetch(`${baseUrl}/api/connection/schema`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.schema_name, "public");
                assert.equal(targetQueries[0], "BEGIN READ ONLY");
                assert.equal(targetQueries[targetQueries.length - 1], "COMMIT");
                assert.equal(released, true);

                // Verify parent -> child & self-referencing FK
                const selfFk = body.data.foreign_keys.find((fk) => fk.constraint_name === "fk_categories_parent");
                assert.equal(selfFk.source_table, "categories");
                assert.equal(selfFk.target_table, "categories");
                assert.equal(selfFk.target_column, "parent_category_id");
                assert.equal(selfFk.is_self_referencing, true);

                // Verify VIEW_REFERENCE terminology
                assert.equal(body.data.view_dependencies[0].dependency_type, "VIEW_REFERENCE");
                assert.equal(body.data.view_dependencies[0].source_asset, "orders");
                assert.equal(body.data.view_dependencies[0].target_view, "order_fulfillment_summary");

                // Composite unique does not mark individual columns as unique
                const orderItems = body.data.tables.find((t) => t.asset_name === "order_items");
                assert.equal(orderItems.columns[0].is_unique, false);
                assert.equal(orderItems.columns[0].is_primary_key, true);

                // Summary counts: 3 tables, 1 view, 2 distinct FK edges, 1 view dependency
                assert.deepEqual(body.data.summary, {
                    table_count: 3,
                    view_count: 1,
                    foreign_key_count: 2,
                    view_dependency_count: 1,
                    total_dependency_count: 3
                });
            } finally {
                targetConnectMock.mock.restore();
            }
        });

        it("Returns 404 SCHEMA_NOT_FOUND when schema does not exist in targetPool", async () => {
            let released = false;
            const targetConnectMock = mock.method(targetPool, "connect", async () => ({
                query: async () => ({ rows: [] }),
                release: () => {
                    released = true;
                }
            }));

            try {
                const res = await fetch(`${baseUrl}/api/connection/schema?schema=missing_schema`);
                const body = await res.json();

                assert.equal(res.status, 404);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "SCHEMA_NOT_FOUND");
                assert.equal(released, true);
            } finally {
                targetConnectMock.mock.restore();
            }
        });

        it("Handles targetPool connection failures safely without leaking credentials", async () => {
            const appQueryMock = mock.method(appPool, "query", async (sql) => {
                if (sql.includes("current_database()")) {
                    return { rows: [{ database: "datatrace_db", username: "datatrace_app", server_time: "2026-11-29T02:16:00.000Z" }] };
                }
                return { rows: [] };
            });
            const targetConnectMock = mock.method(targetPool, "connect", async () => {
                throw new Error("password authentication failed for user datatrace_reader secret=topsecret");
            });

            try {
                const statusRes = await fetch(`${baseUrl}/api/connection/status`);
                const statusBody = await statusRes.json();

                assert.equal(statusRes.status, 500);
                assert.equal(statusBody.success, false);
                assert.equal(statusBody.error.code, "DB_CONNECTION_ERROR");
                assert.equal(JSON.stringify(statusBody).includes("topsecret"), false);
                assert.equal(JSON.stringify(statusBody).includes("password"), false);

                const schemaRes = await fetch(`${baseUrl}/api/connection/schema`);
                const schemaBody = await schemaRes.json();

                assert.equal(schemaRes.status, 500);
                assert.equal(schemaBody.success, false);
                assert.equal(schemaBody.error.code, "INTERNAL_SERVER_ERROR");
                assert.equal(JSON.stringify(schemaBody).includes("topsecret"), false);
            } finally {
                appQueryMock.mock.restore();
                targetConnectMock.mock.restore();
            }
        });
    });
});
