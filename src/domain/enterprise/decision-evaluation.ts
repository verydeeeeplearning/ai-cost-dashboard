import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  calculatedCost,
  notApplicableCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  ENTERPRISE_RECOGNITION_BASES,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseRecognitionBasis,
  type EnterpriseScope,
} from './context'
import {
  assertAlternativeRevision,
  sameEnterprisePeriod,
  type AlternativeRevision,
  type FixedEvaluationRunRef,
} from './alternative'
import {
  assertDecisionCaseRevision,
  decisionTargetRevision,
  type DecisionCaseRevision,
  type DecisionConstraint,
  type DecisionTarget,
} from './decision-case'

export const ENTERPRISE_DECISION_ENGINE_VERSION = 'enterprise-decision-1.0.0'

export interface DecisionInputManifest {
  readonly engineVersion: typeof ENTERPRISE_DECISION_ENGINE_VERSION
  readonly caseRevisionId: string
  readonly casePayloadHash: string
  readonly baselineAlternativeRevisionId: string
  readonly alternativeRevisions: readonly {
    readonly id: string
    readonly payloadHash: string
    readonly components: readonly {
      readonly id: string
      readonly target: DecisionTarget | null
      readonly execution: FixedEvaluationRunRef | null
      readonly economicEventIds: readonly string[]
    }[]
  }[]
  readonly outcomeDefinitionRevisionId: string | null
  readonly requirementRevisionId: string | null
  readonly costBoundaryRevisionId: string | null
  readonly reviewPolicyRevisionId: string | null
}

export interface DecisionAlternativeResult {
  readonly alternativeRevisionId: string
  readonly costs: Readonly<Record<EnterpriseRecognitionBasis, CostValue>>
  readonly totalCost: CostValue
  readonly totalCostScope: AlternativeRevision['costCoverage']
  readonly humanMinutes: Decimal | null
  readonly knownPartialHumanMinutes: Decimal
  readonly unitCost: CostValue
  readonly comparability: {
    readonly status: 'exact' | 'assumed' | 'different' | 'unknown'
    readonly differences: readonly string[]
  }
  readonly completeness: {
    readonly status: 'complete' | 'partial'
    readonly missingFields: readonly string[]
  }
  readonly constraintResults: readonly {
    readonly constraintId: string
    readonly status: 'satisfied' | 'violated' | 'undetermined'
    readonly required: boolean
  }[]
  readonly claimEligibility: {
    readonly directCostComparison: boolean
    readonly fullTca: boolean
    readonly realizedRoi: false
  }
}

export interface DecisionEvaluationResult extends EnterpriseScope {
  readonly syntheticDependency: boolean
  readonly inputManifest: DecisionInputManifest
  readonly alternativeResults: readonly DecisionAlternativeResult[]
  readonly completeness: 'complete' | 'partial'
}

