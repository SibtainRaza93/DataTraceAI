const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const pool = require("../config/db");
const { AppError, errorHandler } = require("../middleware/errorHandler");
const {
    assertRequiredFields,
    parsePositiveInteger,
    assertNonEmptyString,
    assertEnumValue,
    requireBodyFields,
    validatePositiveIntParam
} = require("../middleware/validation");
const { startServer } = require("../server");

describe("Backend Core Infrastructure", () => {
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

    it("1 & 2. Server starts successfully and GET / returns HTTP 200", async () => {
        assert.ok(server.address().port > 0);
        const res = await fetch(`${baseUrl}/`);
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.deepEqual(body, {
            message: "DataTrace AI Backend is running"
        });
    });

    it("3. GET /api/health/db confirms PostgreSQL connectivity (read-only)", async () => {
        const res = await fetch(`${baseUrl}/api/health/db`);
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.status, "connected");
        assert.equal(typeof body.database, "string");
        assert.equal(typeof body.username, "string");
        assert.ok(body.server_time);
    });

    it("4. Unknown API routes return HTTP 404 in documented format", async () => {
        const res = await fetch(`${baseUrl}/api/non-existent-route`);
        const body = await res.json();

        assert.equal(res.status, 404);
        assert.equal(body.success, false);
        assert.equal(body.error.code, "NOT_FOUND");
        assert.match(body.error.message, /Route not found/);
    });

    it("5. Malformed JSON requests return HTTP 400 in documented format", async () => {
        const res = await fetch(`${baseUrl}/api/test-json`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{\"broken\": "
        });
        const body = await res.json();

        assert.equal(res.status, 400);
        assert.equal(body.success, false);
        assert.equal(body.error.code, "INVALID_JSON");
        assert.equal(body.error.message, "Malformed JSON request body");
    });

    it("6. Validation helpers accept valid inputs", () => {
        assert.equal(
            assertRequiredFields({ name: "customers", id: 1 }, ["name", "id"]),
            true
        );
        assert.equal(parsePositiveInteger(5, "asset_id"), 5);
        assert.equal(parsePositiveInteger("42", "asset_id"), 42);
        assert.equal(assertNonEmptyString("  demo_company  ", "schema_name"), "demo_company");
        assert.equal(
            assertEnumValue("DROP_COLUMN", ["ADD_COLUMN", "DROP_COLUMN"], "change_type"),
            "DROP_COLUMN"
        );
    });

    it("7. Validation helpers reject invalid inputs with HTTP 400 AppError", () => {
        assert.throws(
            () => assertRequiredFields({ name: "   " }, ["name", "asset_id"]),
            (err) => err instanceof AppError && err.statusCode === 400 && err.code === "VALIDATION_ERROR"
        );

        for (const badId of [0, -5, 1.5, "0", "-1", "12abc", "", "  ", null, undefined]) {
            assert.throws(
                () => parsePositiveInteger(badId, "id"),
                (err) => err instanceof AppError && err.statusCode === 400 && err.code === "VALIDATION_ERROR"
            );
        }

        for (const badStr of ["", "   ", 123, null, undefined]) {
            assert.throws(
                () => assertNonEmptyString(badStr, "schema"),
                (err) => err instanceof AppError && err.statusCode === 400 && err.code === "VALIDATION_ERROR"
            );
        }

        assert.throws(
            () => assertEnumValue("INVALID_OP", ["ADD_COLUMN", "DROP_COLUMN"], "change_type"),
            (err) => err instanceof AppError && err.statusCode === 400 && err.code === "VALIDATION_ERROR"
        );
    });

    it("8 & 10. withTransaction commits on success and releases client", async () => {
        const queries = [];
        let releaseCount = 0;

        const mockClient = {
            query: async (sql) => {
                queries.push(sql);
                return { rows: [{ ok: true }] };
            },
            release: () => {
                releaseCount += 1;
            }
        };

        const connectMock = mock.method(pool, "connect", async () => mockClient);

        try {
            const result = await pool.withTransaction(async (client) => {
                await client.query("SELECT 1");
                return "committed-value";
            });

            assert.equal(result, "committed-value");
            assert.deepEqual(queries, ["BEGIN", "SELECT 1", "COMMIT"]);
            assert.equal(releaseCount, 1);
        } finally {
            connectMock.mock.restore();
        }
    });

    it("9 & 10. withTransaction rolls back on failure and releases client", async () => {
        const queries = [];
        let releaseCount = 0;

        const mockClient = {
            query: async (sql) => {
                queries.push(sql);
                return { rows: [] };
            },
            release: () => {
                releaseCount += 1;
            }
        };

        const connectMock = mock.method(pool, "connect", async () => mockClient);

        try {
            await assert.rejects(
                () =>
                    pool.withTransaction(async (client) => {
                        await client.query("SELECT 1");
                        throw new Error("Simulated failure");
                    }),
                /Simulated failure/
            );

            assert.deepEqual(queries, ["BEGIN", "SELECT 1", "ROLLBACK"]);
            assert.equal(releaseCount, 1);
        } finally {
            connectMock.mock.restore();
        }
    });

    it("Express 5 async errors and validation middlewares format responses without leaking internals", async () => {
        const testApp = express();
        testApp.use(express.json());

        testApp.post(
            "/items/:id",
            validatePositiveIntParam("id"),
            requireBodyFields(["name"]),
            (req, res) => res.json({ success: true, id: req.params.id })
        );

        testApp.get("/async-boom", async () => {
            throw new Error("Sensitive DB connection string secret");
        });

        testApp.use(errorHandler);

        const testServer = testApp.listen(0);
        await new Promise((resolve) => testServer.once("listening", resolve));
        const testBaseUrl = `http://127.0.0.1:${testServer.address().port}`;

        try {
            const invalidParamRes = await fetch(`${testBaseUrl}/items/abc`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: "valid" })
            });
            const invalidParamBody = await invalidParamRes.json();
            assert.equal(invalidParamRes.status, 400);
            assert.equal(invalidParamBody.success, false);
            assert.equal(invalidParamBody.error.code, "VALIDATION_ERROR");

            const validRes = await fetch(`${testBaseUrl}/items/7`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: "customers" })
            });
            const validBody = await validRes.json();
            assert.equal(validRes.status, 200);
            assert.deepEqual(validBody, { success: true, id: "7" });

            const boomRes = await fetch(`${testBaseUrl}/async-boom`);
            const boomBody = await boomRes.json();
            assert.equal(boomRes.status, 500);
            assert.equal(boomBody.success, false);
            assert.equal(boomBody.error.code, "INTERNAL_SERVER_ERROR");
            assert.equal(boomBody.error.message, "Internal server error");
            assert.equal(JSON.stringify(boomBody).includes("Sensitive DB"), false);
        } finally {
            await new Promise((resolve, reject) => {
                testServer.close((err) => (err ? reject(err) : resolve()));
                if (typeof testServer.closeAllConnections === "function") {
                    testServer.closeAllConnections();
                }
            });
        }
    });
});
