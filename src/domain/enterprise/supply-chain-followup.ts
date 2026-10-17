import {
  compareActualCost,
  sameActualBasis,
  type ActualCostObservation,
  type ScopedCost,
} from './actuals-comparison'
import {
  evaluateDecisionFollowupComparison,
  type DecisionFollowupComparisonInput,
} from './decision-followup-comparison'
import type { evaluateSupplyChainObservationCosts } from './token-supply-chain-cost'
import type { DecisionFollowupRedeploymentProjection } from './decision-followup-redeployment'
import {
  assertWorkloadHash,
  assertWorkloadResultBinding,
  assertWorkloadResultMetadata,
  type RegisteredWorkloadResultPacket,
  type WorkloadResultBinding,
} from './workload-result-binding'
import {
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
} from './context'
import { sameEnterprisePeriod } from './alternative'
import { InvalidInputError } from '@/domain/errors/domain-error'

export type SupplyChainFollowupProvidedCosts = ReturnType<
  typeof evaluateSupplyChainObservationCosts
>
export interface SupplyChainAppliedConfiguration {
  readonly observationRevisionId: string
  readonly observationHash: string
  readonly configurationKey: string
  readonly configurationHash: string
  readonly evidenceRevisionId: string
  readonly evidenceHash: string
}
export interface SupplyChainFollowupInput {
  readonly followup: DecisionFollowupComparisonInput
  readonly expected: {
    readonly result: RegisteredWorkloadResultPacket | null
    readonly providedCosts: SupplyChainFollowupProvidedCosts | null
  }
  readonly actualResult: RegisteredWorkloadResultPacket | null
  readonly actualProvidedCosts: SupplyChainFollowupProvidedCosts | null
  readonly currentResultRestrictions?: readonly string[]
  readonly currentLaborRestrictions?: readonly string[]
  readonly applicationRestrictions?: readonly string[]
  readonly appliedConfiguration: SupplyChainAppliedConfiguration | null
  readonly billing: {
    readonly closed: boolean | null
    readonly allPaidAttemptsConfirmed: boolean | null
    readonly observedAt: string | null
  }
  /** 공수 가치나 기간 배부액을 현금으로 바꾸지 않습니다. */
  readonly cash: {
    readonly expected: ScopedCost
    readonly actuals: readonly ActualCostObservation[]
  } | null
}
export type SupplyChainFollowupMetric =
  | { readonly status: 'unknown'; readonly reasonCode: string }
  | {
      readonly status: 'calculated'
      readonly expected: string
      readonly actual: string
      readonly delta: string
      readonly unit: string
    }
export interface SupplyChainFollowupProjection {
  readonly format: 'ai-cost-dashboard/token-supply-chain-followup'
  readonly version: 1
  readonly expected: SupplyChainFollowupInput['expected']
  readonly actual: {
    readonly result: SupplyChainFollowupInput['actualResult']
    readonly providedCosts: SupplyChainFollowupInput['actualProvidedCosts']
    readonly billing: SupplyChainFollowupInput['billing']
    readonly appliedConfiguration: SupplyChainFollowupInput['appliedConfiguration']
  }
  readonly application: ReturnType<typeof evaluateDecisionFollowupComparison>['execution'] | null
  readonly periodCost: SupplyChainFollowupMetric
  readonly unitCost: SupplyChainFollowupMetric
  readonly directJoint: SupplyChainFollowupMetric
  readonly actualCounts: RegisteredWorkloadResultPacket['counts']
  readonly labor: ReturnType<typeof evaluateDecisionFollowupComparison>['labor']
  readonly redeployment: DecisionFollowupRedeploymentProjection
  readonly cash: SupplyChainFollowupMetric
  readonly restrictionCodes: readonly string[]
  readonly actualSourceRefs: SupplyChainFollowupProvidedCosts['sourceRefs']
  readonly syntheticDependency: boolean
  readonly requiresCurrentAccessCheck: true
  readonly claimEligibility: {
    readonly causalEffect: false
    readonly realizedSavings: false
    readonly financeConfirmed: false
  }
}

const unknown = (
  reasonCode: string,
): Extract<SupplyChainFollowupMetric, { status: 'unknown' }> => ({ status: 'unknown', reasonCode })
const change = (expected: string, actual: string, unit: string): SupplyChainFollowupMetric => ({
  status: 'calculated',
  expected,
  actual,
  delta: parseEnterpriseDecimal(actual).minus(parseEnterpriseDecimal(expected)).toString(),
  unit,
})
const sameId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

