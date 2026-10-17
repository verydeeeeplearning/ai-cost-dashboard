import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseScope,
  type EnterpriseQuantityUnit,
} from './context'
import { assertEnterpriseText } from './business-service'
import { sameEnterprisePeriod } from './alternative'
import { assertDecisionFactIdentity } from './decision-fact-lineage'
import type { DecisionFact } from './decision-fact'

export const MAX_DECISION_FACT_OBSERVATIONS = 500

export interface DecisionFactObservationRef {
  readonly sourceId: string
  readonly sourceRecordKey: string
  readonly sourceRevision: string
  readonly payloadHash: string
}
export interface DecisionFactObservationContext extends EnterpriseScope {
  readonly serviceKey: string
  readonly period: EnterprisePeriod
  readonly populationId: string
  readonly cohortId: string
  readonly configurationKey: string
  readonly definitionKey: string
  readonly unit: Extract<EnterpriseQuantityUnit, 'item' | 'request'>
}
export interface DecisionFactAttemptObservation {
  readonly factRef: DecisionFactObservationRef
  readonly rootTaskKey: string
  readonly attemptKey: string
  readonly attemptKind: 'initial' | 'retry' | 'fallback' | 'tool' | null
}
export interface DecisionFactTokenObservation {
  readonly factRef: DecisionFactObservationRef
  readonly cacheReadTokens: string | null
  readonly cacheWriteTokens: string | null
  readonly reasoningTokens: string | null
  readonly cacheIncludedInInput: boolean | null
  readonly cacheWriteIncludedInInput: boolean | null
  readonly reasoningIncludedInOutput: boolean | null
}
export interface DecisionFactObservationInput {
  readonly context: DecisionFactObservationContext
  readonly records: readonly DecisionFact[]
  readonly selectedAttempts: readonly DecisionFactAttemptObservation[]
  readonly tokenSemantics: readonly DecisionFactTokenObservation[]
}
export interface DecisionFactObservationPacket extends DecisionFactObservationInput {
  readonly format: 'ai-cost-dashboard/decision-fact-observation'
  readonly version: 1
  readonly sourceRefs: readonly DecisionFactObservationRef[]
  readonly requiresCurrentAccessCheck: true
  /** 선택 상세의 coverage이며 집계 비용·직접 공동 결과의 사용 가능성을 제한하지 않습니다. */
  readonly detailCoverage: {
    readonly basis: 'provided_records'
    readonly attribution: 'complete' | 'partial'
    readonly tokenSemantics: 'complete' | 'partial'
  }
}

function text(value: string, field: string) {
  assertEnterpriseText(value, field, 512)
  if (value.includes('\0') || !value.isWellFormed())
    throw new InvalidInputError(field, '원천 키와 관측 기준은 유효한 문자열이어야 합니다.')
}
function refOf(record: DecisionFact): DecisionFactObservationRef {
  return {
    sourceId: record.sourceId,
    sourceRecordKey: record.sourceRecordKey,
    sourceRevision: record.sourceRevision,
    payloadHash: record.payloadHash,
  }
}
function refKey(ref: DecisionFactObservationRef) {
  assertDecisionFactIdentity(ref)
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(ref.sourceId) ||
    !/^[a-f0-9]{64}$/.test(ref.payloadHash)
  )
    throw new InvalidInputError('factRef', '등록 원천과 고정 hash가 필요합니다.')
  return JSON.stringify([ref.sourceId, ref.sourceRecordKey, ref.sourceRevision, ref.payloadHash])
}
function tokenCount(value: string | null, field: string) {
  if (value === null) return null
  const count = parseEnterpriseDecimal(value, field)
  if (count.isNegative() || !count.isInteger())
    throw new InvalidInputError(field, '토큰 관측은 0 이상의 정수 또는 미확인이어야 합니다.')
  return count
}
function relationKnown(count: Decimal | null, included: boolean | null, total: string | null) {
  return count !== null && (count.isZero() || (included !== null && (!included || total !== null)))
}

