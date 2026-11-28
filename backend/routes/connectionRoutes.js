const express = require("express");
const connectionController = require("../controllers/connectionController");

const router = express.Router();

router.get("/status", connectionController.getStatus);
router.get("/schema", connectionController.getSchema);

module.exports = router;