function bindingReason(input: SupplyChainFollowupInput): string | null {
  const before = input.expected.result?.binding,
    after = input.actualResult?.binding
  for (const binding of [before, after])
    if (binding) assertWorkloadResultBinding(binding, input.followup.basis)
  if (!before || !after) return 'RESULT_BINDING_UNFIXED'
  const basis = input.followup.basis
  if (
    [before, after].some(
      (b) =>
        b.applicability !== 'direct' ||
        !sameId(b.serviceId, basis.serviceId) ||
        b.populationId !== basis.populationId ||
        b.target.cohortId !== basis.cohortId ||
        !sameEnterprisePeriod(b.period, basis.period) ||
        !basis.definitionRevisionIds.some((id) => sameId(id, b.definitionRevisionId)),
    ) ||
    !sameEnterprisePeriod(before.period, input.followup.originalPlan.period) ||
    before.unit !== after.unit ||
    !sameId(before.definitionRevisionId, after.definitionRevisionId) ||
    before.definitionHash !== after.definitionHash ||
    !sameId(before.requirementRevisionId, after.requirementRevisionId) ||
    before.requirementHash !== after.requirementHash ||
    Object.keys(before.target).some(
      (key) =>
        before.target[key as keyof typeof before.target] !==
        after.target[key as keyof typeof after.target],
    )
  )
    return 'RESULT_BINDING_MISMATCH'
  return null
}
function appliedReason(input: SupplyChainFollowupInput): string | null {
  const pin = input.appliedConfiguration
  if (!pin) return 'APPLIED_CONFIGURATION_UNFIXED'
  assertEnterpriseUuid(pin.observationRevisionId)
  assertEnterpriseUuid(pin.evidenceRevisionId)
  for (const hash of [pin.observationHash, pin.configurationHash, pin.evidenceHash])
    assertWorkloadHash(hash, 'appliedConfiguration')
  const observation = input.followup.execution.observation
  const target = input.expected.result?.binding?.target
  return !sameId(pin.observationRevisionId, observation.id) ||
    pin.observationHash !== observation.payloadHash ||
    !target ||
    pin.configurationKey !== target.configurationKey ||
    pin.configurationHash !== target.configurationHash
    ? 'APPLIED_CONFIGURATION_MISMATCH'
    : null
}
function billingReason(input: SupplyChainFollowupInput): string | null {
  for (const flag of [input.billing.closed, input.billing.allPaidAttemptsConfirmed])
    if (flag !== null && typeof flag !== 'boolean')
      throw new InvalidInputError(
        'billing',
        '청구 종료와 전체 유료 시도 확인은 true·false·미확인입니다.',
      )
  if (input.billing.closed === false) return 'BILLING_OPEN'
  if (input.billing.closed === null) return 'BILLING_CLOSURE_UNKNOWN'
  if (input.billing.allPaidAttemptsConfirmed === false) return 'PAID_ATTEMPTS_INCOMPLETE'
  if (input.billing.allPaidAttemptsConfirmed === null) return 'PAID_ATTEMPTS_UNKNOWN'
  if (input.billing.observedAt === null) return 'BILLING_OBSERVATION_UNKNOWN'
  assertEnterpriseTimestamp(input.billing.observedAt, 'billing.observedAt')
  return Date.parse(input.billing.observedAt) < Date.parse(input.followup.basis.period.end)
    ? 'BILLING_OBSERVATION_INCOMPLETE'
    : null
}
function costContextMatches(
  value: SupplyChainFollowupProvidedCosts,
  binding: WorkloadResultBinding,
): boolean {
  const context = value.context
  assertSameEnterpriseScope(binding, context)
  return (
    sameEnterprisePeriod(context.period, binding.period) &&
    context.populationId === binding.populationId &&
    context.cohortId === binding.target.cohortId &&
    context.configurationKey === binding.target.configurationKey &&
    context.unit === binding.unit
  )
}
function costReason(input: SupplyChainFollowupInput): string | null {
  const before = input.expected.providedCosts,
    after = input.actualProvidedCosts
  if (!before || !after) return 'PROVIDED_COST_MISSING'
  if (
    !input.expected.result?.binding ||
    !input.actualResult?.binding ||
    !costContextMatches(before, input.expected.result.binding) ||
    !costContextMatches(after, input.actualResult.binding) ||
    before.context.serviceKey !== after.context.serviceKey ||
    before.context.definitionKey !== after.context.definitionKey ||
    before.costScope !== after.costScope ||
    before.currency !== after.currency ||
    before.currency !== input.followup.basis.currency ||
    before.costBasis !== 'period_cost' ||
    after.costBasis !== 'period_cost' ||
    input.followup.basis.recognitionBasis !== 'period_cost'
  )
    return 'PROVIDED_COST_SCOPE_MISMATCH'
  if (
    before.totalCost === null ||
    after.totalCost === null ||
    before.valueStatus !== 'calculated' ||
    after.valueStatus !== 'calculated'
  )
    return 'PROVIDED_COST_INCOMPLETE'
  return null
}
function jointReason(packet: RegisteredWorkloadResultPacket | null): string | null {
  if (
    !packet?.counts ||
    !packet.metadata ||
    packet.applicability !== 'direct' ||
    packet.quality.status !== 'calculated'
  )
    return 'DIRECT_JOINT_UNCONFIRMED'
  assertWorkloadResultMetadata(packet.metadata)
  const { evaluated, jointPassed, missing } = packet.counts
  for (const count of [evaluated, jointPassed, missing])
    if (count !== null && !/^[0-9]{1,200}$/.test(count))
      throw new InvalidInputError(
        'counts',
        '관측 집계 수는 0 이상 정수 또는 명시 미확인이어야 합니다.',
      )
  if (parseEnterpriseDecimal(jointPassed).compare(parseEnterpriseDecimal(evaluated)) > 0)
    throw new InvalidInputError('counts', '직접 joint 수는 평가 수를 넘을 수 없습니다.')
  if (
    packet.metadata.sampleMethod !== 'full_population' ||
    missing !== '0' ||
    packet.metadata.missingCount !== '0' ||
    packet.metadata.sampleCount !== evaluated ||
    packet.missingConditions.some(
      (reason) =>
        ![
          'ENDPOINT_POLICY_NOT_CHECKED',
          'QUALITY_PASS_RATE_CRITERION_UNDECLARED',
          'SLO_PASS_RATE_CRITERION_UNDECLARED',
        ].includes(reason),
    ) ||
    !packet.binding ||
    Object.keys(packet.binding.target).some(
      (key) =>
        packet.binding!.target[key as keyof WorkloadResultBinding['target']] !==
        packet.metadata![key as keyof WorkloadResultBinding['target']],
    )
  )
    return 'DIRECT_JOINT_COVERAGE_INCOMPLETE'
  return null
}

