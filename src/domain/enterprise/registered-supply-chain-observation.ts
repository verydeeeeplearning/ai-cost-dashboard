import type {
  DecisionFactObservationContext,
  DecisionFactObservationRef,
} from './decision-fact-observation'
import type { SupplyChainEventRelation } from './token-supply-chain-cost'
import {
  assertWorkloadFixedIdentifier,
  assertWorkloadHash,
  assertWorkloadResultBinding,
  type WorkloadResultBinding,
} from './workload-result-binding'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
} from './context'
import { assertEnterpriseText } from './business-service'
import { assertDecisionFactIdentity } from './decision-fact-lineage'
import { sameEnterprisePeriod } from './alternative'
import { MAX_DECISION_FACT_OBSERVATIONS } from './decision-fact-observation'
import { InvalidInputError } from '@/domain/errors/domain-error'

/** 선택·적용 이후 등록한 원천 capture입니다. 고정 대안이나 예상 문서를 수정하지 않습니다. */
export interface RegisteredSupplyChainObservation {
  readonly format: 'registered-supply-chain-observation'
  readonly version: 1
  readonly context: DecisionFactObservationContext & {
    readonly serviceId: string
    readonly configurationHash: string
    readonly definitionRevisionId: string
    readonly definitionHash: string
    readonly requirementRevisionId: string
    readonly requirementHash: string
  }
  readonly decisionRecordId: string
  readonly executionObservationRevisionId: string
  readonly executionObservationHash: string
  readonly applicationCoverageRevisionId: string | null
  readonly billing: {
    readonly closed: boolean | null
    readonly allPaidAttemptsConfirmed: boolean | null
    readonly observedAt: string | null
  }
  readonly factRefs: readonly DecisionFactObservationRef[]
  readonly registeredResult: WorkloadResultBinding | null
  readonly costPolicy: {
    readonly adjustmentPolicy: 'separate_events' | 'included_in_billed' | 'unknown'
    readonly eventRelations: readonly SupplyChainEventRelation[]
  }
}
export const SUPPLY_CHAIN_OBSERVATION_METHOD = 'registered-supply-chain-observation/1' as const
function object(value: unknown, fields: readonly string[], field: string): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    Object.keys(value).length !== fields.length ||
    Object.keys(value).some((key) => !fields.includes(key))
  )
    throw new InvalidInputError(field, '지원하는 등록 관측 필드만 명시해야 합니다.')
  return value as Record<string, unknown>
}
function ref(value: unknown): asserts value is DecisionFactObservationRef {
  const row = object(
    value,
    ['sourceId', 'sourceRecordKey', 'sourceRevision', 'payloadHash'],
    'factRefs',
  )
  assertDecisionFactIdentity({
    sourceRecordKey: row.sourceRecordKey as string,
    sourceRevision: row.sourceRevision as string,
  })
  assertWorkloadFixedIdentifier(row.sourceId as string, 'sourceId')
  if (/^(latest|current|head)$/i.test(row.sourceRevision as string))
    throw new InvalidInputError('sourceRevision', '고정 원천 개정이 필요합니다.')
  assertWorkloadHash(row.payloadHash as string, 'factRefs.payloadHash')
}
const refKey = (value: DecisionFactObservationRef) =>
  JSON.stringify([value.sourceId, value.sourceRecordKey, value.sourceRevision, value.payloadHash])
