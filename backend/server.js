const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const { appPool, targetPool, closePools } = require("./config/db");
const connectionRoutes = require("./routes/connectionRoutes");
const assetRoutes = require("./routes/assetRoutes");
const lineageRoutes = require("./routes/lineageRoutes");
const impactRoutes = require("./routes/impactRoutes");
const reportRoutes = require("./routes/reportRoutes");
const { getDashboardHandler } = require("./controllers/reportController");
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

async function checkPoolHealth(poolInstance, label) {
    try {
        const result = await poolInstance.query(`
            SELECT
                current_database() AS database,
                current_user AS username,
                NOW() AS server_time
        `);
        return {
            ok: true,
            payload: {
                status: "connected",
                ...result.rows[0]
            }
        };
    } catch (error) {
        console.error(`Database health error (${label}):`, error.code || error.name || "Error");
        return {
            ok: false,
            payload: {
                status: "failed",
                message: `${label} database connection failed`
            }
        };
    }
}

// Dual database connection check
app.get("/api/health/db", async (req, res) => {
    const [appHealth, targetHealth] = await Promise.all([
        checkPoolHealth(appPool, "app"),
        checkPoolHealth(targetPool, "target")
    ]);

    const allConnected = appHealth.ok && targetHealth.ok;

    if (allConnected) {
        return res.status(200).json({
            status: "connected",
            ...appHealth.payload,
            databases: {
                app: appHealth.payload,
                target: targetHealth.payload
            }
        });
    }

    return res.status(500).json({
        status: "failed",
        message: "Database connection failed",
        databases: {
            app: appHealth.payload,
            target: targetHealth.payload
        }
    });
});

// Feature routes
app.use("/api/connection", connectionRoutes);
app.use("/api/assets", assetRoutes);
app.use("/api/lineage", lineageRoutes);
app.use("/api/impact", impactRoutes);
app.use("/api/reports", reportRoutes);
app.get("/api/dashboard", getDashboardHandler);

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
        await closePools();
        console.log("HTTP server and PostgreSQL pools closed.");
        process.exit(0);
    } catch (error) {
        console.error("Error during shutdown:", error.code || error.name || "Error");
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