/** records는 기존 codec로 검증한 현재 행입니다. 권리·결과 binding 검사는 소비자가 수행합니다. */
export function createDecisionFactObservation(
  input: DecisionFactObservationInput,
): DecisionFactObservationPacket {
  for (const field of ['records', 'selectedAttempts', 'tokenSemantics'] as const)
    if (!Array.isArray(input[field]) || input[field].length > MAX_DECISION_FACT_OBSERVATIONS)
      throw new InvalidInputError(field, '관측별 최대 500개 행만 연결할 수 있습니다.')
  assertEnterpriseScope(input.context)
  assertEnterprisePeriod(input.context.period)
  for (const field of [
    'serviceKey',
    'populationId',
    'cohortId',
    'configurationKey',
    'definitionKey',
  ] as const)
    text(input.context[field], field)
  if (!['item', 'request'].includes(input.context.unit))
    throw new InvalidInputError('unit', '업무 결과 분모의 단위를 명시해야 합니다.')

  const snapshot = structuredClone(input),
    records = new Map<string, DecisionFact>(),
    heads = new Map<string, string>()
  for (const record of snapshot.records) {
    assertSameEnterpriseScope(snapshot.context, record)
    assertEnterprisePeriod(record.effectivePeriod)
    if (
      record.schemaVersion !== 1 ||
      record.operation === 'cancel' ||
      record.serviceKey !== snapshot.context.serviceKey ||
      !sameEnterprisePeriod(record.effectivePeriod, snapshot.context.period) ||
      (record.kind === 'outcome' &&
        (record.data.populationId !== snapshot.context.populationId ||
          record.data.definitionKey !== snapshot.context.definitionKey))
    )
      throw new InvalidInputError('records', '같은 업무·기간·모집단·정의의 현재 행만 연결합니다.')
    const key = refKey(refOf(record)),
      identity = JSON.stringify([record.sourceId, record.sourceRecordKey]),
      prior = heads.get(identity)
    if (prior && prior !== key)
      throw new InvalidInputError('records', '같은 원천 행의 현재 개정과 hash가 충돌합니다.')
    heads.set(identity, key)
    records.set(key, record)
  }
  const attempts = new Map<string, DecisionFactAttemptObservation>()
  for (const value of snapshot.selectedAttempts) {
    const key = refKey(value.factRef),
      record = records.get(key)
    if (!record || !['usage', 'billing'].includes(record.kind))
      throw new InvalidInputError(
        'selectedAttempts',
        '시도는 같은 고정 사용·청구 행을 참조해야 합니다.',
      )
    text(value.rootTaskKey, 'rootTaskKey')
    text(value.attemptKey, 'attemptKey')
    if (
      value.attemptKind !== null &&
      !['initial', 'retry', 'fallback', 'tool'].includes(value.attemptKind)
    )
      throw new InvalidInputError('attemptKind', '확인한 시도 종류 또는 미확인을 명시해야 합니다.')
    const previous = attempts.get(key)
    if (
      previous &&
      (previous.rootTaskKey !== value.rootTaskKey ||
        previous.attemptKey !== value.attemptKey ||
        previous.attemptKind !== value.attemptKind)
    )
      throw new InvalidInputError(
        'selectedAttempts',
        '같은 고정 행을 다른 업무 시도로 배정할 수 없습니다.',
      )
    attempts.set(key, {
      factRef: refOf(record),
      rootTaskKey: value.rootTaskKey,
      attemptKey: value.attemptKey,
      attemptKind: value.attemptKind,
    })
  }
  const tokens = new Map<string, DecisionFactTokenObservation>(),
    tokenComplete = new Set<string>()
  for (const value of snapshot.tokenSemantics) {
    const key = refKey(value.factRef),
      record = records.get(key)
    if (!record || record.kind !== 'usage')
      throw new InvalidInputError('tokenSemantics', '토큰은 같은 고정 사용 행을 참조해야 합니다.')
    for (const field of [
      'cacheIncludedInInput',
      'cacheWriteIncludedInInput',
      'reasoningIncludedInOutput',
    ] as const)
      if (value[field] !== null && typeof value[field] !== 'boolean')
        throw new InvalidInputError(field, '포함 관계는 참·거짓·미확인을 구분해야 합니다.')
    const read = tokenCount(value.cacheReadTokens, 'cacheReadTokens'),
      write = tokenCount(value.cacheWriteTokens, 'cacheWriteTokens'),
      reasoning = tokenCount(value.reasoningTokens, 'reasoningTokens')
    const includedInput = (value.cacheIncludedInInput ? (read ?? Decimal.ZERO) : Decimal.ZERO).plus(
      value.cacheWriteIncludedInInput ? (write ?? Decimal.ZERO) : Decimal.ZERO,
    )
    if (
      (record.data.inputTokens !== null &&
        includedInput.compare(parseEnterpriseDecimal(record.data.inputTokens)) > 0) ||
      (value.reasoningIncludedInOutput &&
        reasoning !== null &&
        record.data.outputTokens !== null &&
        reasoning.compare(parseEnterpriseDecimal(record.data.outputTokens)) > 0)
    )
      throw new InvalidInputError(
        'tokenSemantics',
        '부분집합 토큰은 전체 입력·출력 수량을 넘을 수 없습니다.',
      )
    const token = {
      factRef: refOf(record),
      cacheReadTokens: value.cacheReadTokens,
      cacheWriteTokens: value.cacheWriteTokens,
      reasoningTokens: value.reasoningTokens,
      cacheIncludedInInput: value.cacheIncludedInInput,
      cacheWriteIncludedInInput: value.cacheWriteIncludedInInput,
      reasoningIncludedInOutput: value.reasoningIncludedInOutput,
    }
    const previous = tokens.get(key)
    if (previous && JSON.stringify(previous) !== JSON.stringify(token))
      throw new InvalidInputError('tokenSemantics', '같은 사용 행의 토큰 관측이 충돌합니다.')
    tokens.set(key, token)
    if (
      relationKnown(read, value.cacheIncludedInInput, record.data.inputTokens) &&
      relationKnown(write, value.cacheWriteIncludedInInput, record.data.inputTokens) &&
      relationKnown(reasoning, value.reasoningIncludedInOutput, record.data.outputTokens)
    )
      tokenComplete.add(key)
  }
  const current = [...records.values()],
    usage = current.filter((record) => record.kind === 'usage'),
    attributable = current.filter(
      (record) =>
        record.kind === 'usage' ||
        (record.kind === 'billing' && record.data.chargeType === 'usage'),
    )
  return {
    context: snapshot.context,
    records: current,
    selectedAttempts: [...attempts.values()],
    tokenSemantics: [...tokens.values()],
    format: 'ai-cost-dashboard/decision-fact-observation',
    version: 1,
    sourceRefs: current.map(refOf),
    requiresCurrentAccessCheck: true,
    detailCoverage: {
      basis: 'provided_records',
      attribution:
        attributable.length > 0 &&
        attributable.every((record) => attempts.has(refKey(refOf(record))))
          ? 'complete'
          : 'partial',
      tokenSemantics:
        usage.length > 0 && usage.every((record) => tokenComplete.has(refKey(refOf(record))))
          ? 'complete'
          : 'partial',
    },
  }
}
