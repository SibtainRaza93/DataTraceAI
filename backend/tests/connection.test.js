const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const pool = require("../config/db");
const { startServer } = require("../server");

describe("Connection & Schema Discovery API", () => {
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
        await pool.end();
    });

    describe("Real PostgreSQL Integration Tests (Read-Only)", () => {
        it("1, 2 & 12. GET /api/connection/status connects to PostgreSQL and excludes system schemas", async () => {
            const res = await fetch(`${baseUrl}/api/connection/status`);
            const body = await res.json();

            assert.equal(res.status, 200);
            assert.equal(body.success, true);
            assert.equal(body.data.connected, true);
            assert.equal(typeof body.data.database, "string");
            assert.equal(typeof body.data.username, "string");
            assert.match(body.data.postgres_version, /^PostgreSQL/i);
            assert.ok(body.data.server_time);
            assert.ok(Array.isArray(body.data.available_schemas));
            assert.equal(typeof body.data.metadata_schema_ready, "boolean");

            for (const restricted of ["pg_catalog", "information_schema", "pg_toast", "datatrace"]) {
                assert.equal(body.data.available_schemas.includes(restricted), false);
            }
            assert.equal(
                body.data.available_schemas.some((s) => s.startsWith("pg_temp_") || s.startsWith("pg_toast_temp_")),
                false
            );
        });

        it("8. GET /api/connection/schema returns 404 SCHEMA_NOT_FOUND for missing schema", async () => {
            const res = await fetch(`${baseUrl}/api/connection/schema?schema=nonexistent_schema_xyz`);
            const body = await res.json();

            assert.equal(res.status, 404);
            assert.equal(body.success, false);
            assert.equal(body.error.code, "SCHEMA_NOT_FOUND");
        });

        it("9 & 12. GET /api/connection/schema rejects blank and system/internal schemas with HTTP 400", async () => {
            const blankRes = await fetch(`${baseUrl}/api/connection/schema?schema=%20%20`);
            const blankBody = await blankRes.json();
            assert.equal(blankRes.status, 400);
            assert.equal(blankBody.success, false);
            assert.equal(blankBody.error.code, "VALIDATION_ERROR");

            for (const restricted of ["pg_catalog", "information_schema", "pg_toast", "datatrace", "pg_temp_1"]) {
                const sysRes = await fetch(`${baseUrl}/api/connection/schema?schema=${encodeURIComponent(restricted)}`);
                const sysBody = await sysRes.json();
                assert.equal(sysRes.status, 400);
                assert.equal(sysBody.success, false);
                assert.equal(sysBody.error.code, "INVALID_SCHEMA");
            }
        });
    });

    describe("Mocked Metadata & Error Handling Tests", () => {
        it("3, 4, 5, 6 & 7. Discovers tables, views, columns, composite PKs/FKs, and view dependencies", async () => {
            const queryMock = mock.method(pool, "query", async (sql) => {
                if (sql.includes("FROM information_schema.schemata")) {
                    return { rows: [{ schema_name: "demo_company" }] };
                }
                if (sql.includes("FROM information_schema.tables")) {
                    return {
                        rows: [
                            { asset_name: "customers", asset_type: "TABLE" },
                            { asset_name: "order_items", asset_type: "TABLE" },
                            { asset_name: "order_summary", asset_type: "VIEW" }
                        ]
                    };
                }
                if (sql.includes("FROM information_schema.columns")) {
                    return {
                        rows: [
                            {
                                table_name: "customers",
                                column_name: "customer_id",
                                data_type: "integer",
                                is_nullable: false,
                                column_default: "nextval('demo_company.customers_customer_id_seq'::regclass)",
                                ordinal_position: 1
                            },
                            {
                                table_name: "customers",
                                column_name: "email",
                                data_type: "character varying(150)",
                                is_nullable: false,
                                column_default: null,
                                ordinal_position: 2
                            },
                            {
                                table_name: "order_items",
                                column_name: "order_id",
                                data_type: "integer",
                                is_nullable: false,
                                column_default: null,
                                ordinal_position: 1
                            },
                            {
                                table_name: "order_items",
                                column_name: "product_id",
                                data_type: "integer",
                                is_nullable: false,
                                column_default: null,
                                ordinal_position: 2
                            },
                            {
                                table_name: "order_summary",
                                column_name: "order_id",
                                data_type: "integer",
                                is_nullable: true,
                                column_default: null,
                                ordinal_position: 1
                            }
                        ]
                    };
                }
                if (sql.includes("con.contype = 'p'")) {
                    return {
                        rows: [
                            {
                                table_name: "customers",
                                constraint_name: "customers_pkey",
                                column_name: "customer_id",
                                key_position: 1
                            },
                            {
                                table_name: "order_items",
                                constraint_name: "order_items_pkey",
                                column_name: "order_id",
                                key_position: 1
                            },
                            {
                                table_name: "order_items",
                                constraint_name: "order_items_pkey",
                                column_name: "product_id",
                                key_position: 2
                            }
                        ]
                    };
                }
                if (sql.includes("con.contype = 'f'")) {
                    return {
                        rows: [
                            {
                                constraint_name: "order_items_composite_fkey",
                                source_schema: "demo_company",
                                source_table: "customers",
                                source_column: "customer_id",
                                target_schema: "demo_company",
                                target_table: "order_items",
                                target_column: "order_id",
                                key_position: 1
                            },
                            {
                                constraint_name: "order_items_composite_fkey",
                                source_schema: "demo_company",
                                source_table: "customers",
                                source_column: "email",
                                target_schema: "demo_company",
                                target_table: "order_items",
                                target_column: "product_id",
                                key_position: 2
                            }
                        ]
                    };
                }
                if (sql.includes("FROM pg_catalog.pg_depend")) {
                    return {
                        rows: [
                            {
                                source_schema: "demo_company",
                                source_asset: "order_items",
                                source_asset_type: "TABLE",
                                target_schema: "demo_company",
                                target_view: "order_summary"
                            }
                        ]
                    };
                }
                throw new Error(`Unexpected SQL in mock: ${sql}`);
            });

            try {
                const res = await fetch(`${baseUrl}/api/connection/schema`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.schema_name, "demo_company");
                assert.equal(body.data.tables.length, 2);
                assert.equal(body.data.views.length, 1);

                const customers = body.data.tables.find((t) => t.asset_name === "customers");
                assert.equal(customers.column_count, 2);
                assert.equal(customers.columns[0].is_primary_key, true);
                assert.equal(customers.columns[0].is_foreign_key, false);
                assert.match(customers.columns[0].column_default, /nextval/);
                assert.equal(customers.columns[1].data_type, "character varying(150)");

                const orderItems = body.data.tables.find((t) => t.asset_name === "order_items");
                assert.equal(orderItems.columns[0].is_primary_key, true);
                assert.equal(orderItems.columns[1].is_primary_key, true);
                assert.equal(orderItems.columns[0].is_foreign_key, true);
                assert.equal(orderItems.columns[1].is_foreign_key, true);

                // Composite PK & FK preserved cleanly without Cartesian duplication
                const compositePk = body.data.primary_keys.find((pk) => pk.table_name === "order_items");
                assert.deepEqual(compositePk.columns, ["order_id", "product_id"]);
                assert.equal(body.data.foreign_keys.length, 2);
                assert.equal(body.data.foreign_keys[0].key_position, 1);
                assert.equal(body.data.foreign_keys[1].key_position, 2);

                assert.deepEqual(body.data.view_dependencies, [
                    {
                        source_schema: "demo_company",
                        source_asset: "order_items",
                        source_asset_type: "TABLE",
                        target_schema: "demo_company",
                        target_view: "order_summary"
                    }
                ]);
            } finally {
                queryMock.mock.restore();
            }
        });

        it("8. Empty user schema returns empty metadata arrays gracefully", async () => {
            const queryMock = mock.method(pool, "query", async (sql) => {
                if (sql.includes("FROM information_schema.schemata")) {
                    return { rows: [{ schema_name: "public" }] };
                }
                if (sql.includes("FROM information_schema.tables")) {
                    return { rows: [] };
                }
                throw new Error(`Unexpected SQL in empty schema test: ${sql}`);
            });

            try {
                const res = await fetch(`${baseUrl}/api/connection/schema?schema=public`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.deepEqual(body.data, {
                    schema_name: "public",
                    tables: [],
                    views: [],
                    primary_keys: [],
                    foreign_keys: [],
                    view_dependencies: []
                });
            } finally {
                queryMock.mock.restore();
            }
        });

        it("10 & 11. Database connection failures return safe HTTP 500 errors without leaking sensitive details", async () => {
            const queryMock = mock.method(pool, "query", async () => {
                throw new Error("password authentication failed for user postgres host=127.0.0.1 secret=xyz");
            });

            try {
                const statusRes = await fetch(`${baseUrl}/api/connection/status`);
                const statusBody = await statusRes.json();

                assert.equal(statusRes.status, 500);
                assert.equal(statusBody.success, false);
                assert.equal(statusBody.error.code, "DB_CONNECTION_ERROR");
                assert.equal(statusBody.error.message, "Unable to connect to PostgreSQL database");
                assert.equal(JSON.stringify(statusBody).includes("secret=xyz"), false);
                assert.equal(JSON.stringify(statusBody).includes("password"), false);

                const schemaRes = await fetch(`${baseUrl}/api/connection/schema`);
                const schemaBody = await schemaRes.json();

                assert.equal(schemaRes.status, 500);
                assert.equal(schemaBody.success, false);
                assert.equal(schemaBody.error.code, "INTERNAL_SERVER_ERROR");
                assert.equal(schemaBody.error.message, "Internal server error");
                assert.equal(JSON.stringify(schemaBody).includes("secret=xyz"), false);
                assert.equal(JSON.stringify(schemaBody).includes("password"), false);
            } finally {
                queryMock.mock.restore();
            }
        });
    });
});
