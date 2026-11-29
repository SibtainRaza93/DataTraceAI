/**
 * Report Routes
 *
 * GET /api/reports       — list saved simulation assessments
 * GET /api/reports/:id   — get complete saved assessment details by assessment_id
 */

const { Router } = require("express");
const { validatePositiveIntParam } = require("../middleware/validation");
const {
    getReportsHandler,
    getReportByIdHandler
} = require("../controllers/reportController");

const router = Router();

router.get("/", getReportsHandler);
router.get("/:id", validatePositiveIntParam("id"), getReportByIdHandler);

module.exports = router;
