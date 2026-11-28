const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { Pool } = require("pg");

const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD
});

pool.on("error", (err) => {
    console.error("Unexpected PostgreSQL pool error:", err.message);
});

/**
 * Executes a callback inside a PostgreSQL transaction using a dedicated client.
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

    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        const result = await callback(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error("PostgreSQL rollback error:", rollbackError.message);
        }
        throw error;
    } finally {
        client.release();
    }
}

// Attach helpers directly onto the exported Pool instance so existing
// `pool.query(...)` imports continue working without changes.
pool.withTransaction = withTransaction;

module.exports = pool;
