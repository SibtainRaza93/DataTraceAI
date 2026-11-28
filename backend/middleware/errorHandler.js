/**
 * Custom application error for predictable HTTP 4xx/5xx API responses.
 */
class AppError extends Error {
    constructor(statusCode, code, message, details = null) {
        super(message);
        this.name = "AppError";
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
    }
}

function buildErrorResponse(code, message, details = null) {
    const errorPayload = {
        code,
        message
    };

    if (details !== null && details !== undefined) {
        errorPayload.details = details;
    }

    return {
        success: false,
        error: errorPayload
    };
}

/**
 * Centralized 404 handler for unmatched routes.
 */
function notFoundHandler(req, res, next) {
    next(
        new AppError(
            404,
            "NOT_FOUND",
            `Route not found: ${req.method} ${req.originalUrl}`
        )
    );
}

/**
 * Centralized Express 5 error-handling middleware.
 * Formats errors according to API_CONTRACT.md without leaking internals.
 */
function errorHandler(err, req, res, next) {
    if (res.headersSent) {
        return next(err);
    }

    // Handle malformed JSON payloads from express.json()
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
        console.warn(`[400] Malformed JSON on ${req.method} ${req.originalUrl}`);
        return res.status(400).json(
            buildErrorResponse("INVALID_JSON", "Malformed JSON request body")
        );
    }

    if (err instanceof AppError) {
        const statusCode = err.statusCode || 400;
        if (statusCode >= 500) {
            console.error(`[${statusCode}] ${req.method} ${req.originalUrl} (${err.code}): ${err.message}`);
        } else {
            console.warn(`[${statusCode}] ${req.method} ${req.originalUrl} (${err.code}): ${err.message}`);
        }

        return res.status(statusCode).json(
            buildErrorResponse(err.code || "REQUEST_ERROR", err.message, err.details)
        );
    }

    // Unexpected internal error: log safely on the server, never expose stack/DB details
    console.error(`[500] ${req.method} ${req.originalUrl}:`, err.message || "Unknown error");
    if (err.stack) {
        console.error(err.stack);
    }

    return res.status(500).json(
        buildErrorResponse("INTERNAL_SERVER_ERROR", "Internal server error")
    );
}

module.exports = {
    AppError,
    notFoundHandler,
    errorHandler
};