/** 승인·원인 추론 없이 고정 원값과 동등한 적용·관측 근거만 비교합니다. */
export function evaluateSupplyChainFollowup(
  input: SupplyChainFollowupInput,
): SupplyChainFollowupProjection {
  const legacy = evaluateDecisionFollowupComparison(input.followup)
  const laborRestriction = input.applicationRestrictions?.[0] ?? input.currentLaborRestrictions?.[0]
  const binding = bindingReason(input)
  const applied = appliedReason(input)
  const blocked =
    input.applicationRestrictions?.[0] ??
    legacy.restrictionCodes.find(
      (reason) => reason !== 'EXECUTION_DELAYED' && reason !== 'PARTIAL_APPLICATION',
    ) ??
    binding ??
    applied ??
    (legacy.restrictionCodes.includes('PARTIAL_APPLICATION') ? 'PARTIAL_APPLICATION' : null)
  const billing = billingReason(input)
  const costs = costReason(input)
  const costBlock = blocked ?? billing ?? costs
  const expected = input.expected.providedCosts,
    actual = input.actualProvidedCosts
  const periodCost = costBlock
    ? unknown(costBlock)
    : change(expected!.totalCost!, actual!.totalCost!, actual!.currency)
  const jointBlock =
    blocked ??
    input.currentResultRestrictions?.[0] ??
    jointReason(input.expected.result) ??
    jointReason(input.actualResult) ??
    (input.expected.result!.counts!.evaluated !== input.actualResult!.counts!.evaluated
      ? 'DIRECT_JOINT_POPULATION_MISMATCH'
      : null)
  const directJoint = jointBlock
    ? unknown(jointBlock)
    : change(
        input.expected.result!.counts!.jointPassed,
        input.actualResult!.counts!.jointPassed,
        input.actualResult!.binding!.unit,
      )
  const denominatorBlock =
    jointBlock ??
    ((expected?.jointAccepted != null &&
      expected.jointAccepted !== input.expected.result?.counts?.jointPassed) ||
    (actual?.jointAccepted != null &&
      actual.jointAccepted !== input.actualResult?.counts?.jointPassed)
      ? 'DIRECT_JOINT_DENOMINATOR_MISMATCH'
      : null) ??
    ([input.expected.result!.counts!.jointPassed, input.actualResult!.counts!.jointPassed].some(
      (value) => !parseEnterpriseDecimal(value).isPositive(),
    )
      ? 'ZERO_ACCEPTED_DENOMINATOR'
      : null)
  const unitCost =
    costBlock || denominatorBlock
      ? unknown(costBlock ?? denominatorBlock!)
      : change(
          expected!.unitCost ??
            parseEnterpriseDecimal(expected!.totalCost!)
              .dividedBy(parseEnterpriseDecimal(input.expected.result!.counts!.jointPassed))
              .toString(),
          actual!.unitCost ??
            parseEnterpriseDecimal(actual!.totalCost!)
              .dividedBy(parseEnterpriseDecimal(input.actualResult!.counts!.jointPassed))
              .toString(),
          `${actual!.currency}/${input.actualResult!.binding!.unit}`,
        )
  let cash: SupplyChainFollowupMetric = unknown('CASH_OBSERVATION_MISSING')
  if (input.cash) {
    assertSameEnterpriseScope(input.followup.basis, input.cash.expected)
    const scope = {
      ...input.followup.basis,
      recognitionBasis: 'cash' as const,
      scopeKey: input.cash.expected.scopeKey,
    }
    if (blocked || billing) cash = unknown(blocked ?? billing!)
    else if (
      input.cash.expected.recognitionBasis !== 'cash' ||
      !sameActualBasis(scope, input.cash.expected)
    )
      cash = unknown('CASH_BASIS_REQUIRED')
    else {
      const compared = compareActualCost(input.cash.expected, input.cash.actuals)
      cash =
        compared.status === 'unknown'
          ? unknown(compared.reasonCode)
          : change(compared.planned, compared.actual, compared.currency)
    }
  }
  return structuredClone({
    format: 'ai-cost-dashboard/token-supply-chain-followup',
    version: 1,
    expected: input.expected,
    actual: {
      result: input.actualResult,
      providedCosts: input.actualProvidedCosts,
      billing: input.billing,
      appliedConfiguration: input.appliedConfiguration,
    },
    application: legacy.execution,
    periodCost,
    unitCost,
    directJoint,
    actualCounts: input.actualResult?.counts ?? null,
    labor: laborRestriction ? unknown(laborRestriction) : legacy.labor,
    redeployment: laborRestriction
      ? unknown(laborRestriction)
      : (legacy.redeployment ?? unknown('REDEPLOYMENT_PLAN_UNPINNED')),
    cash,
    restrictionCodes: [
      ...new Set(
        [
          ...legacy.restrictionCodes,
          ...(input.applicationRestrictions ?? []),
          ...(input.currentResultRestrictions ?? []),
          ...(input.currentLaborRestrictions ?? []),
          blocked,
          billing,
          costs,
          jointBlock,
          denominatorBlock,
        ].filter((value): value is string => value !== null),
      ),
    ],
    actualSourceRefs: actual?.sourceRefs ?? [],
    syntheticDependency:
      legacy.syntheticDependency ||
      expected?.syntheticDependency === true ||
      actual?.syntheticDependency === true,
    requiresCurrentAccessCheck: true,
    claimEligibility: legacy.claimEligibility,
  } satisfies SupplyChainFollowupProjection)
}

export function projectUnobservedSupplyChainFollowup(
  expected: SupplyChainFollowupInput['expected'],
  syntheticDependency: boolean,
): SupplyChainFollowupProjection {
  const missing = unknown('APPLICATION_OBSERVATION_MISSING')
  return structuredClone({
    format: 'ai-cost-dashboard/token-supply-chain-followup',
    version: 1,
    expected,
    actual: {
      result: null,
      providedCosts: null,
      billing: { closed: null, allPaidAttemptsConfirmed: null, observedAt: null },
      appliedConfiguration: null,
    },
    application: null,
    periodCost: missing,
    unitCost: missing,
    directJoint: missing,
    actualCounts: null,
    labor: missing,
    redeployment: missing,
    cash: missing,
    restrictionCodes: ['APPLICATION_OBSERVATION_MISSING'],
    actualSourceRefs: [],
    syntheticDependency,
    requiresCurrentAccessCheck: true,
    claimEligibility: { causalEffect: false, realizedSavings: false, financeConfirmed: false },
  } satisfies SupplyChainFollowupProjection)
}
