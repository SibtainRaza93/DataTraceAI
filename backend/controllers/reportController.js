/**
 * Report & Dashboard Controller
 *
 * Handles HTTP requests for:
 *   GET /api/reports       — saved simulation history
 *   GET /api/reports/:id   — complete saved assessment details by assessment_id
 *   GET /api/dashboard     — aggregate database statistics & recent assessments
 */

const reportService = require("../services/reportService");
const { parsePositiveInteger } = require("../middleware/validation");

async function getReportsHandler(req, res, next) {
    try {
        const data = await reportService.getReports(req.query);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
}

async function getReportByIdHandler(req, res, next) {
    try {
        const assessmentId = parsePositiveInteger(req.params.id, "id");
        const data = await reportService.getReportById(assessmentId);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
}

async function getDashboardHandler(req, res, next) {
    try {
        const data = await reportService.getDashboardStats();
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    getReportsHandler,
    getReportByIdHandler,
    getDashboardHandler
};
