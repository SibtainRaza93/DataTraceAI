const schemaDiscovery = require("../services/schemaDiscovery");
const { assertNonEmptyString } = require("../middleware/validation");

/**
 * GET /api/connection/status
 */
async function getStatus(req, res) {
    const statusData = await schemaDiscovery.getConnectionStatus();
    return res.status(200).json({
        success: true,
        data: statusData
    });
}

/**
 * GET /api/connection/schema?schema=demo_company
 */
async function getSchema(req, res) {
    const rawSchema = req.query.schema;
    const schemaName =
        rawSchema === undefined
            ? schemaDiscovery.DEFAULT_TARGET_SCHEMA
            : assertNonEmptyString(rawSchema, "schema");

    const schemaData = await schemaDiscovery.discoverSchema(schemaName);
    return res.status(200).json({
        success: true,
        data: schemaData
    });
}

module.exports = {
    getStatus,
    getSchema
};
