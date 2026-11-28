const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const pool = require("./config/db");
const connectionRoutes = require("./routes/connectionRoutes");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");

const app = express();

// Core middleware
app.use(cors());
app.use(express.json());

// Backend health check
app.get("/", (req, res) => {
    res.json({
        message: "DataTrace AI Backend is running"
    });
});

// Database connection check
app.get("/api/health/db", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                current_database() AS database,
                current_user AS username,
                NOW() AS server_time
        `);

        res.json({
            status: "connected",
            ...result.rows[0]
        });
    } catch (error) {
        console.error("Database error:", error.message);

        res.status(500).json({
            status: "failed",
            message: "Database connection failed"
        });
    }
});

// Feature routes
app.use("/api/connection", connectionRoutes);

// Centralized 404 and error handling middleware
app.use(notFoundHandler);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
let serverInstance = null;
let isShuttingDown = false;

function startServer(port = PORT) {
    serverInstance = app.listen(port, () => {
        console.log(`DataTrace AI running on port ${serverInstance.address().port}`);
    });
    return serverInstance;
}

async function shutdown(signal) {
    if (isShuttingDown) {
        return;
    }
    isShuttingDown = true;
    console.log(`Received ${signal}. Shutting down gracefully...`);

    const forceExitTimer = setTimeout(() => {
        console.error("Graceful shutdown timed out. Exiting.");
        process.exit(1);
    }, 10000);
    forceExitTimer.unref();

    try {
        if (serverInstance) {
            await new Promise((resolve, reject) => {
                serverInstance.close((err) => (err ? reject(err) : resolve()));
                if (typeof serverInstance.closeAllConnections === "function") {
                    serverInstance.closeAllConnections();
                }
            });
        }
        await pool.end();
        console.log("HTTP server and PostgreSQL pool closed.");
        process.exit(0);
    } catch (error) {
        console.error("Error during shutdown:", error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    startServer();
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
}

module.exports = {
    app,
    startServer,
    shutdown
};
