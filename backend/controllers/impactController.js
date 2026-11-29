/**
 * Impact Controller
 *
 * Handles HTTP requests for schema change impact simulation:
 *   POST /api/impact/analyze
 */

const impactAnalyzer = require("../services/impactAnalyzer");

async function analyzeImpactHandler(req, res, next) {
    try {
        const result = await impactAnalyzer.analyzeImpact(req.body);
        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    analyzeImpactHandler
};
