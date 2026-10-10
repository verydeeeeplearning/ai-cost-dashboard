import type { StoredDecisionWorkflowEvaluation } from '../ports/enterprise-evaluation-repository'

/** 고정 문서에 없는 추정 범위와 품질 측정값은 복원하지 않습니다. */
export function decisionComparisonGraphs(record: StoredDecisionWorkflowEvaluation) {
  const document = record.document
  const result = document.result
  const points = result.alternativeResults.map((row) => ({
    pointId: row.alternativeRevisionId,
    evaluationRunId: record.id,
    alternativeRevisionId: row.alternativeRevisionId,
    cost: row.totalCost,
    costs: row.costs,
    coverage: row.totalCostScope,
    completeness: row.completeness,
    comparability: row.comparability,
    claimEligibility: row.claimEligibility,
    scenarioRange: null,
    scenarioRangeUnavailableReason: 'NOT_FIXED_IN_EVALUATION',
    quality: {
      value: null,
      numericEvidenceUnavailableReason: 'NOT_FIXED_IN_EVALUATION',
      constraintResults: row.constraintResults,
    },
    tcaInputs: result.inputManifest.tcaInputs.filter(
      (input) => input.alternativeRevisionId === row.alternativeRevisionId,
    ),
  }))
  return {
    format: 'ai-cost-dashboard/decision-comparison-graphs' as const,
    version: 1 as const,
    context: {
      organizationId: record.organizationId,
      dataMode: record.dataMode,
      caseRevisionId: record.caseRevisionId,
      evaluationRunId: record.id,
    },
    basis: {
      kind: 'frozen' as const,
      createdAt: record.createdAt,
      fingerprint: document.fingerprint,
      inputManifestHash: document.inputManifestHash,
      resultHash: document.resultHash,
      engineVersion: document.engineVersion,
      engineArtifactHash: document.engineArtifactHash,
      inputManifest: result.inputManifest,
    },
    comparisonScope: result.inputManifest.comparisonScope,
    syntheticDependency: result.syntheticDependency,
    fullTcaRanking: result.fullTcaRanking,
    selectionRecommended: false as const,
    graphs: [
      {
        graphId: 'G03' as const,
        axis: { unit: result.inputManifest.comparisonScope.currency, includeZero: true },
        points,
      },
      { graphId: 'G04' as const, axis: { unit: null }, points },
    ],
    table: points,
  }
}

export type DecisionComparisonGraphsDto = ReturnType<typeof decisionComparisonGraphs>
