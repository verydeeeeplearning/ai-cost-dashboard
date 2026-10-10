import type { StoredDecisionWorkflowEvaluation } from '../ports/enterprise-evaluation-repository'
import type { EnterpriseCostValueDto } from '../dtos/context'
import { Decimal } from '@/domain/value-objects/decimal'

/** 금액은 그대로 보존하고, 같은 0축에 놓을 막대 비율만 화면 좌표로 바꿉니다. */
export function decisionCostChartBars(costs: readonly EnterpriseCostValueDto[]) {
  const values = costs.map((cost) => {
    const money =
      cost.status === 'calculated'
        ? cost.value
        : cost.status === 'unknown'
          ? cost.knownPartial
          : undefined
    return money ? Decimal.parse(money.amount) : null
  })
  const absolute = (v: Decimal) => (v.isNegative() ? Decimal.ZERO.minus(v) : v)
  const maximum = values.reduce<Decimal>(
    (max, value) => (value && absolute(value).compare(max) > 0 ? absolute(value) : max),
    Decimal.ZERO,
  )
  const signed = values.some((value) => value?.isNegative())
  const zero = signed ? 50 : 0
  return {
    signed,
    zero,
    bars: values.map((value) => {
      if (value === null) return null
      const width = maximum.isZero()
        ? 0
        : Number(
            absolute(value)
              .dividedBy(maximum)
              .times(Decimal.parse(signed ? '50' : '100'))
              .toString(),
          )
      return { left: value.isNegative() ? zero - width : zero, width, isZero: value.isZero() }
    }),
  }
}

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