export function assertRegisteredSupplyChainObservation(
  value: unknown,
): asserts value is RegisteredSupplyChainObservation {
  const row = object(
    value,
    [
      'format',
      'version',
      'context',
      'decisionRecordId',
      'executionObservationRevisionId',
      'executionObservationHash',
      'applicationCoverageRevisionId',
      'billing',
      'factRefs',
      'registeredResult',
      'costPolicy',
    ],
    'observation',
  )
  if (row.format !== 'registered-supply-chain-observation' || row.version !== 1)
    throw new InvalidInputError('format', '등록 관측 version1 형식이 필요합니다.')
  const context = object(
    row.context,
    [
      'organizationId',
      'dataMode',
      'serviceId',
      'serviceKey',
      'period',
      'populationId',
      'cohortId',
      'configurationKey',
      'configurationHash',
      'definitionKey',
      'definitionRevisionId',
      'definitionHash',
      'requirementRevisionId',
      'requirementHash',
      'unit',
    ],
    'context',
  )
  const typed = context as unknown as RegisteredSupplyChainObservation['context']
  assertEnterpriseScope(typed)
  object(context.period, ['start', 'end', 'timeZone'], 'period')
  assertEnterprisePeriod(typed.period)
  for (const field of ['serviceId', 'definitionRevisionId', 'requirementRevisionId'] as const)
    assertEnterpriseUuid(typed[field], field)
  for (const field of ['configurationHash', 'definitionHash', 'requirementHash'] as const)
    assertWorkloadHash(typed[field], field)
  for (const field of ['serviceKey', 'populationId', 'cohortId', 'definitionKey'] as const)
    assertEnterpriseText(typed[field], field, 512)
  assertWorkloadFixedIdentifier(typed.configurationKey, 'configurationKey')
  if (!['item', 'request'].includes(typed.unit))
    throw new InvalidInputError('unit', '같은 업무의 item 또는 request 단위가 필요합니다.')
  for (const field of ['decisionRecordId', 'executionObservationRevisionId'] as const)
    assertEnterpriseUuid(row[field] as string, field)
  assertWorkloadHash(row.executionObservationHash as string, 'executionObservationHash')
  if (row.applicationCoverageRevisionId !== null)
    assertEnterpriseUuid(
      row.applicationCoverageRevisionId as string,
      'applicationCoverageRevisionId',
    )
  const billing = object(
    row.billing,
    ['closed', 'allPaidAttemptsConfirmed', 'observedAt'],
    'billing',
  )
  for (const field of ['closed', 'allPaidAttemptsConfirmed'] as const)
    if (billing[field] !== null && typeof billing[field] !== 'boolean')
      throw new InvalidInputError(field, '확인 여부는 true·false·미확인입니다.')
  if (billing.observedAt !== null)
    assertEnterpriseTimestamp(billing.observedAt as string, 'observedAt')
  if (!Array.isArray(row.factRefs) || row.factRefs.length > MAX_DECISION_FACT_OBSERVATIONS)
    throw new InvalidInputError('factRefs', '한정된 기존 fact 참조만 등록합니다.')
  const refs = new Set<string>()
  for (const value of row.factRefs) {
    ref(value)
    const key = refKey(value)
    if (refs.has(key))
      throw new InvalidInputError('factRefs', '같은 고정 원천 참조는 한 번만 등록합니다.')
    refs.add(key)
  }
  const policy = object(row.costPolicy, ['adjustmentPolicy', 'eventRelations'], 'costPolicy')
  if (
    !['separate_events', 'included_in_billed', 'unknown'].includes(
      policy.adjustmentPolicy as string,
    ) ||
    !Array.isArray(policy.eventRelations) ||
    policy.eventRelations.length > 128
  )
    throw new InvalidInputError(
      'costPolicy',
      'credit·중복 경제 사건의 명시 대사 정책이 필요합니다.',
    )
  for (const value of policy.eventRelations) {
    const relation = object(value, ['refs', 'relation'], 'eventRelations')
    if (
      !['same_event', 'different_event', 'unresolved'].includes(relation.relation as string) ||
      !Array.isArray(relation.refs) ||
      relation.refs.length < 2 ||
      relation.refs.length > 256
    )
      throw new InvalidInputError(
        'eventRelations',
        '한정된 고정 참조의 경제 사건 관계가 필요합니다.',
      )
    for (const value of relation.refs) {
      ref(value)
      if (!refs.has(refKey(value)))
        throw new InvalidInputError('eventRelations', '등록한 fact 참조만 대사할 수 있습니다.')
    }
  }
  if (row.registeredResult !== null) {
    const data = object(
      row.registeredResult,
      [
        'organizationId',
        'dataMode',
        'format',
        'version',
        'definitionRevisionId',
        'definitionHash',
        'requirementRevisionId',
        'requirementHash',
        'serviceId',
        'period',
        'populationId',
        'unit',
        'result',
        'sourceHash',
        'sourceRevisionId',
        'sourceContext',
        'target',
        'targetHash',
        'metadataHash',
        'rightsRevisionId',
        'rightsHash',
        'sourceStateRevisionId',
        'checkedAt',
        'applicability',
        'reasonCodes',
      ],
      'registeredResult',
    )
    object(data.period, ['start', 'end', 'timeZone'], 'registeredResult.period')
    object(
      data.sourceContext,
      (data.sourceContext as { scope?: unknown })?.scope === 'organization'
        ? ['scope', 'organizationId', 'dataMode']
        : ['scope'],
      'registeredResult.sourceContext',
    )
    if (!Array.isArray(data.reasonCodes))
      throw new InvalidInputError('reasonCodes', '등록 결과의 명시 사유 목록이 필요합니다.')
    object(
      data.target,
      [
        'configurationKey',
        'configurationHash',
        'packRevisionId',
        'packHash',
        'cohortId',
        'split',
        'holdout',
      ],
      'registeredResult.target',
    )
    const result = data.result as { kind?: unknown }
    object(
      data.result,
      result?.kind === 'fact'
        ? ['kind', 'revisionId', 'payloadHash', 'sourceId', 'sourceRecordKey', 'sourceRevision']
        : ['kind', 'revisionId', 'payloadHash'],
      'registeredResult.result',
    )
    const binding = row.registeredResult as WorkloadResultBinding
    assertWorkloadResultBinding(binding, typed)
    if (
      binding.serviceId !== typed.serviceId ||
      binding.definitionRevisionId !== typed.definitionRevisionId ||
      binding.definitionHash !== typed.definitionHash ||
      binding.requirementRevisionId !== typed.requirementRevisionId ||
      binding.requirementHash !== typed.requirementHash ||
      binding.unit !== typed.unit ||
      binding.populationId !== typed.populationId ||
      !sameEnterprisePeriod(binding.period, typed.period) ||
      binding.target.cohortId !== typed.cohortId ||
      binding.target.configurationKey !== typed.configurationKey ||
      binding.target.configurationHash !== typed.configurationHash
    )
      throw new InvalidInputError(
        'registeredResult',
        '등록 결과와 관측의 업무·정의·조건·기간·모집단이 같아야 합니다.',
      )
  }
}