function comparison(
  caseRevision: DecisionCaseRevision,
  alternative: AlternativeRevision,
  baseline: AlternativeRevision,
): DecisionAlternativeResult['comparability'] {
  const differences: string[] = []
  if (!sameEnterprisePeriod(caseRevision.period, alternative.period))
    differences.push('PERIOD_DIFFERENT')
  if (caseRevision.currency !== alternative.currency) differences.push('CURRENCY_DIFFERENT')
  if (caseRevision.outcomeDefinitionRevisionId !== alternative.outcomeDefinitionRevisionId)
    differences.push('OUTCOME_DEFINITION_DIFFERENT')
  if (caseRevision.requirementRevisionId !== alternative.requirementRevisionId)
    differences.push('REQUIREMENT_DIFFERENT')
  if (!sameEnterprisePeriod(caseRevision.period, baseline.period))
    differences.push('BASELINE_PERIOD_DIFFERENT')
  if (
    caseRevision.outcomeDefinitionRevisionId !== baseline.outcomeDefinitionRevisionId ||
    caseRevision.requirementRevisionId !== baseline.requirementRevisionId
  )
    differences.push('BASELINE_DEFINITION_DIFFERENT')
  if (
    baseline.costCoverage !== 'unknown' &&
    alternative.costCoverage !== 'unknown' &&
    baseline.costCoverage !== alternative.costCoverage
  )
    differences.push('COST_SCOPE_DIFFERENT')
  let providerScopeUnconfirmed = false
  if (caseRevision.decisionType === 'provider') {
    const supportScope = (value: AlternativeRevision) => {
      const read = (field: string) => {
        const entries = value.assumptions.filter((assumption) => assumption.field === field)
        if (entries.length !== 1) return null
        const statement = entries[0]!.statement.trim()
        return statement.length === 0 ||
          /^(?:unknown|unconfirmed|unspecified|미확인|미정|\?)$/i.test(statement)
          ? null
          : statement
      }
      const supportPlan = read('supportPlan')
      const includedServiceIds = read('includedServiceIds')
      return supportPlan === null || includedServiceIds === null
        ? null
        : { supportPlan, includedServiceIds }
    }
    const scope = supportScope(alternative),
      baselineScope = supportScope(baseline)
    providerScopeUnconfirmed = scope === null || baselineScope === null
    if (scope && baselineScope) {
      if (scope.supportPlan !== baselineScope.supportPlan)
        differences.push('PROVIDER_SUPPORT_SCOPE_DIFFERENT')
      if (scope.includedServiceIds !== baselineScope.includedServiceIds)
        differences.push('PROVIDER_INCLUDED_SERVICES_DIFFERENT')
    }
  }
  const outcome = alternative.outcome
  if (
    outcome.status === 'calculated' &&
    baseline.outcome.status === 'calculated' &&
    (outcome.quantity.populationId !== baseline.outcome.quantity.populationId ||
      outcome.quantity.unit !== baseline.outcome.quantity.unit ||
      outcome.measurementKind !== baseline.outcome.measurementKind)
  )
    differences.push('DENOMINATOR_DIFFERENT')
  if (differences.length > 0) return { status: 'different', differences }
  if (providerScopeUnconfirmed)
    return { status: 'unknown', differences: ['PROVIDER_SUPPORT_SCOPE_UNCONFIRMED'] }
  if (
    caseRevision.requirementRevisionId === null ||
    caseRevision.outcomeDefinitionRevisionId === null ||
    outcome.status !== 'calculated' ||
    !outcome.cohortComplete ||
    baseline.outcome.status !== 'calculated' ||
    !baseline.outcome.cohortComplete ||
    baseline.costCoverage === 'unknown' ||
    alternative.costCoverage === 'unknown'
  )
    return { status: 'unknown', differences: ['COMPARISON_SCOPE_UNCONFIRMED'] }
  return {
    status:
      outcome.confidence === 'assumed' || alternative.assumptions.length > 0 ? 'assumed' : 'exact',
    differences: [],
  }
}

function costsOf(
  alternative: AlternativeRevision,
): Readonly<Record<EnterpriseRecognitionBasis, CostValue>> {
  const entries = alternative.components.flatMap((component) => component.costLines)
  const costs = {} as Record<EnterpriseRecognitionBasis, CostValue>
  for (const basis of ENTERPRISE_RECOGNITION_BASES) {
    const lines = entries.filter((line) => line.recognitionBasis === basis)
    costs[basis] =
      lines.length === 0
        ? unknownCost('COST_SCOPE_UNCONFIRMED', [basis])
        : sumCosts(
            lines.map((line) =>
              line.inclusion === 'excluded'
                ? notApplicableCost('COST_EXCLUDED')
                : line.inclusion === 'unknown'
                  ? unknownCost('INCLUSION_UNCONFIRMED', [line.sourceLineKey])
                  : line.cost,
            ),
          )
  }
  return costs
}

function constraintsOf(
  constraints: readonly DecisionConstraint[],
  totalCost: CostValue,
  humanMinutes: Decimal | null,
  qualityRatio: string | null,
  responseTime: AlternativeRevision['responseTime'],
  costCoverage: AlternativeRevision['costCoverage'],
  hasCostBoundary: boolean,
  periodComparable: boolean,
): DecisionAlternativeResult['constraintResults'] {
  return constraints.map((constraint) => {
    const value =
      constraint.kind === 'budget'
        ? totalCost.status === 'calculated' &&
          periodComparable &&
          costCoverage === (constraint.costScope ?? 'full_tca') &&
          ((constraint.costScope ?? 'full_tca') !== 'full_tca' || hasCostBoundary)
          ? totalCost.value.amount
          : null
        : constraint.kind === 'human_minutes'
          ? humanMinutes
          : constraint.kind === 'response_time_ms'
            ? periodComparable &&
              responseTime?.statistic === constraint.statistic &&
              responseTime.coverage === 'complete_lifecycle'
              ? parseEnterpriseDecimal(responseTime.valueMs)
              : null
            : qualityRatio === null
              ? null
              : parseEnterpriseDecimal(qualityRatio)
    if (value === null)
      return { constraintId: constraint.id, status: 'undetermined', required: constraint.required }
    const compare = value.compare(parseEnterpriseDecimal(constraint.threshold))
    return {
      constraintId: constraint.id,
      status: (constraint.operator === 'lte' ? compare <= 0 : compare >= 0)
        ? 'satisfied'
        : 'violated',
      required: constraint.required,
    }
  })
}

