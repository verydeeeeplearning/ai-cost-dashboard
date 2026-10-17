import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  LOSS_DIMENSIONS,
  sizeProvisionedCapacity,
  type LossDimension,
} from '@/domain/goodput/throughput'
import {
  evaluateTailLatency,
  type TailLatencyEvaluation,
  type TailLatencyLimits,
  type TailLatencyRow,
} from '@/domain/goodput/tail-latency'
import { fraction, integer, nonNegative, text } from '@/domain/goodput/validation'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseEvidenceRef,
} from './context'
import { sameEnterprisePeriod } from './alternative'
import type { DecisionFactObservationContext } from './decision-fact-observation'
import { assessWorkloadCandidate, type WorkloadEligibilityCheck } from './workload-requirement'
import { assertWorkloadHash, type WorkloadResultBinding } from './workload-result-binding'
import type { evaluateSupplyChainObservationCosts } from './token-supply-chain-cost'

export interface SupplyChainCapacityBasis extends DecisionFactObservationContext {
  readonly definitionRevisionId: string
  readonly definitionHash: string
  readonly requirementRevisionId: string
  readonly requirementHash: string
  readonly resultBinding: Pick<
    WorkloadResultBinding,
    'result' | 'metadataHash' | 'targetHash' | 'applicability'
  >
  readonly modelKey: string
  readonly engineKey: string
  readonly precisionKey: string
  readonly inputTokens: number
  readonly outputTokens: number
  readonly concurrency: number
}
export interface SupplyChainRegisteredGoodput {
  readonly basis: SupplyChainCapacityBasis
  readonly evidenceRef: EnterpriseEvidenceRef
  readonly quantity: string | null
  readonly exactQuantity?: { readonly numerator: string; readonly denominator: string }
  readonly representation: 'per_replica_hour' | 'per_replica_period' | 'observed_total'
  readonly jointBasis: 'direct_joint' | 'marginal_only' | 'unknown'
  readonly includedLossDimensions: readonly LossDimension[]
  readonly additionalLosses: readonly {
    readonly value: string
    readonly dimensions: readonly LossDimension[]
  }[]
}
export interface SupplyChainGpuCapacity {
  readonly goodput: SupplyChainRegisteredGoodput
  readonly physicalChipsPerReplica: number | null
  readonly topologyEvidenceRef: EnterpriseEvidenceRef
  readonly physicalChipIds?: readonly string[]
  readonly migSlices?: readonly {
    readonly physicalChipId: string
    readonly sliceId: string
    readonly profileKey: string
  }[]
  readonly migSliceCount?: number
  readonly recipeFits: boolean | null
  readonly rentalChipBundle: number
  readonly minimumCommittedChips: number
  readonly minimumRentalHours: string
  readonly allocatedPhysicalChips: number | null
  readonly allocationEvidenceRef: EnterpriseEvidenceRef | null
  readonly allocationContext: DecisionFactObservationContext | null
}
export interface SupplyChainDeadlineObservation {
  readonly basis: SupplyChainCapacityBasis
  readonly evidenceRef: EnterpriseEvidenceRef
  readonly statistic: 'p95' | 'p99' | 'maximum' | 'mean' | 'median'
  readonly valueMs: string | null
  readonly coverage: 'complete_lifecycle' | 'next_attempt_only' | 'unknown'
}
export interface DeclaredSupplyChainAlternative {
  readonly id: string
  readonly mode: 'realtime' | 'batch' | 'flex' | 'reserve' | 'fallback'
  readonly checks: readonly WorkloadEligibilityCheck[]
  readonly capacity: SupplyChainGpuCapacity | null
  readonly deadline: SupplyChainDeadlineObservation | null
  readonly technicalTail: {
    readonly basis: SupplyChainCapacityBasis
    readonly row: TailLatencyRow
    readonly limits: TailLatencyLimits
  } | null
  readonly failureDomainKeys: readonly string[]
  readonly reserveFailureDomainKeys: readonly string[]
}
export interface SupplyChainCapacityInput {
  readonly basis: SupplyChainCapacityBasis
  readonly demand: string
  readonly hours: string
  readonly deadlineRequirement: {
    readonly statistic: 'p95' | 'p99' | 'maximum'
    readonly limitMs: string
  } | null
  readonly alternatives: readonly DeclaredSupplyChainAlternative[]
}

