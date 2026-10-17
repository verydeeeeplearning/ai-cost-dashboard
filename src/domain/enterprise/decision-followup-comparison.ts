import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertActualBasis,
  compareActualCost,
  laborTimeChange,
  sameActualBasis,
  type ActualCostBasis,
  type ActualCostObservation,
  type ScopedCost,
} from './actuals-comparison'
import {
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
} from './context'
import {
  assertDecisionExecutionObservation,
  type DecisionExecutionObservation,
} from './decision-execution-plan'
import {
  assertMeasurementDatasetRevision,
  type MeasurementDatasetRevision,
} from './measurement-dataset'
import { summarizeOutcomeMeasurements } from './measurement'
import type { OutcomeDefinitionRevision } from './outcome-definition'
import {
  projectDecisionFollowupRedeployment,
  type DecisionFollowupRedeploymentSource,
  type DecisionFollowupRedeploymentProjection,
} from './decision-followup-redeployment'

export interface DecisionFollowupBasis extends ActualCostBasis {
  readonly populationId: string
  readonly cohortId: string
  readonly cohortBasis: 'cohort_complete' | 'period_operational'
  readonly definitionRevisionIds: readonly string[]
}
export interface DecisionFollowupDataset {
  readonly dataset: MeasurementDatasetRevision
  readonly definition: OutcomeDefinitionRevision
}
export type DecisionFollowupQuality =
  | { readonly status: 'unknown'; readonly reasonCode: string }
  | {
      readonly status: 'calculated'
      readonly planned: string
      readonly actual: string
      readonly unit: 'ratio'
      /** 이전 문서에는 분모가 없습니다. 조회할 때 비율에서 역산하지 않습니다. */
      readonly denominator?: string
      readonly denominatorBasis?: 'expected_population'
    }
export interface DecisionFollowupApplicationCoverage {
  readonly actualAppliedAt: string
  readonly appliedCount: string
  readonly targetCount: string
  readonly populationId: string
  readonly cohortId: string
  readonly sourceRevisionId: string
  readonly sourceHash: string
}
export interface DecisionFollowupComparisonInput {
  readonly redeployment?: DecisionFollowupRedeploymentSource | null
  readonly basis: DecisionFollowupBasis
  readonly originalPlan: {
    readonly evaluationRunId: string
    readonly fingerprint: string
    readonly caseRevisionId: string
    readonly alternativeRevisionId: string
    readonly period: EnterprisePeriod
    readonly cost: ScopedCost | null
  }
  readonly execution: {
    readonly observation: DecisionExecutionObservation
    readonly planRevisionId: string
    readonly plannedStart: string
    readonly coverage: DecisionFollowupApplicationCoverage | null
    readonly rollbackAt: string | null
  }
  readonly adjustedPlanCost: ScopedCost | null
  readonly actualCosts: readonly ActualCostObservation[]
  readonly actualCostObservedAt: string | null
  readonly adjustedOutcome: DecisionFollowupDataset | null
  readonly actualOutcome: DecisionFollowupDataset | null
  readonly adjustedLabor: DecisionFollowupDataset | null
  readonly actualLabor: DecisionFollowupDataset | null
  readonly syntheticDependency: boolean
}
const unknown = (reasonCode: string) => ({ status: 'unknown' as const, reasonCode })
const samePeriod = (a: EnterprisePeriod, b: EnterprisePeriod) =>
  a.timeZone === b.timeZone &&
  Date.parse(a.start) === Date.parse(b.start) &&
  Date.parse(a.end) === Date.parse(b.end)