/** 고정 입력만 계산한다. 최신 조회·순위·선택·승인·사건 저장은 수행하지 않는다. */
export function evaluateDecisionCase(
  caseRevision: DecisionCaseRevision,
  alternatives: readonly AlternativeRevision[],
): DecisionEvaluationResult {
  assertDecisionCaseRevision(caseRevision)
  if (
    caseRevision.baselineAlternativeRevisionId === null ||
    alternatives.length !== caseRevision.alternativeRevisionIds.length
  )
    throw new InvalidInputError('alternatives', '고정 기준안과 대안 목록 전체가 필요하다.')
  const alternativeIds = new Set<string>()
  for (const alternative of alternatives) {
    assertAlternativeRevision(alternative)
    assertSameEnterpriseScope(caseRevision, alternative)
    if (
      alternative.caseRevisionId.toLowerCase() !== caseRevision.id.toLowerCase() ||
      !caseRevision.alternativeRevisionIds.some(
        (id) => id.toLowerCase() === alternative.id.toLowerCase(),
      ) ||
      alternativeIds.has(alternative.id.toLowerCase())
    )
      throw new InvalidInputError(
        'alternatives',
        '대안은 같은 안건의 중복 없는 고정 개정이어야 한다.',
      )
    alternativeIds.add(alternative.id.toLowerCase())
    if (alternative.currency !== caseRevision.currency)
      throw new InvalidInputError('currency', '다른 통화의 대안에는 고정 환산 정책이 필요하다.')
    for (const component of alternative.components) {
      if (
        component.target !== null &&
        !caseRevision.targets.some(
          (target) =>
            target.type === component.target?.type &&
            decisionTargetRevision(target).revisionId.toLowerCase() ===
              decisionTargetRevision(component.target!).revisionId.toLowerCase(),
        )
      )
        throw new InvalidInputError(
          'component.target',
          '구성의 대상 개정은 안건의 고정 대상에 포함돼야 한다.',
        )
    }
  }
  const baseline = alternatives.find(
    (alternative) =>
      alternative.id.toLowerCase() === caseRevision.baselineAlternativeRevisionId?.toLowerCase(),
  )
  if (!baseline)
    throw new InvalidInputError('baselineAlternativeRevisionId', '기준안의 고정 개정이 없다.')
  const ordered = caseRevision.alternativeRevisionIds.map((id) =>
    alternatives.find((alternative) => alternative.id.toLowerCase() === id.toLowerCase())!,
  )
  const baselineCostKnown =
    baseline.costCoverage !== 'unknown' &&
    baseline.missingCostFields.length === 0 &&
    costsOf(baseline)[caseRevision.costBasis].status === 'calculated'
  const alternativeResults = ordered.map((alternative): DecisionAlternativeResult => {
    const costs = costsOf(alternative)
    let totalCost = costs[caseRevision.costBasis]
    const missingFields = [...alternative.missingCostFields]
    if (alternative.costCoverage === 'unknown') missingFields.push('costCoverage')
    if (alternative.costCoverage === 'unknown' && totalCost.status === 'calculated')
      totalCost = unknownCost('COST_SCOPE_UNCONFIRMED', ['costCoverage'], totalCost.value)
    if (totalCost.status === 'unknown')
      missingFields.push(
        ...(totalCost.missingFields.length === 0 ? ['totalCost'] : totalCost.missingFields),
      )
    if (alternative.missingCostFields.length > 0 && totalCost.status === 'calculated')
      totalCost = unknownCost('COST_FIELDS_MISSING', alternative.missingCostFields, totalCost.value)
    const comparability = comparison(caseRevision, alternative, baseline)
    const minuteValues = alternative.components.map((component) => component.humanMinutes)
    const knownPartialHumanMinutes = minuteValues.reduce<Decimal>(
      (sum, value) => (value === null ? sum : sum.plus(parseEnterpriseDecimal(value))),
      Decimal.ZERO,
    )
    const humanMinutes =
      minuteValues.length === 0 || minuteValues.some((value) => value === null)
        ? null
        : knownPartialHumanMinutes
    if (humanMinutes === null) missingFields.push('humanMinutes')
    const comparable = comparability.status === 'exact' || comparability.status === 'assumed'
    const fullTca =
      alternative.costCoverage === 'full_tca' &&
      caseRevision.costBoundaryRevisionId !== null &&
      totalCost.status === 'calculated' &&
      missingFields.length === 0 &&
      comparable
    let unitCost: CostValue = unknownCost('OUTCOME_COST_UNCONFIRMED', ['outcome', 'costBoundary'])
    if (
      fullTca &&
      alternative.outcome.status === 'calculated' &&
      alternative.outcome.cohortComplete
    ) {
      const quantity = parseEnterpriseDecimal(alternative.outcome.quantity.value)
      unitCost = quantity.isZero()
        ? unknownCost('ZERO_OUTCOME_DENOMINATOR', ['outcome.quantity'])
        : totalCost.status === 'calculated'
          ? calculatedCost(totalCost.value.dividedBy(quantity))
          : unitCost
    } else if (alternative.outcome.status === 'not_applicable')
      unitCost = notApplicableCost(alternative.outcome.reasonCode)
    if (alternative.outcome.status !== 'calculated' || !alternative.outcome.cohortComplete)
      missingFields.push('outcome')
    const constraintResults = constraintsOf(
      caseRevision.constraints,
      totalCost,
      humanMinutes,
      alternative.qualityRatio,
      alternative.responseTime,
      alternative.costCoverage,
      caseRevision.costBoundaryRevisionId !== null,
      sameEnterprisePeriod(caseRevision.period, alternative.period),
    )
    for (const constraint of constraintResults) {
      if (constraint.required && constraint.status === 'undetermined')
        missingFields.push(`constraint:${constraint.constraintId}`)
    }
    return {
      alternativeRevisionId: alternative.id,
      costs,
      totalCost,
      totalCostScope: alternative.costCoverage,
      humanMinutes,
      knownPartialHumanMinutes,
      unitCost,
      comparability,
      completeness: {
        status: missingFields.length === 0 ? 'complete' : 'partial',
        missingFields: [...new Set(missingFields)].sort(),
      },
      constraintResults,
      claimEligibility: {
        directCostComparison: comparable && baselineCostKnown && totalCost.status === 'calculated',
        fullTca,
        realizedRoi: false,
      },
    }
  })
  return {
    organizationId: caseRevision.organizationId,
    dataMode: caseRevision.dataMode,
    syntheticDependency: ordered.some((alternative) => alternative.syntheticDependency),
    inputManifest: {
      engineVersion: ENTERPRISE_DECISION_ENGINE_VERSION,
      caseRevisionId: caseRevision.id,
      casePayloadHash: caseRevision.payloadHash,
      baselineAlternativeRevisionId: baseline.id,
      alternativeRevisions: ordered.map((alternative) => ({
        id: alternative.id,
        payloadHash: alternative.payloadHash,
        components: alternative.components.map((component) => ({
          id: component.id,
          target: component.target === null ? null : { ...component.target },
          execution: component.execution === null ? null : { ...component.execution },
          economicEventIds: [
            ...new Set(component.costLines.map((line) => line.economicEventId)),
          ].sort(),
        })),
      })),
      outcomeDefinitionRevisionId: caseRevision.outcomeDefinitionRevisionId,
      requirementRevisionId: caseRevision.requirementRevisionId,
      costBoundaryRevisionId: caseRevision.costBoundaryRevisionId,
      reviewPolicyRevisionId: caseRevision.reviewPolicyRevisionId,
    },
    alternativeResults,
    completeness: alternativeResults.every((result) => result.completeness.status === 'complete')
      ? 'complete'
      : 'partial',
  }
}
