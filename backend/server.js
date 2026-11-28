require("dotenv").config();

const express = require("express");
const cors = require("cors");
const pool = require("./config/db");

const app = express();

// Middleware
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

// Start server
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`DataTrace AI running on port ${PORT}`);
});