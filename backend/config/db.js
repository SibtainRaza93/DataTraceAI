const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { Pool } = require("pg");

function createPoolConfig(prefix) {
    const config = {
        host: process.env[`${prefix}_HOST`],
        port: Number(process.env[`${prefix}_PORT`] || 5432),
        database: process.env[`${prefix}_NAME`],
        user: process.env[`${prefix}_USER`],
        password: process.env[`${prefix}_PASSWORD`]
    };

    const sslEnv = process.env[`${prefix}_SSL`];
    if (sslEnv && sslEnv.toLowerCase() === "true") {
        config.ssl = { rejectUnauthorized: true };
    }

    return config;
}

const appPool = new Pool(createPoolConfig("APP_DB"));
const targetPool = new Pool(createPoolConfig("TARGET_DB"));

appPool.on("error", (err) => {
    console.error("Unexpected PostgreSQL appPool error:", err.code || err.name || "Error");
});

targetPool.on("error", (err) => {
    console.error("Unexpected PostgreSQL targetPool error:", err.code || err.name || "Error");
});

/**
 * Executes a callback inside a read/write PostgreSQL transaction on appPool.
 * Commits on success, rolls back on error, and always releases the client.
 *
 * @template T
 * @param {(client: import("pg").PoolClient) => Promise<T>} callback
 * @returns {Promise<T>}
 */
async function withTransaction(callback) {
    if (typeof callback !== "function") {
        throw new TypeError("Transaction callback must be a function");
    }

    const client = await appPool.connect();

    try {
        await client.query("BEGIN");
        const result = await callback(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error("PostgreSQL appPool rollback error:", rollbackError.code || rollbackError.name || "Error");
        }
        throw error;
    } finally {
        client.release();
    }
}

/**
 * Executes a callback inside a READ ONLY PostgreSQL transaction on targetPool
 * as a defensive session safeguard in addition to database role permissions.
 *
 * @template T
 * @param {(client: import("pg").PoolClient) => Promise<T>} callback
 * @returns {Promise<T>}
 */
async function withTargetReadOnly(callback) {
    if (typeof callback !== "function") {
        throw new TypeError("Read-only target callback must be a function");
    }

    const client = await targetPool.connect();

    try {
        await client.query("BEGIN READ ONLY");
        const result = await callback(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error("PostgreSQL targetPool rollback error:", rollbackError.code || rollbackError.name || "Error");
        }
        throw error;
    } finally {
        client.release();
    }
}

async function closePools() {
    await Promise.all([appPool.end(), targetPool.end()]);
}

appPool.withTransaction = withTransaction;

module.exports = {
    appPool,
    targetPool,
    withTransaction,
    withTargetReadOnly,
    closePools,
    createPoolConfig
};
