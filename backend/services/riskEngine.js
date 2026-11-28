/**
 * Risk Engine Service
 *
 * Deterministic, rule-based risk scoring engine following DATABASE_SPEC.md.
 * No external AI/ML APIs are used.
 *
 * Formula:
 *   risk_score = round(0.40 * severity + 0.35 * max_criticality + 0.25 * dependency_impact)
 *
 * Where:
 *   - severity: DELETE_COLUMN=100, MODIFY_TYPE=80, RENAME_COLUMN=60, ADD_COLUMN=10
 *   - max_criticality: max across changed asset and impacted assets (LOW=25, MEDIUM=60, HIGH=100)
 *   - dependency_impact: min(20 * unique_impacted_asset_count, 100)
 *
 * Risk levels:
 *   - HIGH:   >= 70
 *   - MEDIUM: 40 - 69
 *   - LOW:    < 40
 */

const CHANGE_SEVERITY = Object.freeze({
    DELETE_COLUMN: 100,
    MODIFY_TYPE: 80,
    RENAME_COLUMN: 60,
    ADD_COLUMN: 10
});

const CRITICALITY_SCORE = Object.freeze({
    LOW: 25,
    MEDIUM: 60,
    HIGH: 100
});

const WEIGHTS = Object.freeze({
    SEVERITY: 0.4,
    CRITICALITY: 0.35,
    BREADTH: 0.25
});

function getRiskLevel(score) {
    if (score >= 70) return "HIGH";
    if (score >= 40) return "MEDIUM";
    return "LOW";
}

function getMaxCriticality(targetAsset, impactedAssets) {
    const allAssets = [targetAsset, ...impactedAssets];
    let maxLabel = "LOW";
    let maxScore = CRITICALITY_SCORE.LOW;

    for (const asset of allAssets) {
        const label = asset.criticality || asset.criticality_snapshot || "MEDIUM";
        const score = CRITICALITY_SCORE[label] ?? CRITICALITY_SCORE.MEDIUM;
        if (score > maxScore) {
            maxScore = score;
            maxLabel = label;
        }
    }

    return { maxLabel, maxScore };
}

function buildRecommendations({
    changeType,
    targetAsset,
    targetColumnName,
    targetColumn,
    impactedAssets,
    riskLevel
}) {
    const recommendations = [];
    const fkImpacts = impactedAssets.filter((a) => a.via_dependency_type === "FOREIGN_KEY");
    const viewImpacts = impactedAssets.filter((a) => a.via_dependency_type === "VIEW_REFERENCE");
    const qualifiedTarget = `${targetAsset.schema_name}.${targetAsset.asset_name}`;

    if (changeType === "DELETE_COLUMN") {
        if (targetColumn && targetColumn.is_primary_key) {
            recommendations.push(
                `Column ${targetColumnName} is part of the primary key on ${qualifiedTarget}; dropping it requires updating or removing dependent foreign keys first.`
            );
        }
        if (fkImpacts.length > 0) {
            recommendations.push(
                "Review and update dependent foreign-key constraints before deleting this column."
            );
        }
        if (viewImpacts.length > 0) {
            const viewNames = viewImpacts.map((v) => `${v.asset_schema_name}.${v.asset_name}`).join(", ");
            recommendations.push(
                `Update or recreate dependent view(s) (${viewNames}) before applying changes.`
            );
        }
    } else if (changeType === "MODIFY_TYPE") {
        recommendations.push(
            `Verify type compatibility across all referencing foreign keys and downstream queries for ${qualifiedTarget}.${targetColumnName}.`
        );
        if (viewImpacts.length > 0) {
            recommendations.push(
                "Test dependent view definitions in a staging environment to ensure no implicit cast errors occur."
            );
        }
    } else if (changeType === "RENAME_COLUMN") {
        recommendations.push(
            `Audit application SQL queries, ETL pipelines, and reporting scripts referencing ${qualifiedTarget}.${targetColumnName} for the old column name.`
        );
        if (viewImpacts.length > 0) {
            recommendations.push(
                "Review downstream view definitions and external consumers after renaming."
            );
        }
    } else if (changeType === "ADD_COLUMN") {
        recommendations.push(
            "Ensure the new column is nullable or provides a safe default value to avoid breaking existing inserts."
        );
        if (viewImpacts.length > 0) {
            recommendations.push(
                "Verify whether downstream views or SELECT * consumers expect fixed column lists."
            );
        }
    }

    if (riskLevel === "HIGH") {
        recommendations.push(
            "Schedule a maintenance window, verify staging tests, and take a database backup before executing this migration."
        );
    } else if (recommendations.length === 0) {
        recommendations.push(
            "No structural downstream conflicts detected; validate in staging before applying to production."
        );
    }

    return recommendations;
}

