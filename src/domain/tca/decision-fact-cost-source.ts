import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import { assertDecisionFactIdentity } from '@/domain/enterprise/decision-fact-lineage'

export interface DecisionFactCostPin {
  readonly sourceId: string
  readonly sourceRecordKey: string
  readonly sourceRevision: string
  readonly payloadHash: string
}
export interface DecisionFactCostSource {
  readonly policyVersion: 'decision-fact-costs/1'
  readonly inputFingerprint: string
  readonly fact: DecisionFactCostPin & { readonly recordId: string }
  readonly mapping: { readonly revisionId: string; readonly payloadHash: string }
  readonly dependencies: readonly (DecisionFactCostPin & { readonly recordId: string })[]
  readonly history: readonly DecisionFactCostPin[]
  readonly limitations: readonly string[]
}
export function assertDecisionFactCostSource(source: DecisionFactCostSource) {
  const hash = (value: string) => {
    if (!/^[a-f0-9]{64}$/.test(value))
      throw new InvalidInputError('sourceDecisionFact', '고정 원천 해시가 필요합니다.')
  }
  if (
    source.policyVersion !== 'decision-fact-costs/1' ||
    source.dependencies.length > 1000 ||
    source.history.length < 1 ||
    source.history.length > 256 ||
    source.limitations.length > 100
  )
    throw new InvalidInputError(
      'sourceDecisionFact',
      '지원하는 정책과 원천 참조 범위가 필요합니다.',
    )
  hash(source.inputFingerprint)
  hash(source.mapping.payloadHash)
  assertEnterpriseUuid(source.mapping.revisionId)
  for (const pin of [source.fact, ...source.dependencies, ...source.history]) {
    assertDecisionFactIdentity(pin)
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(pin.sourceId))
      throw new InvalidInputError('sourceId', '등록한 원천 식별자가 필요합니다.')
    hash(pin.payloadHash)
  }
  for (const pin of [source.fact, ...source.dependencies]) assertEnterpriseUuid(pin.recordId)
  for (const limit of source.limitations)
    if (!/^[A-Z][A-Z0-9_]{0,99}$/.test(limit))
      throw new InvalidInputError('limitations', '정의한 입력 제한 코드가 필요합니다.')
  if (
    !source.history.some(
      (pin) =>
        pin.sourceId === source.fact.sourceId &&
        pin.sourceRecordKey === source.fact.sourceRecordKey &&
        pin.sourceRevision === source.fact.sourceRevision &&
        pin.payloadHash === source.fact.payloadHash,
    )
  )
    throw new InvalidInputError('history', '주 원천은 고정 정정 이력에 포함되어야 합니다.')
}