function datasetReason(side: DecisionFollowupDataset | null, basis: DecisionFollowupBasis) {
  if (!side) return 'MEASUREMENT_DATASET_MISSING'
  assertMeasurementDatasetRevision(side.dataset, side.definition)
  assertSameEnterpriseScope(basis, side.dataset)
  const d = side.dataset
  if (
    d.serviceId !== basis.serviceId ||
    d.populationId !== basis.populationId ||
    d.cohort.cohortId !== basis.cohortId ||
    d.cohort.basis !== basis.cohortBasis ||
    !samePeriod(d.period, basis.period) ||
    !basis.definitionRevisionIds.includes(d.definitionRevisionId)
  )
    return 'COHORT_SCOPE_MISMATCH'
  if (d.completeness.kind === 'partial') return 'PARTIAL_SCOPE'
  if (!d.cohort.closed || Date.parse(d.cohort.observedUntil) < Date.parse(basis.period.end))
    return 'COHORT_INCOMPLETE'
  return null
}
function outcome(input: DecisionFollowupComparisonInput, blocked: string | null) {
  const reason =
    blocked ??
    datasetReason(input.adjustedOutcome, input.basis) ??
    datasetReason(input.actualOutcome, input.basis)
  if (reason) return unknown(reason)
  const before = input.adjustedOutcome!,
    after = input.actualOutcome!
  if (before.definition.id !== after.definition.id) return unknown('OUTCOME_DEFINITION_MISMATCH')
  const planned = summarizeOutcomeMeasurements(before.dataset, before.definition),
    actual = summarizeOutcomeMeasurements(after.dataset, after.definition)
  if (planned.status !== 'calculated') return planned
  if (actual.status !== 'calculated') return actual
  return {
    status: 'calculated' as const,
    planned: planned.value,
    actual: actual.value,
    delta: parseEnterpriseDecimal(actual.value)
      .minus(parseEnterpriseDecimal(planned.value))
      .toString(),
    unit: after.definition.unit,
    measurementKind: actual.measurementKind,
    confidence: input.syntheticDependency ? ('assumed' as const) : actual.confidence,
  }
}
function labor(input: DecisionFollowupComparisonInput, blocked: string | null) {
  const reason =
    blocked ??
    datasetReason(input.adjustedLabor, input.basis) ??
    datasetReason(input.actualLabor, input.basis)
  if (reason) return unknown(reason)
  const before = input.adjustedLabor!.dataset,
    after = input.actualLabor!.dataset
  if (before.measurementKind !== 'labor' || after.measurementKind !== 'labor')
    return unknown('LABOR_DATASET_REQUIRED')
  if (before.definitionRevisionId !== after.definitionRevisionId)
    return unknown('OUTCOME_DEFINITION_MISMATCH')
  if (before.unit !== after.unit || !['person_minute', 'person_hour'].includes(before.unit))
    return unknown('LABOR_UNIT_MISMATCH')
  const sums: Decimal[] = [],
    roleSets: Set<string>[] = []
  for (const [dataset, phase] of [
    [before, 'baseline'],
    [after, 'alternative'],
  ] as const) {
    if (dataset.records.length === 0) return unknown('LABOR_ROWS_MISSING')
    const events = new Set<string>(),
      roles = new Set<string>()
    let sum = Decimal.ZERO
    for (const row of dataset.records) {
      if (row.kind !== 'labor' || row.phase !== phase) return unknown('LABOR_PHASE_MISMATCH')
      if (events.has(row.economicEventId)) return unknown('DUPLICATE_LABOR_EVENT')
      events.add(row.economicEventId)
      roles.add(row.roleId)
      if (row.value.status !== 'known') return unknown(row.value.reasonCode)
      if (row.value.unit !== dataset.unit) return unknown('LABOR_UNIT_MISMATCH')
      sum = sum.plus(parseEnterpriseDecimal(row.value.quantity))
    }
    sums.push(sum)
    roleSets.push(roles)
  }
  if (
    roleSets[0]!.size !== roleSets[1]!.size ||
    [...roleSets[0]!].some((role) => !roleSets[1]!.has(role))
  )
    return unknown('LABOR_ROLE_SCOPE_MISMATCH')
  return {
    status: 'calculated' as const,
    baseline: sums[0]!.toString(),
    actual: sums[1]!.toString(),
    ...laborTimeChange(
      sums[0]!.toString(),
      sums[1]!.toString(),
      before.unit as 'person_minute' | 'person_hour',
      null,
    ),
  }
}
function evaluateDecisionFollowupCore(input: DecisionFollowupComparisonInput) {
  assertActualBasis(input.basis)
  for (const id of [
    input.originalPlan.evaluationRunId,
    input.originalPlan.caseRevisionId,
    input.originalPlan.alternativeRevisionId,
    input.execution.planRevisionId,
    ...input.basis.definitionRevisionIds,
  ])
    assertEnterpriseUuid(id)
  if (
    !input.basis.populationId.trim() ||
    !input.basis.cohortId.trim() ||
    !/^[a-f0-9]{64}$/.test(input.originalPlan.fingerprint)
  )
    throw new InvalidInputError('basis', '고정 평가와 동일 모집단·cohort가 필요합니다.')
  assertDecisionExecutionObservation(input.execution.observation)
  assertSameEnterpriseScope(input.basis, input.execution.observation)
  if (input.execution.observation.serviceId !== input.basis.serviceId)
    throw new InvalidInputError('execution', '실행 증거는 같은 업무여야 합니다.')
  assertEnterpriseTimestamp(input.execution.plannedStart, 'plannedStart')
  if (input.actualCostObservedAt !== null)
    assertEnterpriseTimestamp(input.actualCostObservedAt, 'actualCostObservedAt')
  let blocked: string | null = null,
    appliedRatio: string | null = null
  const restrictions: string[] = [],
    coverage = input.execution.coverage
  if (!coverage) blocked = 'APPLICATION_COVERAGE_UNFIXED'
  else {
    assertEnterpriseTimestamp(coverage.actualAppliedAt, 'actualAppliedAt')
    assertEnterpriseUuid(coverage.sourceRevisionId)
    const applied = parseEnterpriseDecimal(coverage.appliedCount),
      target = parseEnterpriseDecimal(coverage.targetCount)
    if (
      !/^[0-9]+$/.test(coverage.appliedCount) ||
      !/^[0-9]+$/.test(coverage.targetCount) ||
      applied.compare(target) > 0 ||
      !/^[a-f0-9]{64}$/.test(coverage.sourceHash)
    )
      throw new InvalidInputError('coverage', '고정 근거의 적용 수와 대상 수가 필요합니다.')
    if (!target.isPositive()) blocked = 'NON_POSITIVE_APPLICATION_TARGET'
    else appliedRatio = applied.dividedBy(target).toString()
    if (
      coverage.populationId !== input.basis.populationId ||
      coverage.cohortId !== input.basis.cohortId
    )
      blocked = 'APPLICATION_COHORT_MISMATCH'
    if (
      !['partial', 'applied'].includes(input.execution.observation.outcome) ||
      !applied.isPositive()
    )
      blocked = 'EXECUTION_NOT_APPLIED'
    if (Date.parse(coverage.actualAppliedAt) > Date.parse(input.execution.observation.occurredAt))
      throw new InvalidInputError(
        'actualAppliedAt',
        '적용 시각은 증거의 발생 시각보다 늦을 수 없습니다.',
      )
    if (Date.parse(input.basis.period.start) < Date.parse(coverage.actualAppliedAt))
      blocked = 'COMPARISON_PRECEDES_APPLICATION'
    if (Date.parse(coverage.actualAppliedAt) > Date.parse(input.execution.plannedStart))
      restrictions.push('EXECUTION_DELAYED')
    if (applied.compare(target) < 0) restrictions.push('PARTIAL_APPLICATION')
  }
  if (input.execution.rollbackAt !== null) {
    assertEnterpriseTimestamp(input.execution.rollbackAt, 'rollbackAt')
    if (Date.parse(input.basis.period.end) > Date.parse(input.execution.rollbackAt))
      blocked = 'COMPARISON_CROSSES_ROLLBACK'
  }
  if (blocked) restrictions.push(blocked)
  if (input.originalPlan.cost) {
    assertActualBasis(input.originalPlan.cost)
    assertSameEnterpriseScope(input.basis, input.originalPlan.cost)
  }
  const cost = blocked
    ? unknown(blocked)
    : !input.adjustedPlanCost
      ? unknown('ADJUSTED_PLAN_COST_MISSING')
      : !sameActualBasis(input.basis, input.adjustedPlanCost)
        ? unknown('COMPARISON_SCOPE_MISMATCH')
        : compareActualCost(input.adjustedPlanCost, input.actualCosts)
  const outcomes = outcome(input, blocked),
    laborResult = labor(input, blocked)
  const expected = input.actualOutcome?.dataset.cohort.expectedPopulationCount
  const denominatorMismatch =
    input.adjustedOutcome?.dataset.cohort.expectedPopulationCount !== expected ||
    [input.adjustedOutcome, input.actualOutcome].some(
      (value) =>
        value?.dataset.measurementKind === 'quality' &&
        value.dataset.records.some(
          (row) => row.kind === 'quality' && row.populationCount !== expected,
        ),
    )
  const quality: DecisionFollowupQuality =
    outcomes.status !== 'calculated'
      ? outcomes
      : outcomes.measurementKind !== 'joint_quality_slo'
        ? unknown('JOINT_QUALITY_OUTCOME_REQUIRED')
        : expected === null ||
            expected === undefined ||
            !parseEnterpriseDecimal(expected).isPositive()
          ? unknown('POPULATION_COUNT_UNKNOWN')
          : denominatorMismatch
            ? unknown('QUALITY_DENOMINATOR_MISMATCH')
            : {
                status: 'calculated' as const,
                planned: parseEnterpriseDecimal(outcomes.planned)
                  .dividedBy(parseEnterpriseDecimal(expected))
                  .toString(),
                actual: parseEnterpriseDecimal(outcomes.actual)
                  .dividedBy(parseEnterpriseDecimal(expected))
                  .toString(),
                unit: 'ratio' as const,
                denominator: expected,
                denominatorBasis: 'expected_population',
              }
  return {
    policyVersion: 'decision-followup-comparison/1' as const,
    basis: input.basis,
    originalPlan: input.originalPlan,
    execution: { ...input.execution, appliedRatio },
    cost,
    outcome: outcomes,
    quality,
    labor: laborResult,
    restrictionCodes: restrictions,
    syntheticDependency: input.syntheticDependency || input.basis.dataMode === 'demo',
    claimEligibility: {
      causalEffect: false as const,
      realizedSavings: false as const,
      financeConfirmed: false as const,
    },
  }
}
export function evaluateDecisionFollowupComparison(
  input: DecisionFollowupComparisonInput,
): ReturnType<typeof evaluateDecisionFollowupCore> & {
  readonly redeployment?: DecisionFollowupRedeploymentProjection
} {
  const result = evaluateDecisionFollowupCore(input)
  return {
    ...result,
    redeployment: projectDecisionFollowupRedeployment({
      basis: input.basis,
      source: input.redeployment ?? null,
      actualLabor: input.actualLabor?.dataset ?? null,
      releasedLabor:
        result.labor.status === 'calculated'
          ? { saved: result.labor.saved, unit: result.labor.unit }
          : null,
    }),
  }
}