function buildSummary({
    changeType,
    targetAsset,
    targetColumnName,
    directCount,
    indirectCount,
    riskScore,
    riskLevel
}) {
    const qualifiedTarget = `${targetAsset.schema_name}.${targetAsset.asset_name}.${targetColumnName}`;
    const totalCount = directCount + indirectCount;
    if (totalCount === 0) {
        return `${changeType} on ${qualifiedTarget} has no detected downstream asset dependencies (Risk: ${riskLevel}, Score: ${riskScore}).`;
    }
    return `${changeType} on ${qualifiedTarget} potentially impacts ${totalCount} downstream asset(s) (${directCount} direct, ${indirectCount} indirect) with ${riskLevel} risk (Score: ${riskScore}/100).`;
}

/**
 * Computes deterministic risk assessment for a proposed schema change.
 *
 * @param {object} params
 * @param {string} params.changeType
 * @param {object} params.targetAsset
 * @param {object|null} params.targetColumn
 * @param {string} params.targetColumnName
 * @param {Array<object>} params.impactedAssets
 */
function calculateRiskAssessment({
    changeType,
    targetAsset,
    targetColumn,
    targetColumnName,
    impactedAssets
}) {
    const severity = CHANGE_SEVERITY[changeType];
    if (severity === undefined) {
        throw new Error(`Unsupported change type in riskEngine: ${changeType}`);
    }

    const { maxLabel, maxScore } = getMaxCriticality(targetAsset, impactedAssets);
    const distinctDownstreamCount = impactedAssets.length;
    const dependencyImpact = Math.min(20 * distinctDownstreamCount, 100);

    const rawScore =
        WEIGHTS.SEVERITY * severity +
        WEIGHTS.CRITICALITY * maxScore +
        WEIGHTS.BREADTH * dependencyImpact;

    const riskScore = Math.round(rawScore);
    const riskLevel = getRiskLevel(riskScore);

    const directCount = impactedAssets.filter((a) => a.impact_type === "DIRECT").length;
    const indirectCount = impactedAssets.filter((a) => a.impact_type === "INDIRECT").length;

    const scoreBreakdown = {
        severity,
        severity_weight: WEIGHTS.SEVERITY,
        max_criticality: maxLabel,
        max_criticality_score: maxScore,
        criticality_weight: WEIGHTS.CRITICALITY,
        distinct_downstream_count: distinctDownstreamCount,
        impact_breadth_score: dependencyImpact,
        breadth_weight: WEIGHTS.BREADTH,
        final_score: riskScore
    };

    const recommendations = buildRecommendations({
        changeType,
        targetAsset,
        targetColumnName,
        targetColumn,
        impactedAssets,
        riskLevel
    });

    const summary = buildSummary({
        changeType,
        targetAsset,
        targetColumnName,
        directCount,
        indirectCount,
        riskScore,
        riskLevel
    });

    return {
        risk_score: riskScore,
        risk_level: riskLevel,
        direct_impact_count: directCount,
        indirect_impact_count: indirectCount,
        total_impact_count: directCount + indirectCount,
        score_breakdown: scoreBreakdown,
        recommendations,
        summary
    };
}

module.exports = {
    CHANGE_SEVERITY,
    CRITICALITY_SCORE,
    WEIGHTS,
    getRiskLevel,
    calculateRiskAssessment
};
