import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseScope,
  type EnterprisePeriod,
} from '@/domain/enterprise/context'
import { assertEnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import {
  assertOutcomeDefinitionRevision,
  type OutcomeDefinitionRevision,
} from '@/domain/enterprise/outcome-definition'
import {
  assertWorkloadRequirementRevision,
  type WorkloadRequirementRevision,
} from '@/domain/enterprise/workload-requirement'
import type { DecisionServiceInputEntry } from './dtos/decision-service-inputs'
import type {
  DecisionServiceQualityBinding,
  DecisionServiceQualityDto,
} from './dtos/decision-service-quality'

export interface DecisionServiceQualityInput {
  readonly scope: EnterpriseScope
  readonly baselineAlternativeRevisionId: string
  readonly fixedDefinitionRevisionId: string | null
  readonly fixedRequirementRevisionId: string | null
  readonly binding: DecisionServiceQualityBinding | null
  readonly bindingUnavailableReason?:
    | 'QUALITY_POLICY_WITHDRAWN'
    | 'QUALITY_POLICY_SCOPE_MISMATCH'
    | 'OUTCOME_NOT_FIXED'
    | 'OUTCOME_SOURCE_AMBIGUOUS'
  readonly definition: OutcomeDefinitionRevision | null
  readonly requirement: WorkloadRequirementRevision | null
  readonly service: { readonly id: string; readonly revisionId: string }
  readonly period: EnterprisePeriod
  readonly entries: readonly DecisionServiceInputEntry[]
  readonly inputSnapshotHash: string | null
}

/** 고정 원천의 실제 공동 통과 건수만 사용합니다. 주변 통과율을 곱하지 않습니다. */
export function deriveDecisionServiceQuality(
  input: DecisionServiceQualityInput,
): DecisionServiceQualityDto {
  const definition = input.definition
  const period = input.period
  const manifest: DecisionServiceQualityDto['manifest'] = {
    policyVersion: 'decision-service-quality/1',
    binding: input.binding,
    serviceId: input.service.id,
    serviceRevisionId: input.service.revisionId,
    period,
    inputSnapshotHash: input.inputSnapshotHash,
    facts: input.entries.flatMap((entry) =>
      entry.fact?.kind === 'outcome' && entry.capturedId
        ? [
            {
              id: entry.capturedId,
              sourceId: entry.fact.sourceId,
              sourceRecordKey: entry.fact.sourceRecordKey,
              sourceRevision: entry.fact.sourceRevision,
              payloadHash: entry.fact.payloadHash,
            },
          ]
        : [],
    ),
  }
  const unknown = (reason: string): DecisionServiceQualityDto => ({
    alternativeRevisionId: input.baselineAlternativeRevisionId,
    status: 'unknown',
    value: null,
    metric: 'joint_quality_slo_pass_rate',
    scope: 'measured_subset',
    reasonCodes: [reason],
    syntheticDependency: input.entries.some((e) => e.syntheticDependency),
    confidence: 'unknown',
    counts: null,
    sampleMethod: null,
    populationOutcome: 'not_derived',
    constraintAssessment: 'not_derived',
    manifest,
  })
  if (!input.fixedDefinitionRevisionId || !input.fixedRequirementRevisionId)
    return unknown('DEFINITION_NOT_FIXED')
  if (input.bindingUnavailableReason) return unknown(input.bindingUnavailableReason)
  if (!input.binding) return unknown('QUALITY_POLICY_NOT_REGISTERED')
  if (
    !definition ||
    !input.requirement ||
    definition.id !== input.binding.definitionRevisionId ||
    input.requirement.id !== input.binding.requirementRevisionId ||
    definition.id !== input.fixedDefinitionRevisionId ||
    input.requirement.id !== input.fixedRequirementRevisionId
  )
    return unknown('DEFINITION_BINDING_MISMATCH')
  assertSameEnterpriseScope(input.scope, definition)
  assertSameEnterpriseScope(input.scope, input.requirement)
  assertOutcomeDefinitionRevision(definition)
  assertWorkloadRequirementRevision(input.requirement, definition)
  if (
    definition.serviceId !== input.service.id ||
    definition.status !== 'complete' ||
    input.requirement.status !== 'complete' ||
    definition.outcomeKind !== 'joint_quality_slo'
  )
    return unknown('DEFINITION_INCOMPLETE')
  const outcomes = input.entries.filter(
    (e) => e.kinds.includes('outcome') || e.fact?.kind === 'outcome',
  )
  if (outcomes.length !== 1)
    return unknown(outcomes.length ? 'OVERLAPPING_OUTCOME_SOURCES' : 'OUTCOME_NOT_FIXED')
  const entry = outcomes[0]!,
    fact = entry.fact
  if (!fact || fact.kind !== 'outcome') return unknown('OUTCOME_NOT_FIXED')
  assertSameEnterpriseScope(input.scope, fact)
  const allocation = entry.allocation
  if (
    entry.state !== 'current' ||
    // 원천의 부분 측정 표시는 유지하고, 알려진 관측 분모까지 막지는 않습니다.
    entry.issues.some((issue) => issue !== 'PARTIAL_FACT') ||
    entry.lineage.issues.length ||
    entry.lineage.missingParents.length ||
    !entry.capturedId ||
    !entry.mapping ||
    fact.operation === 'cancel' ||
    allocation?.status !== 'mapped' ||
    allocation.mappingRevisionId !== entry.mapping.id ||
    allocation.mappingHash !== entry.mapping.payloadHash ||
    allocation.source.sourceId !== fact.sourceId ||
    allocation.source.sourceRecordKey !== fact.sourceRecordKey ||
    allocation.source.sourceRevision !== fact.sourceRevision ||
    allocation.source.payloadHash !== fact.payloadHash ||
    allocation.allocations.length !== 1 ||
    allocation.allocations[0]!.serviceId !== input.service.id ||
    allocation.allocations[0]!.serviceRevisionId !== input.service.revisionId ||
    !parseEnterpriseDecimal(allocation.allocations[0]!.share, 'share').equals(
      parseEnterpriseDecimal('1', 'share'),
    )
  )
    return unknown('OUTCOME_SCOPE_UNRESOLVED')
  const payload = fact.data
  const requiredFields = new Set([
    'definitionKey',
    'populationId',
    'populationCount',
    'eligibleCount',
    'missingCount',
    'completedCount',
    'jointPassedCount',
  ])
  if (fact.missingFields.some((field) => requiredFields.has(field.split('.').at(-1)!)))
    return unknown('MEASUREMENT_FIELDS_UNCONFIRMED')
  if (
    payload.definitionKey !== input.binding.definitionKey ||
    payload.populationId !== definition.populationId ||
    !sameEnterprisePeriod(fact.effectivePeriod, definition.period) ||
    !sameEnterprisePeriod(input.period, definition.period)
  )
    return unknown('OUTCOME_DEFINITION_MISMATCH')
  if (fact.sourceKind !== 'telemetry' && fact.sourceKind !== 'synthetic_fixture')
    return unknown('CUSTOMER_QUALITY_SOURCE_UNAVAILABLE')
  assertEnterpriseMeasurement({
    ...payload,
    kind: 'quality',
    evaluationStage: 'joint_quality_slo',
    sourceRecordKey: fact.sourceRecordKey,
    serviceId: input.service.id,
    definitionRevisionId: definition.id,
    period: definition.period,
    occurredAt: fact.eventTime,
  })
  const population = parseEnterpriseDecimal(payload.populationCount, 'populationCount')
  const completed = parseEnterpriseDecimal(payload.completedCount, 'completedCount')
  if (
    !/^[0-9]+$/.test(payload.completedCount) ||
    completed.isNegative() ||
    completed.compare(population) > 0
  )
    return unknown('COMPLETION_COUNT_INVALID')
  if (payload.jointBasis !== 'direct_joint' || payload.jointPassedCount === null)
    return unknown('JOINT_NOT_OBSERVED')
  const evaluated = parseEnterpriseDecimal(payload.eligibleCount, 'eligibleCount').minus(
    parseEnterpriseDecimal(payload.missingCount, 'missingCount'),
  )
  if (evaluated.isZero()) return unknown('DENOMINATOR_UNAVAILABLE')
  const synthetic =
    input.scope.dataMode === 'demo' ||
    fact.sourceKind === 'synthetic_fixture' ||
    entry.syntheticDependency ||
    fact.syntheticDependency ||
    payload.sampleMethod === 'synthetic_sample'
  return {
    ...unknown(''),
    status: 'calculated',
    value: parseEnterpriseDecimal(payload.jointPassedCount, 'jointPassedCount')
      .dividedBy(evaluated)
      .toString(),
    reasonCodes: [
      ...(payload.sampleMethod !== 'full_population' || !population.equals(evaluated)
        ? ['SAMPLE_SCOPE_ONLY']
        : []),
      ...(payload.missingCount !== '0' || fact.completeness === 'partial'
        ? ['PARTIAL_MEASUREMENT']
        : []),
      ...(synthetic ? ['SYNTHETIC_DEPENDENCY'] : []),
    ],
    confidence: synthetic ? 'assumed' : 'observed',
    syntheticDependency: synthetic,
    sampleMethod: payload.sampleMethod,
    counts: {
      population: payload.populationCount,
      eligible: payload.eligibleCount,
      missing: payload.missingCount,
      completed: payload.completedCount,
      evaluated: evaluated.toString(),
      jointPassed: payload.jointPassedCount,
    },
  }
}
