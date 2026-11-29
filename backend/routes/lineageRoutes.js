/**
 * Lineage Routes
 *
 * GET /api/lineage       — full lineage graph for the configured source
 * GET /api/lineage/:id   — direct upstream/downstream for one asset
 */

const { Router } = require("express");
const { validatePositiveIntParam } = require("../middleware/validation");
const { getLineage, getAssetLineageHandler } = require("../controllers/lineageController");

const router = Router();

router.get("/", getLineage);
router.get("/:id", validatePositiveIntParam("id"), getAssetLineageHandler);

module.exports = router;
