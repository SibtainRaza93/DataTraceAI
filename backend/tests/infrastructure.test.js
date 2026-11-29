const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const {
    appPool,
    targetPool,
    withTransaction,
    withTargetReadOnly,
    closePools,
    createPoolConfig
} = require("../config/db");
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

describe("Backend Core Infrastructure (Dual Pools)", () => {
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

    it("1 & 2. Server starts successfully and GET / returns HTTP 200", async () => {
        assert.ok(server.address().port > 0);
        const res = await fetch(`${baseUrl}/`);
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.deepEqual(body, {
            message: "DataTrace AI Backend is running"
        });
    });

    it(
        "3. GET /api/health/db confirms live connectivity for both appPool and targetPool",
        {
            skip: hasDualDbEnvConfigured()
                ? false
                : "Pending: APP_DB_* / TARGET_DB_* credentials not configured in local .env"
        },
        async () => {
            const res = await fetch(`${baseUrl}/api/health/db`);
            const body = await res.json();

            assert.equal(res.status, 200);
            assert.equal(body.status, "connected");
            assert.equal(body.databases.app.status, "connected");
            assert.equal(body.databases.target.status, "connected");
            assert.equal(typeof body.databases.app.database, "string");
            assert.equal(typeof body.databases.target.database, "string");
        }
    );

    it("3b. GET /api/health/db reports individual pool status when targetPool fails (mocked)", async () => {
        const appMock = mock.method(appPool, "query", async () => ({
            rows: [
                {
                    database: "datatrace_db",
                    username: "datatrace_app",
                    server_time: "2026-11-29T00:00:00.000Z"
                }
            ]
        }));
        const targetMock = mock.method(targetPool, "query", async () => {
            throw new Error("password authentication failed secret_pw_123");
        });

        try {
            const res = await fetch(`${baseUrl}/api/health/db`);
            const body = await res.json();

            assert.equal(res.status, 500);
            assert.equal(body.status, "failed");
            assert.equal(body.databases.app.status, "connected");
            assert.equal(body.databases.target.status, "failed");
            assert.equal(JSON.stringify(body).includes("secret_pw_123"), false);
        } finally {
            appMock.mock.restore();
            targetMock.mock.restore();
        }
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
        assert.equal(assertNonEmptyString("  public  ", "schema_name"), "public");
        assert.equal(
            assertEnumValue("DELETE_COLUMN", ["ADD_COLUMN", "DELETE_COLUMN"], "change_type"),
            "DELETE_COLUMN"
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
            () => assertEnumValue("INVALID_OP", ["ADD_COLUMN", "DELETE_COLUMN"], "change_type"),
            (err) => err instanceof AppError && err.statusCode === 400 && err.code === "VALIDATION_ERROR"
        );
    });

    it("8 & 10. withTransaction commits on appPool and releases client", async () => {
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

        const connectMock = mock.method(appPool, "connect", async () => mockClient);

        try {
            const result = await withTransaction(async (client) => {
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

        const connectMock = mock.method(appPool, "connect", async () => mockClient);

        try {
            await assert.rejects(
                () =>
                    withTransaction(async (client) => {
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

    it("10b. withTargetReadOnly uses BEGIN READ ONLY on targetPool and releases client", async () => {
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

        const connectMock = mock.method(targetPool, "connect", async () => mockClient);

        try {
            const out = await withTargetReadOnly(async (client) => {
                await client.query("SELECT 1");
                return "readonly-ok";
            });

            assert.equal(out, "readonly-ok");
            assert.deepEqual(queries, ["BEGIN READ ONLY", "SELECT 1", "COMMIT"]);
            assert.equal(releaseCount, 1);
        } finally {
            connectMock.mock.restore();
        }
    });

    it("11. closePools closes both appPool and targetPool during shutdown", async () => {
        const appEndMock = mock.method(appPool, "end", async () => {});
        const targetEndMock = mock.method(targetPool, "end", async () => {});

        try {
            await closePools();
            assert.equal(appEndMock.mock.callCount(), 1);
            assert.equal(targetEndMock.mock.callCount(), 1);
        } finally {
            appEndMock.mock.restore();
            targetEndMock.mock.restore();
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

    it("15. createPoolConfig supports environment-controlled SSL configuration", () => {
        const origAppSsl = process.env.APP_DB_SSL;
        const origTargetSsl = process.env.TARGET_DB_SSL;

        try {
            // Disabled or absent
            delete process.env.APP_DB_SSL;
            const configDefault = createPoolConfig("APP_DB");
            assert.equal(configDefault.ssl, undefined);

            process.env.APP_DB_SSL = "false";
            const configFalse = createPoolConfig("APP_DB");
            assert.equal(configFalse.ssl, undefined);

            // Enabled
            process.env.APP_DB_SSL = "true";
            const configTrue = createPoolConfig("APP_DB");
            assert.deepEqual(configTrue.ssl, { rejectUnauthorized: true });

            process.env.TARGET_DB_SSL = "true";
            const configTargetTrue = createPoolConfig("TARGET_DB");
            assert.deepEqual(configTargetTrue.ssl, { rejectUnauthorized: true });
        } finally {
            if (origAppSsl !== undefined) {
                process.env.APP_DB_SSL = origAppSsl;
            } else {
                delete process.env.APP_DB_SSL;
            }
            if (origTargetSsl !== undefined) {
                process.env.TARGET_DB_SSL = origTargetSsl;
            } else {
                delete process.env.TARGET_DB_SSL;
            }
        }
    });
});
