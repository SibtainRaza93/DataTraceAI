const { AppError } = require("./errorHandler");

/**
 * Validates that all specified fields exist and are neither undefined, null, nor blank strings.
 */
function assertRequiredFields(sourceObj, requiredFields) {
    if (!sourceObj || typeof sourceObj !== "object" || Array.isArray(sourceObj)) {
        throw new AppError(400, "VALIDATION_ERROR", "Request payload must be a JSON object");
    }

    const missingFields = requiredFields.filter((field) => {
        const value = sourceObj[field];
        if (value === undefined || value === null) {
            return true;
        }
        if (typeof value === "string" && value.trim().length === 0) {
            return true;
        }
        return false;
    });

    if (missingFields.length > 0) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            `Missing required field(s): ${missingFields.join(", ")}`,
            { missing_fields: missingFields }
        );
    }

    return true;
}

/**
 * Validates and parses a positive integer ID (strictly >= 1, no partial strings or decimals).
 */
function parsePositiveInteger(value, fieldName = "id") {
    if (typeof value === "number") {
        if (Number.isInteger(value) && value > 0) {
            return value;
        }
    } else if (typeof value === "string") {
        const trimmed = value.trim();
        if (/^[1-9]\d*$/.test(trimmed)) {
            const parsed = Number(trimmed);
            if (Number.isSafeInteger(parsed) && parsed > 0) {
                return parsed;
            }
        }
    }

    throw new AppError(
        400,
        "VALIDATION_ERROR",
        `${fieldName} must be a positive integer`,
        { field: fieldName }
    );
}

/**
 * Validates that a value is a non-empty string and returns its trimmed value.
 */
function assertNonEmptyString(value, fieldName = "value") {
    if (typeof value !== "string" || value.trim().length === 0) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            `${fieldName} must be a non-empty string`,
            { field: fieldName }
        );
    }

    return value.trim();
}

/**
 * Validates that a value is included in a list of allowed enum values.
 */
function assertEnumValue(value, allowedValues, fieldName = "value") {
    if (!Array.isArray(allowedValues) || allowedValues.length === 0) {
        throw new TypeError("allowedValues must be a non-empty array");
    }

    if (!allowedValues.includes(value)) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            `${fieldName} must be one of: ${allowedValues.join(", ")}`,
            { field: fieldName, allowed_values: allowedValues }
        );
    }

    return value;
}

/**
 * Express middleware factory: requires specific fields in req.body.
 */
function requireBodyFields(fields) {
    return (req, res, next) => {
        try {
            assertRequiredFields(req.body, fields);
            next();
        } catch (error) {
            next(error);
        }
    };
}

/**
 * Express middleware factory: validates that a route parameter is a positive integer.
 */
function validatePositiveIntParam(paramName = "id") {
    return (req, res, next) => {
        try {
            const parsed = parsePositiveInteger(req.params[paramName], paramName);
            req.params[paramName] = String(parsed);
            next();
        } catch (error) {
            next(error);
        }
    };
}

module.exports = {
    assertRequiredFields,
    parsePositiveInteger,
    assertNonEmptyString,
    assertEnumValue,
    requireBodyFields,
    validatePositiveIntParam
};
