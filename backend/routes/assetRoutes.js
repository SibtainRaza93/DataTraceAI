/**
 * Asset Routes
 *
 * POST /api/assets/sync         — trigger metadata sync
 * GET  /api/assets              — list all active assets
 * GET  /api/assets/:id          — get one asset with columns
 * GET  /api/assets/:id/columns  — get columns for an asset
 */

const { Router } = require("express");
const { validatePositiveIntParam } = require("../middleware/validation");
const {
    syncAssetsHandler,
    getAssets,
    getAssetById,
    getAssetColumns
} = require("../controllers/assetController");

const router = Router();

router.post("/sync", syncAssetsHandler);
router.get("/", getAssets);
router.get("/:id", validatePositiveIntParam("id"), getAssetById);
router.get("/:id/columns", validatePositiveIntParam("id"), getAssetColumns);

module.exports = router;
