import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { evaluateDecisionCase } from '@/domain/enterprise/decision-evaluation'
import {
  assertSameEnterpriseScope,
  assertEnterpriseEvidenceRef,
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
} from '@/domain/enterprise/context'
import { assertEnterpriseText } from '@/domain/enterprise/business-service'
import { sameEnterprisePeriod, type AlternativeRevision } from '@/domain/enterprise/alternative'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import {
  assessWorkloadCandidate,
  type WorkloadEligibilityCheck,
} from '@/domain/enterprise/workload-requirement'
import { assertWorkloadHash } from '@/domain/enterprise/workload-result-binding'
import { rankByCost, calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import {
  evaluateSupplyChainCapacity,
  type SupplyChainScenarioCapacity,
} from '@/domain/enterprise/supply-chain-capacity'
import type { SupplyChainContractCashResult } from '@/domain/enterprise/supply-chain-contract-cash'
import type { evaluateSupplyChainObservationCosts } from '@/domain/enterprise/token-supply-chain-cost'
import type { RegisteredWorkloadResultPacket } from './registered-workload-result'
import { enterpriseCostToDto } from './mappers/alternative'
import type {
  SupplyChainComparisonDto,
  SupplyChainPublicEvidenceValue,
} from './dtos/supply-chain-comparison'

export interface SupplyChainComparisonInput {
  readonly contractVersion: string
  readonly caseRevision: DecisionCaseRevision
  readonly alternatives: readonly AlternativeRevision[]
  readonly evidence: readonly {
    readonly alternativeRevisionId: string
    readonly checks: readonly WorkloadEligibilityCheck[]
  }[]
  readonly publicEvidence: readonly SupplyChainPublicEvidenceValue[]
  readonly observationCosts: readonly {
    readonly alternativeRevisionId: string
    readonly value: ReturnType<typeof evaluateSupplyChainObservationCosts>
  }[]
  readonly registeredResults: readonly {
    readonly alternativeRevisionId: string
    readonly packet: RegisteredWorkloadResultPacket
  }[]
  readonly capacity: readonly SupplyChainScenarioCapacity[] | null
  readonly contractCash: Pick<
    SupplyChainContractCashResult,
    'futureCash' | 'paymentSubsets' | 'allocatedPeriodCostChange' | 'syntheticDependency'
  > | null
}

/** 권한 snapshot에서 해석한 서버 원값입니다. 현재 권리 검사는 조회·명령의 호출자가 수행합니다. */
export async function createSupplyChainComparison(
  hasher: Hasher,
  input: SupplyChainComparisonInput,
): Promise<SupplyChainComparisonDto> {
  if (input.contractVersion !== 'token-supply-chain/1')
    throw new InvalidInputError('contractVersion', '지원하는 공급망 비교 버전이 필요합니다.')
  const result = evaluateDecisionCase(input.caseRevision, input.alternatives)
  const ids = new Set(input.alternatives.map((alternative) => alternative.id))
  const sidecar = <T extends { readonly alternativeRevisionId: string }>(values: readonly T[]) => {
    const keys = new Set<string>()
    if (values.length > 100) throw new PlatformError('MALFORMED_REQUEST')
    for (const value of values) {
      if (!ids.has(value.alternativeRevisionId) || keys.has(value.alternativeRevisionId))
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      keys.add(value.alternativeRevisionId)
    }
    return new Map(values.map((value) => [value.alternativeRevisionId, value]))
  }
  const evidence = sidecar(input.evidence)
  const outcomes = sidecar(input.registeredResults)
  const costs = sidecar(input.observationCosts)
  if (input.publicEvidence.length > 256) throw new PlatformError('MALFORMED_REQUEST')
  const publicIds = new Set<string>()
  for (const value of input.publicEvidence) {
    for (const field of [
      'id',
      'sourceKey',
      'snapshotId',
      'sourceRecordKey',
      'metric',
      'unit',
      'attribution',
    ] as const)
      assertEnterpriseText(value[field], field, field === 'attribution' ? 2000 : 200)
    assertWorkloadHash(value.snapshotHash, 'snapshotHash')
    if (
      publicIds.has(value.id) ||
      value.permittedUses.length > 16 ||
      Object.keys(value.conditions).length > 32
    )
      throw new PlatformError('MALFORMED_REQUEST')
    publicIds.add(value.id)
    for (const raw of [value.value, value.low, value.high])
      if (raw !== null) parseEnterpriseDecimal(raw)
    if (
      (value.low !== null || value.high !== null) &&
      (value.value === null ||
        value.low === null ||
        value.high === null ||
        parseEnterpriseDecimal(value.low).compare(parseEnterpriseDecimal(value.value)) > 0 ||
        parseEnterpriseDecimal(value.high).compare(parseEnterpriseDecimal(value.value)) < 0)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    for (const [key, text] of Object.entries(value.conditions)) {
      assertEnterpriseText(key, 'condition.key', 200)
      assertEnterpriseText(text, 'condition.value', 2000)
    }
    for (const use of value.permittedUses) assertEnterpriseText(use, 'permittedUses', 80)
  }
  const capacity = input.capacity
  if (capacity) {
    const unique = new Set(capacity.map((value) => value.scenarioId))
    if (capacity.length > 16 || unique.size !== capacity.length)
      throw new PlatformError('QUOTA_EXCEEDED')
    for (const scenario of capacity) {
      assertEnterpriseUuid(scenario.scenarioId, 'scenarioId')
      assertEnterpriseEvidenceRef(scenario.sourceRef, input.caseRevision)
      if (
        scenario.sourceRef.scope !== 'organization' ||
        scenario.sourceRef.revisionId !== scenario.scenarioId
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (
        !ids.has(scenario.alternativeRevisionId) ||
        scenario.evaluation.alternatives.length !== 1 ||
        scenario.evaluation.alternatives[0]?.id !== scenario.alternativeRevisionId
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      assertWorkloadHash(scenario.sourceHash, 'sourceHash')
      assertSameEnterpriseScope(input.caseRevision, scenario.evaluation.inputManifest.basis)
      if (
        !sameEnterprisePeriod(
          input.caseRevision.period,
          scenario.evaluation.inputManifest.basis.period,
        ) ||
        input.caseRevision.outcomeDefinitionRevisionId !==
          scenario.evaluation.inputManifest.basis.definitionRevisionId ||
        input.caseRevision.requirementRevisionId !==
          scenario.evaluation.inputManifest.basis.requirementRevisionId ||
        canonicalJson(evaluateSupplyChainCapacity(scenario.evaluation.inputManifest)) !==
          canonicalJson(scenario.evaluation)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  const rows = result.alternativeResults.map((value): SupplyChainComparisonDto['rows'][number] => {
    const alternative = input.alternatives.find((row) => row.id === value.alternativeRevisionId)!
    const packet = outcomes.get(alternative.id)?.packet
    const binding = packet?.binding ?? null
    if (binding) {
      assertSameEnterpriseScope(input.caseRevision, binding)
      if (
        binding.definitionRevisionId !== alternative.outcomeDefinitionRevisionId ||
        binding.requirementRevisionId !== alternative.requirementRevisionId ||
        !sameEnterprisePeriod(binding.period, alternative.period) ||
        !alternative.workloadResultBindings?.some(
          (fixed) => canonicalJson(fixed) === canonicalJson(binding),
        )
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    }
    const providedCosts = costs.get(alternative.id)?.value ?? null
    if (providedCosts) {
      assertSameEnterpriseScope(input.caseRevision, providedCosts.context)
      if (
        !sameEnterprisePeriod(providedCosts.context.period, alternative.period) ||
        (binding &&
          (providedCosts.context.populationId !== binding.populationId ||
            providedCosts.context.cohortId !== binding.target.cohortId ||
            providedCosts.context.configurationKey !== binding.target.configurationKey ||
            providedCosts.context.unit !== binding.unit))
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    }
    if (
      providedCosts &&
      (providedCosts.currency !== alternative.currency ||
        providedCosts.costBasis !== input.caseRevision.costBasis)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const unknown = (
      condition: WorkloadEligibilityCheck['condition'],
    ): WorkloadEligibilityCheck => ({
      condition,
      state: 'unknown',
      basis: 'unknown',
      reason: '같은 업무의 등록 결과와 필수 조건 확인이 필요합니다.',
    })
    const checks = (['quality', 'slo', 'capability', 'policy'] as const).flatMap((condition) => {
      const server =
        evidence.get(alternative.id)?.checks.filter((check) => check.condition === condition) ?? []
      const measured = packet?.checks.filter((check) => check.condition === condition) ?? []
      const selected =
        condition === 'quality' || condition === 'slo'
          ? [...measured, ...server]
          : server.length
            ? server
            : measured
      return selected.length ? selected : [unknown(condition)]
    })
    if (binding?.applicability !== 'direct' || packet?.applicability !== 'direct')
      checks.push(unknown('quality'))
    const assessment = assessWorkloadCandidate(checks)
    const capacityRows =
      capacity
        ?.filter((scenario) => scenario.alternativeRevisionId === alternative.id)
        .map((scenario) => ({
          scenarioId: scenario.scenarioId,
          sourceRef: scenario.sourceRef,
          sourceHash: scenario.sourceHash,
          costs: scenario.costs,
          evaluation: scenario.evaluation.alternatives[0]!,
        })) ?? []
    const scenarioEligible = capacityRows.some((scenario) => scenario.evaluation.executionEligible)
    const scenarioFailed =
      capacityRows.length > 0 &&
      capacityRows.every((scenario) => scenario.evaluation.eligibility === 'excluded')
    const violatedRequiredConstraint = value.constraintResults.some(
      (constraint) => constraint.required && constraint.status === 'violated',
    )
    const unknownRequiredConstraint = value.constraintResults.some(
      (constraint) => constraint.required && constraint.status === 'undetermined',
    )
    const eligibility =
      assessment.status === 'excluded' || scenarioFailed || violatedRequiredConstraint
        ? ('excluded' as const)
        : assessment.status === 'pending_validation' ||
            (capacityRows.length > 0 && !scenarioEligible) ||
            capacityRows.length > 1 ||
            unknownRequiredConstraint
          ? ('pending_validation' as const)
          : ('eligible' as const)
    const counts = packet?.counts ?? null
    const fullPopulation =
      packet?.metadata?.sampleMethod === 'full_population' &&
      packet.metadata.missingCount === '0' &&
      counts?.missing === '0' &&
      packet.metadata.sampleCount === counts.evaluated &&
      !packet.missingConditions.some((condition) =>
        [
          'COHORT_NOT_CLOSED',
          'COHORT_BASIS_NOT_COMPLETE',
          'MEASURED_SUBSET_ONLY',
          'SAMPLE_METADATA_MISMATCH',
          'SAMPLE_SCOPE_UNKNOWN',
        ].includes(condition),
      )
    const unitCost =
      value.claimEligibility.fullTca &&
      value.totalCost.status === 'calculated' &&
      binding?.applicability === 'direct' &&
      packet?.applicability === 'direct' &&
      fullPopulation &&
      counts &&
      parseEnterpriseDecimal(counts.jointPassed).isPositive()
        ? {
            amount: value.totalCost.value.amount
              .dividedBy(parseEnterpriseDecimal(counts.jointPassed))
              .toString(),
            currency: alternative.currency,
            unit: binding.unit,
          }
        : null
    return {
      alternativeRevisionId: alternative.id,
      name: alternative.name,
      cost: enterpriseCostToDto(value.totalCost),
      costCoverage: value.totalCostScope,
      providedCosts,
      quality: packet?.quality ?? null,
      resultBinding: binding,
      counts,
      checks,
      requiredConstraints: value.constraintResults.map((constraint) => ({
        ...constraint,
        kind: input.caseRevision.constraints.find(
          (declared) => declared.id === constraint.constraintId,
        )!.kind,
      })),
      eligibility,
      executionEligible: eligibility === 'eligible',
      unitCost,
      rank: null,
      missingEvidence: [
        ...new Set([
          ...value.completeness.missingFields,
          ...(packet?.missingConditions ?? ['registered_result']).filter(
            (condition) =>
              condition !== 'ENDPOINT_POLICY_NOT_CHECKED' ||
              !checks
                .filter((check) => check.condition === 'policy')
                .every((check) => check.state !== 'unknown' && check.basis !== 'unknown'),
          ),
          ...(capacityRows.length > 1 ? ['SUPPLY_SCENARIO_SELECTION_AMBIGUOUS'] : []),
          ...checks
            .filter((check) => check.state === 'unknown' || check.basis === 'unknown')
            .map((check) => check.condition),
        ]),
      ].sort(),
      capacity: capacityRows,
    }
  })
  const ranking = rankByCost(
    rows.flatMap((row) =>
      row.executionEligible && row.unitCost !== null
        ? [
            {
              key: row.alternativeRevisionId,
              cost: calculatedCost(
                Money.of(parseEnterpriseDecimal(row.unitCost.amount), row.unitCost.currency),
              ),
            },
          ]
        : [],
    ),
  )
  const rankedRows = rows.map((row) => ({
    ...row,
    rank: ranking.ranked.find((rank) => rank.key === row.alternativeRevisionId)?.rank ?? null,
  }))
  const sourceManifest: SupplyChainComparisonDto['sourceManifest'] = {
    caseRevisionId: input.caseRevision.id,
    casePayloadHash: input.caseRevision.payloadHash,
    alternatives: input.alternatives.map((alternative) => ({
      id: alternative.id,
      payloadHash: alternative.payloadHash,
    })),
    publicEvidence: input.publicEvidence,
    resultBindings: input.registeredResults.map((row) => ({
      alternativeRevisionId: row.alternativeRevisionId,
      binding: row.packet.binding,
    })),
    observationSources: input.observationCosts.map((row) => ({
      alternativeRevisionId: row.alternativeRevisionId,
      sourceRefs: row.value.sourceRefs,
    })),
    capacity,
  }
  const cash = input.contractCash
  const document: Omit<SupplyChainComparisonDto, 'projectionHash'> = {
    format: 'ai-cost-dashboard/token-supply-chain-comparison',
    version: 1,
    engineVersion: 'token-supply-chain/1',
    context: {
      organizationId: input.caseRevision.organizationId,
      dataMode: input.caseRevision.dataMode,
      caseId: input.caseRevision.entityId,
      caseRevisionId: input.caseRevision.id,
      period: input.caseRevision.period,
      currency: input.caseRevision.currency,
      costBasis: input.caseRevision.costBasis,
    },
    sourceManifest,
    sourceManifestHash: await hasher.sha256Hex(canonicalJson(sourceManifest)),
    availability: rankedRows.every((row) => row.missingEvidence.length === 0) ? 'ready' : 'partial',
    syntheticDependency:
      result.syntheticDependency ||
      input.registeredResults.some((row) => row.packet.provenance.syntheticDependency) ||
      input.observationCosts.some((row) => row.value.syntheticDependency) ||
      cash?.syntheticDependency === true,
    selectionRecommended: false,
    requiresCurrentAccessCheck: true,
    publicEvidence: input.publicEvidence,
    rows: rankedRows,
    capacity,
    contractCash: cash
      ? {
          futureCash: {
            keep: enterpriseCostToDto(cash.futureCash.keep),
            change: enterpriseCostToDto(cash.futureCash.change),
            incrementalOutflow: enterpriseCostToDto(cash.futureCash.incrementalOutflow),
            cashSavings: enterpriseCostToDto(cash.futureCash.cashSavings),
          },
          paymentSubsets: {
            initial: enterpriseCostToDto(cash.paymentSubsets.initial),
            transition: enterpriseCostToDto(cash.paymentSubsets.transition),
            dual_operation: enterpriseCostToDto(cash.paymentSubsets.dual_operation),
          },
          allocatedPeriodCostChange: cash.allocatedPeriodCostChange
            ? enterpriseCostToDto(cash.allocatedPeriodCostChange)
            : null,
          syntheticDependency: cash.syntheticDependency,
          realizedSavings: false,
        }
      : null,
    actions: { freezeForReview: true, selectionRequiresCurrentRecheck: true },
  }
  const projectionHash = await hasher.sha256Hex(canonicalJson(document))
  return JSON.parse(JSON.stringify({ ...document, projectionHash })) as SupplyChainComparisonDto
}
