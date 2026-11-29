/**
 * Impact Routes
 *
 * POST /api/impact/analyze — simulate schema change impact & risk score
 */

const { Router } = require("express");
const { requireBodyFields } = require("../middleware/validation");
const { analyzeImpactHandler } = require("../controllers/impactController");

const router = Router();

router.post(
    "/analyze",
    requireBodyFields(["target_asset_id", "change_type"]),
    analyzeImpactHandler
);

module.exports = router;
