/**
 * Lineage API Tests — backend/tests/lineage.test.js
 *
 * Tests:
 *  - GET /api/lineage        (mocked: graph with nodes+edges, empty when no source)
 *  - GET /api/lineage/:id    (mocked: found with upstream/downstream, 404, 400)
 *  - Self-referencing FK edge is preserved
 */

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { appPool, closePools } = require("../config/db");
const { startServer } = require("../server");

describe("Lineage API", () => {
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

    // ── GET /api/lineage (mocked) ─────────────────────────────────────────────

    describe("GET /api/lineage (mocked)", () => {
        it("returns 200 with empty graph when no data source registered", async () => {
            const originalQuery = appPool.query.bind(appPool);
            appPool.query = async () => ({ rows: [] });

            try {
                const res = await fetch(`${baseUrl}/api/lineage`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.deepEqual(body.data.nodes, []);
                assert.deepEqual(body.data.edges, []);
                assert.equal(body.data.summary.asset_count, 0);
                assert.equal(body.data.summary.dependency_count, 0);
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 200 with nodes and edges when data is synced", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async (sql, params) => {
                callCount++;
                if (callCount === 1) {
                    // data_sources lookup
                    return { rows: [{ source_id: 1 }] };
                }
                if (callCount === 2) {
                    // assets query
                    return {
                        rows: [
                            { asset_id: 1, schema_name: "public", asset_name: "customers", asset_type: "TABLE", criticality: "MEDIUM" },
                            { asset_id: 2, schema_name: "public", asset_name: "orders", asset_type: "TABLE", criticality: "HIGH" },
                            { asset_id: 3, schema_name: "public", asset_name: "order_fulfillment_summary", asset_type: "VIEW", criticality: "MEDIUM" }
                        ]
                    };
                }
                // dependencies query
                return {
                    rows: [
                        {
                            dependency_id: 1,
                            upstream_asset_id: 1,
                            downstream_asset_id: 2,
                            dependency_type: "FOREIGN_KEY",
                            constraint_name: "fk_orders_customer",
                            column_mappings: [{ upstream_column: "customer_id", downstream_column: "customer_id", position: 1 }]
                        },
                        {
                            dependency_id: 2,
                            upstream_asset_id: 1,
                            downstream_asset_id: 3,
                            dependency_type: "VIEW_REFERENCE",
                            constraint_name: null,
                            column_mappings: []
                        }
                    ]
                };
            };

            try {
                const res = await fetch(`${baseUrl}/api/lineage`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.nodes.length, 3);
                assert.equal(body.data.edges.length, 2);
                assert.equal(body.data.summary.asset_count, 3);
                assert.equal(body.data.summary.dependency_count, 2);

                // Validate node shape
                const customerNode = body.data.nodes.find((n) => n.data.name === "customers");
                assert.ok(customerNode, "customers node should be present");
                assert.equal(customerNode.data.type, "TABLE");
                assert.ok(customerNode.position, "node should have position");

                // Validate edge shape
                const fkEdge = body.data.edges.find((e) => e.id === "dep-1");
                assert.ok(fkEdge, "FK edge should be present");
                assert.equal(fkEdge.source, "1");
                assert.equal(fkEdge.target, "2");
                assert.equal(fkEdge.data.dependency_type, "FOREIGN_KEY");

                // VIEW_REFERENCE edge
                const viewEdge = body.data.edges.find((e) => e.id === "dep-2");
                assert.ok(viewEdge, "VIEW_REFERENCE edge should be present");
                assert.equal(viewEdge.data.dependency_type, "VIEW_REFERENCE");
                assert.equal(viewEdge.data.constraint_name, null);
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("preserves self-referencing FK edge (source === target)", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async (sql, params) => {
                callCount++;
                if (callCount === 1) {
                    return { rows: [{ source_id: 1 }] };
                }
                if (callCount === 2) {
                    return {
                        rows: [
                            { asset_id: 5, schema_name: "public", asset_name: "categories", asset_type: "TABLE", criticality: "MEDIUM" }
                        ]
                    };
                }
                return {
                    rows: [
                        {
                            dependency_id: 10,
                            upstream_asset_id: 5,
                            downstream_asset_id: 5,
                            dependency_type: "FOREIGN_KEY",
                            constraint_name: "fk_categories_parent",
                            column_mappings: [{ upstream_column: "category_id", downstream_column: "parent_category_id", position: 1 }]
                        }
                    ]
                };
            };

            try {
                const res = await fetch(`${baseUrl}/api/lineage`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.edges.length, 1);

                const selfEdge = body.data.edges[0];
                assert.equal(selfEdge.source, "5");
                assert.equal(selfEdge.target, "5", "self-referencing edge: source === target");
                assert.equal(selfEdge.data.constraint_name, "fk_categories_parent");
            } finally {
                appPool.query = originalQuery;
            }
        });
    });

    // ── GET /api/lineage/:id (mocked) ─────────────────────────────────────────

    describe("GET /api/lineage/:id (mocked)", () => {
        it("returns 200 with upstream and downstream for a valid asset", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async (sql, params) => {
                callCount++;
                if (callCount === 1) {
                    // resolveSourceId
                    return { rows: [{ source_id: 1 }] };
                }
                if (callCount === 2) {
                    // asset itself
                    return {
                        rows: [{
                            asset_id: 2, source_id: 1, schema_name: "public",
                            asset_name: "orders", asset_type: "TABLE",
                            criticality: "HIGH", is_active: true,
                            discovered_at: new Date().toISOString(),
                            last_seen_at: new Date().toISOString()
                        }]
                    };
                }
                if (callCount === 3) {
                    // upstream query
                    return {
                        rows: [{
                            asset_id: 1, schema_name: "public", asset_name: "customers",
                            asset_type: "TABLE", criticality: "MEDIUM",
                            dependency_id: 1, dependency_type: "FOREIGN_KEY",
                            constraint_name: "fk_orders_customer",
                            column_mappings: [{ upstream_column: "customer_id", downstream_column: "customer_id", position: 1 }]
                        }]
                    };
                }
                // downstream query
                return {
                    rows: [{
                        asset_id: 3, schema_name: "public", asset_name: "order_fulfillment_summary",
                        asset_type: "VIEW", criticality: "MEDIUM",
                        dependency_id: 5, dependency_type: "VIEW_REFERENCE",
                        constraint_name: null, column_mappings: []
                    }]
                };
            };

            try {
                const res = await fetch(`${baseUrl}/api/lineage/2`);
                const body = await res.json();

                assert.equal(res.status, 200);
                assert.equal(body.success, true);
                assert.equal(body.data.asset.asset_name, "orders");
                assert.equal(body.data.upstream.length, 1);
                assert.equal(body.data.upstream[0].asset_name, "customers");
                assert.equal(body.data.downstream.length, 1);
                assert.equal(body.data.downstream[0].asset_name, "order_fulfillment_summary");
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 404 for missing asset", async () => {
            const originalQuery = appPool.query.bind(appPool);
            let callCount = 0;
            appPool.query = async () => {
                callCount++;
                if (callCount === 1) {
                    return { rows: [{ source_id: 1 }] };
                }
                return { rows: [] };
            };

            try {
                const res = await fetch(`${baseUrl}/api/lineage/9999`);
                const body = await res.json();

                assert.equal(res.status, 404);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "ASSET_NOT_FOUND");
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 404 when no source registered", async () => {
            const originalQuery = appPool.query.bind(appPool);
            appPool.query = async () => ({ rows: [] });

            try {
                const res = await fetch(`${baseUrl}/api/lineage/1`);
                const body = await res.json();

                assert.equal(res.status, 404);
                assert.equal(body.success, false);
                assert.equal(body.error.code, "ASSET_NOT_FOUND");
            } finally {
                appPool.query = originalQuery;
            }
        });

        it("returns 400 for non-integer asset id", async () => {
            const res = await fetch(`${baseUrl}/api/lineage/xyz`);
            const body = await res.json();

            assert.equal(res.status, 400);
            assert.equal(body.success, false);
            assert.equal(body.error.code, "VALIDATION_ERROR");
        });
    });
});