export interface SupplyChainCapacityEvaluation {
  readonly requiresCurrentAccessCheck: true
  readonly inputManifest: SupplyChainCapacityInput
  readonly alternatives: readonly {
    readonly id: string
    readonly mode: DeclaredSupplyChainAlternative['mode']
    readonly eligibility: 'eligible' | 'excluded' | 'pending_validation'
    readonly executionEligible: boolean
    readonly sizing: {
      readonly status: 'calculated' | 'unknown' | 'not_applicable'
      readonly reasonCode: string | null
      readonly physicalChipsPerReplica: string | null
      readonly requiredReplicas: string | null
      readonly requiredPhysicalChips: string | null
      readonly provisionedPhysicalChips: string | null
      readonly billableHours: string | null
    }
    readonly allocation: {
      readonly state: 'pass' | 'fail' | 'unknown' | 'not_applicable'
      readonly allocatedPhysicalChips: string | null
      readonly shortfallPhysicalChips: string | null
    }
    readonly deadline: {
      readonly state: 'pass' | 'fail' | 'unknown' | 'not_applicable'
      readonly reasonCode: string
    }
    readonly technicalTail: TailLatencyEvaluation | null
    readonly technicalTailState: 'pass' | 'fail' | 'unknown' | 'not_applicable'
    readonly recovery: {
      readonly independence: 'not_established'
      readonly commonFailureDomains: readonly string[]
    }
  }[]
}

export interface SupplyChainScenarioCapacity {
  readonly scenarioId: string
  readonly alternativeRevisionId: string
  readonly sourceRef: EnterpriseEvidenceRef
  readonly sourceHash: string
  readonly evaluation: SupplyChainCapacityEvaluation
  readonly costs: ReturnType<typeof evaluateSupplyChainObservationCosts> | null
}

export function evaluateSupplyChainCapacity(
  input: SupplyChainCapacityInput,
): SupplyChainCapacityEvaluation {
  assertBasis(input.basis)
  const demand = nonNegative(input.demand, 'demand')
  const hours = nonNegative(input.hours, 'hours')
  const periodHours = Decimal.fromInteger(
    Date.parse(input.basis.period.end) - Date.parse(input.basis.period.start),
  ).dividedBy(Decimal.fromInteger(3600000))
  if (!hours.isPositive() || hours.compare(periodHours) > 0) invalid('hours')
  if (input.deadlineRequirement !== null) {
    if (
      !['p95', 'p99', 'maximum'].includes(input.deadlineRequirement.statistic) ||
      !nonNegative(input.deadlineRequirement.limitMs, 'limitMs').isPositive()
    )
      invalid('deadlineRequirement')
  }
  if (!Array.isArray(input.alternatives) || input.alternatives.length === 0) invalid('alternatives')
  const ids = new Set<string>()
  const alternatives = input.alternatives.map((alternative) => {
    text(alternative.id, 'alternative.id')
    if (
      ids.has(alternative.id) ||
      !['realtime', 'batch', 'flex', 'reserve', 'fallback'].includes(alternative.mode)
    )
      invalid('alternative')
    ids.add(alternative.id)
    const checks = assessWorkloadCandidate(alternative.checks)
    const sizing = sizeCapacity(input, alternative.capacity, demand, hours)
    const allocation = evaluateAllocation(input, alternative.capacity, sizing)
    const deadline = evaluateDeadline(input, alternative.deadline)
    let technicalTail: TailLatencyEvaluation | null = null
    let technicalTailState: Evaluation['technicalTailState'] = 'not_applicable'
    if (alternative.technicalTail !== null) {
      assertBasis(alternative.technicalTail.basis)
      if (
        sameBasis(input.basis, alternative.technicalTail.basis) &&
        directBasis(input.basis) &&
        directBasis(alternative.technicalTail.basis)
      ) {
        technicalTail = evaluateTailLatency(
          alternative.technicalTail.row,
          alternative.technicalTail.limits,
        )
        technicalTailState =
          technicalTail.status === 'satisfied'
            ? 'pass'
            : technicalTail.status === 'violated'
              ? 'fail'
              : 'unknown'
      } else technicalTailState = 'unknown'
    }
    const knownFailure =
      checks.status === 'excluded' ||
      alternative.capacity?.recipeFits === false ||
      allocation.state === 'fail' ||
      deadline.state === 'fail' ||
      technicalTailState === 'fail'
    const unknown =
      checks.status === 'pending_validation' ||
      sizing.status === 'unknown' ||
      allocation.state === 'unknown' ||
      deadline.state === 'unknown' ||
      technicalTailState === 'unknown'
    const eligibility = knownFailure
      ? ('excluded' as const)
      : unknown
        ? ('pending_validation' as const)
        : ('eligible' as const)
    const primaryDomains = domainKeys(alternative.failureDomainKeys)
    const reserveDomains = domainKeys(alternative.reserveFailureDomainKeys)
    return {
      id: alternative.id,
      mode: alternative.mode,
      eligibility,
      executionEligible: eligibility === 'eligible',
      sizing,
      allocation,
      deadline,
      technicalTail,
      technicalTailState,
      // 등록된 공통 기반만 알 수 있습니다. 다른 이름이나 기반 부재는 독립성의 증거가 아닙니다.
      recovery: {
        independence: 'not_established' as const,
        commonFailureDomains: primaryDomains.filter((key) => reserveDomains.includes(key)),
      },
    }
  })
  return { requiresCurrentAccessCheck: true, inputManifest: structuredClone(input), alternatives }
}

type Evaluation = SupplyChainCapacityEvaluation['alternatives'][number]
function invalid(field: string): never {
  throw new InvalidInputError(field, '등록된 동일 기준과 명시한 공급 조건이 필요합니다.')
}
function assertBasis(basis: SupplyChainCapacityBasis) {
  assertObservationContext(basis)
  for (const field of ['modelKey', 'engineKey', 'precisionKey'] as const) text(basis[field], field)
  for (const field of ['definitionRevisionId', 'requirementRevisionId'] as const)
    assertEnterpriseUuid(basis[field], field)
  for (const field of ['definitionHash', 'requirementHash'] as const)
    assertWorkloadHash(basis[field], field)
  integer(basis.inputTokens, 'inputTokens')
  integer(basis.outputTokens, 'outputTokens')
  integer(basis.concurrency, 'concurrency', 1)
  const binding = basis.resultBinding
  if (
    !['dataset', 'fact', 'evidence'].includes(binding.result.kind) ||
    !['direct', 'related', 'incompatible', 'unknown'].includes(binding.applicability)
  )
    invalid('resultBinding')
  assertEnterpriseUuid(binding.result.revisionId, 'result.revisionId')
  assertWorkloadHash(binding.result.payloadHash, 'result.payloadHash')
  assertWorkloadHash(binding.targetHash, 'targetHash')
  if (binding.metadataHash !== null) assertWorkloadHash(binding.metadataHash, 'metadataHash')
}
function assertObservationContext(context: DecisionFactObservationContext) {
  assertEnterpriseScope(context)
  assertEnterprisePeriod(context.period)
  for (const field of [
    'serviceKey',
    'populationId',
    'cohortId',
    'configurationKey',
    'definitionKey',
  ] as const)
    text(context[field], field)
  if (!['item', 'request'].includes(context.unit)) invalid('unit')
}
function sameObservationContext(
  expected: DecisionFactObservationContext,
  actual: DecisionFactObservationContext,
) {
  return (
    expected.organizationId.toLowerCase() === actual.organizationId.toLowerCase() &&
    sameEnterprisePeriod(expected.period, actual.period) &&
    (
      [
        'dataMode',
        'serviceKey',
        'populationId',
        'cohortId',
        'configurationKey',
        'definitionKey',
        'unit',
      ] as const
    ).every((field) => expected[field] === actual[field])
  )
}
function directBasis(basis: SupplyChainCapacityBasis) {
  return basis.resultBinding.applicability === 'direct' && basis.resultBinding.metadataHash !== null
}
function sameBasis(expected: SupplyChainCapacityBasis, actual: SupplyChainCapacityBasis) {
  return (
    sameObservationContext(expected, actual) &&
    (
      [
        'definitionHash',
        'requirementHash',
        'modelKey',
        'engineKey',
        'precisionKey',
        'inputTokens',
        'outputTokens',
        'concurrency',
      ] as const
    ).every((field) => expected[field] === actual[field]) &&
    (['definitionRevisionId', 'requirementRevisionId'] as const).every(
      (field) => expected[field].toLowerCase() === actual[field].toLowerCase(),
    ) &&
    expected.resultBinding.result.kind === actual.resultBinding.result.kind &&
    expected.resultBinding.result.revisionId.toLowerCase() ===
      actual.resultBinding.result.revisionId.toLowerCase() &&
    expected.resultBinding.result.payloadHash === actual.resultBinding.result.payloadHash &&
    expected.resultBinding.metadataHash === actual.resultBinding.metadataHash &&
    expected.resultBinding.targetHash === actual.resultBinding.targetHash
  )
}
function domainKeys(values: readonly string[]) {
  if (!Array.isArray(values)) invalid('failureDomainKeys')
  values.forEach((key) => text(key, 'failureDomainKey'))
  return [...new Set(values)]
}
function physicalChips(capacity: SupplyChainGpuCapacity): number | null {
  const count =
    capacity.physicalChipsPerReplica === null
      ? null
      : integer(capacity.physicalChipsPerReplica, 'physicalChipsPerReplica', 1)
  const ids = capacity.physicalChipIds
  const slices = capacity.migSlices ?? []
  if (ids !== undefined && !Array.isArray(ids)) invalid('physicalChipIds')
  if (!Array.isArray(slices)) invalid('migSlices')
  const physicalIds = new Set<string>()
  for (const id of ids ?? []) {
    text(id, 'physicalChipId')
    physicalIds.add(id)
  }
  const sliceKeys = new Set<string>()
  for (const slice of slices) {
    text(slice.physicalChipId, 'physicalChipId')
    text(slice.sliceId, 'sliceId')
    text(slice.profileKey, 'profileKey')
    const key = JSON.stringify([slice.physicalChipId, slice.sliceId])
    if (sliceKeys.has(key) || (ids !== undefined && !physicalIds.has(slice.physicalChipId)))
      invalid('migSlices')
    sliceKeys.add(key)
    if (ids === undefined && count === null) physicalIds.add(slice.physicalChipId)
  }
  if (capacity.migSliceCount !== undefined) integer(capacity.migSliceCount, 'migSliceCount')
  if (ids !== undefined && physicalIds.size > 0 && count !== null && count !== physicalIds.size)
    invalid('physicalChipsPerReplica')
  return count ?? (physicalIds.size > 0 ? physicalIds.size : null)
}
function effectiveQuantity(goodput: SupplyChainRegisteredGoodput, hours: Decimal): Decimal | null {
  if (
    !['per_replica_hour', 'per_replica_period', 'observed_total'].includes(
      goodput.representation,
    ) ||
    !['direct_joint', 'marginal_only', 'unknown'].includes(goodput.jointBasis)
  )
    invalid('goodput')
  const quantity =
    goodput.quantity === null ? null : nonNegative(goodput.quantity, 'goodput.quantity')
  if (!Array.isArray(goodput.includedLossDimensions) || !Array.isArray(goodput.additionalLosses))
    invalid('lossDimensions')
  if (goodput.exactQuantity !== undefined) {
    if (goodput.exactQuantity === null || typeof goodput.exactQuantity !== 'object')
      invalid('goodput.exactQuantity')
    const { numerator, denominator } = goodput.exactQuantity
    if (
      typeof numerator !== 'string' ||
      typeof denominator !== 'string' ||
      !/^(0|[1-9]\d{0,39})$/.test(numerator) ||
      !/^[1-9]\d{0,39}$/.test(denominator) ||
      quantity === null ||
      goodput.representation !== 'per_replica_period' ||
      goodput.additionalLosses.length !== 0 ||
      !Decimal.fromInteger(BigInt(numerator))
        .dividedBy(Decimal.fromInteger(BigInt(denominator)))
        .equals(quantity)
    )
      invalid('goodput.exactQuantity')
  }
  const included = new Set<LossDimension>()
  const add = (dimension: LossDimension) => {
    if (!LOSS_DIMENSIONS.includes(dimension) || included.has(dimension)) invalid('lossDimensions')
    included.add(dimension)
  }
  goodput.includedLossDimensions.forEach(add)
  let factor = Decimal.ONE
  for (const loss of goodput.additionalLosses) {
    if (
      goodput.representation === 'observed_total' ||
      !Array.isArray(loss.dimensions) ||
      loss.dimensions.length === 0
    )
      invalid('additionalLosses')
    // 직접 joint에는 품질과 SLO가 이미 함께 반영됩니다. 주변 손실을 다시 곱하지 않습니다.
    if (
      loss.dimensions.some(
        (dimension: LossDimension) =>
          dimension === 'quality_rejection' || dimension === 'SLO_rejection',
      )
    )
      invalid('additionalLosses')
    loss.dimensions.forEach(add)
    factor = factor.times(fraction(loss.value, 'additionalLoss'))
  }
  if (
    quantity === null ||
    goodput.jointBasis !== 'direct_joint' ||
    goodput.representation === 'observed_total'
  )
    return null
  return (goodput.representation === 'per_replica_hour' ? quantity.times(hours) : quantity).times(
    factor,
  )
}
function emptySizing(
  status: Evaluation['sizing']['status'],
  reasonCode: string | null,
): Evaluation['sizing'] {
  return {
    status,
    reasonCode,
    physicalChipsPerReplica: null,
    requiredReplicas: null,
    requiredPhysicalChips: null,
    provisionedPhysicalChips: null,
    billableHours: null,
  }
}
function sizeCapacity(
  input: SupplyChainCapacityInput,
  capacity: SupplyChainGpuCapacity | null,
  demand: Decimal,
  hours: Decimal,
): Evaluation['sizing'] {
  if (capacity === null) return emptySizing('not_applicable', null)
  const chips = physicalChips(capacity)
  assertEnterpriseEvidenceRef(capacity.topologyEvidenceRef, input.basis)
  assertEnterpriseEvidenceRef(capacity.goodput.evidenceRef, input.basis)
  assertBasis(capacity.goodput.basis)
  const quantity = effectiveQuantity(capacity.goodput, hours)
  integer(capacity.rentalChipBundle, 'rentalChipBundle', 1)
  integer(capacity.minimumCommittedChips, 'minimumCommittedChips')
  const minimumHours = nonNegative(capacity.minimumRentalHours, 'minimumRentalHours')
  if (capacity.recipeFits !== null && typeof capacity.recipeFits !== 'boolean')
    invalid('recipeFits')
  const billableHours = (minimumHours.compare(hours) > 0 ? minimumHours : hours).toString()
  const unknown = (reason: string): Evaluation['sizing'] => ({
    ...emptySizing('unknown', reason),
    physicalChipsPerReplica: chips?.toString() ?? null,
    billableHours,
  })
  if (capacity.recipeFits === false) return unknown('RECIPE_INFEASIBLE')
  if (demand.isPositive() && (capacity.recipeFits === null || chips === null))
    return unknown('RECIPE_CAPACITY_UNCONFIRMED')
  if (
    demand.isPositive() &&
    (!sameBasis(input.basis, capacity.goodput.basis) ||
      !directBasis(input.basis) ||
      !directBasis(capacity.goodput.basis))
  )
    return unknown('REGISTERED_BASIS_UNCONFIRMED')
  if (demand.isPositive() && quantity === null) return unknown('JOINT_REPLICA_CAPACITY_UNCONFIRMED')
  const exact = capacity.goodput.exactQuantity
  if (
    quantity !== null &&
    exact !== undefined &&
    demand.isPositive() &&
    BigInt(exact.numerator) === 0n
  )
    return unknown('ZERO_CAPACITY')
  // 표시용 소수를 역수로 쓰면 정수 복제본이 하나 늘어날 수 있습니다.
  const [whole, part = ''] = demand.toString().split('.')
  const exactNumerator =
    exact === undefined ? 0n : BigInt(whole! + part) * BigInt(exact.denominator)
  const exactDenominator =
    exact === undefined ? 1n : 10n ** BigInt(part.length) * BigInt(exact.numerator)
  const replica =
    quantity !== null && exact !== undefined
      ? {
          status: 'calculated' as const,
          requiredChips: demand.isZero()
            ? 0n
            : (exactNumerator + exactDenominator - 1n) / exactDenominator,
        }
      : sizeProvisionedCapacity({
          demand,
          perChipQuantity: quantity ?? Decimal.ZERO,
          rentalUnit: 1,
        })
  if (replica.status === 'unknown') return unknown(replica.reasonCode)
  const requiredPhysicalChips = replica.requiredChips * BigInt(chips ?? 0)
  const provisioned = sizeProvisionedCapacity({
    demand: Decimal.fromInteger(requiredPhysicalChips),
    perChipQuantity: Decimal.ONE,
    rentalUnit: capacity.rentalChipBundle,
    minimumCommittedChips: capacity.minimumCommittedChips,
  })
  if (provisioned.status === 'unknown') return unknown(provisioned.reasonCode)
  return {
    status: 'calculated',
    reasonCode: null,
    physicalChipsPerReplica: chips?.toString() ?? null,
    requiredReplicas: replica.requiredChips.toString(),
    requiredPhysicalChips: requiredPhysicalChips.toString(),
    provisionedPhysicalChips: provisioned.provisionedChips.toString(),
    billableHours,
  }
}
function evaluateAllocation(
  input: SupplyChainCapacityInput,
  capacity: SupplyChainGpuCapacity | null,
  sizing: Evaluation['sizing'],
): Evaluation['allocation'] {
  if (capacity === null)
    return { state: 'not_applicable', allocatedPhysicalChips: null, shortfallPhysicalChips: null }
  if (capacity.allocatedPhysicalChips !== null)
    integer(capacity.allocatedPhysicalChips, 'allocatedPhysicalChips')
  if (capacity.allocationEvidenceRef !== null)
    assertEnterpriseEvidenceRef(capacity.allocationEvidenceRef, input.basis)
  if (capacity.allocationContext !== null) assertObservationContext(capacity.allocationContext)
  const allocationSource = capacity.allocationEvidenceRef
  if (
    capacity.allocatedPhysicalChips === null ||
    allocationSource === null ||
    allocationSource.scope !== 'organization' ||
    !['organization_invoice', 'telemetry', 'commercial_contract', 'synthetic_fixture'].includes(
      allocationSource.dataType,
    ) ||
    capacity.allocationContext === null ||
    !sameObservationContext(input.basis, capacity.allocationContext)
  )
    return { state: 'unknown', allocatedPhysicalChips: null, shortfallPhysicalChips: null }
  const allocated = BigInt(capacity.allocatedPhysicalChips)
  if (sizing.requiredPhysicalChips === null)
    return {
      state: 'unknown',
      allocatedPhysicalChips: allocated.toString(),
      shortfallPhysicalChips: null,
    }
  const required = BigInt(sizing.requiredPhysicalChips)
  const shortfall = required > allocated ? required - allocated : 0n
  return {
    state: shortfall > 0n ? 'fail' : 'pass',
    allocatedPhysicalChips: allocated.toString(),
    shortfallPhysicalChips: shortfall.toString(),
  }
}
function evaluateDeadline(
  input: SupplyChainCapacityInput,
  observation: SupplyChainDeadlineObservation | null,
): Evaluation['deadline'] {
  if (input.deadlineRequirement === null)
    return { state: 'not_applicable', reasonCode: 'DEADLINE_NOT_DECLARED' }
  if (observation === null) return { state: 'unknown', reasonCode: 'END_TO_END_UNCONFIRMED' }
  assertBasis(observation.basis)
  assertEnterpriseEvidenceRef(observation.evidenceRef, input.basis)
  if (
    !['p95', 'p99', 'maximum', 'mean', 'median'].includes(observation.statistic) ||
    !['complete_lifecycle', 'next_attempt_only', 'unknown'].includes(observation.coverage)
  )
    invalid('deadline')
  const value =
    observation.valueMs === null ? null : nonNegative(observation.valueMs, 'deadline.valueMs')
  if (
    !sameBasis(input.basis, observation.basis) ||
    !directBasis(input.basis) ||
    !directBasis(observation.basis) ||
    observation.coverage !== 'complete_lifecycle' ||
    observation.statistic !== input.deadlineRequirement.statistic ||
    value === null
  )
    return { state: 'unknown', reasonCode: 'END_TO_END_UNCONFIRMED' }
  return value.compare(nonNegative(input.deadlineRequirement.limitMs, 'limitMs')) > 0
    ? { state: 'fail', reasonCode: 'DEADLINE_EXCEEDED' }
    : { state: 'pass', reasonCode: 'DEADLINE_WITHIN_LIMIT' }
}
