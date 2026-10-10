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
  readonly policyVersion: 'decision-fact-costs/1' | 'decision-fact-costs/2'
  readonly inputFingerprint: string
  readonly fact: DecisionFactCostPin & { readonly recordId: string }
  readonly mapping: { readonly revisionId: string; readonly payloadHash: string }
  readonly dependencies: readonly (DecisionFactCostPin & { readonly recordId: string })[]
  readonly history: readonly DecisionFactCostPin[]
  readonly limitations: readonly string[]
  readonly reconciliation?: {
    readonly policyVersion: 'decision-cost-reconciliation/1'
    readonly inputs: readonly {
      readonly fact: DecisionFactCostPin & { readonly recordId: string }
      readonly mapping: { readonly revisionId: string; readonly payloadHash: string }
      readonly history: readonly DecisionFactCostPin[]
      readonly limitations: readonly string[]
    }[]
    readonly resultHash: string
  }
}
export function assertDecisionFactCostSource(source: DecisionFactCostSource) {
  const hash = (value: string) => {
    if (!/^[a-f0-9]{64}$/.test(value))
      throw new InvalidInputError('sourceDecisionFact', '고정 원천 해시가 필요합니다.')
  }
  if (
    !['decision-fact-costs/1', 'decision-fact-costs/2'].includes(source.policyVersion) ||
    (source.policyVersion === 'decision-fact-costs/2') !== (source.reconciliation !== undefined) ||
    source.dependencies.length > 1000 ||
    source.history.length < 1 ||
    source.history.length > 256 ||
    source.limitations.length > 100
  )
    throw new InvalidInputError(
      'sourceDecisionFact',
      '지원하는 정책과 원천 참조 범위가 필요합니다.',
    )
  if (source.reconciliation) {
    const reconciliation = source.reconciliation
    if (
      reconciliation.policyVersion !== 'decision-cost-reconciliation/1' ||
      reconciliation.inputs.length < 1 ||
      reconciliation.inputs.length > 256
    )
      throw new InvalidInputError('reconciliation', '고정 대사 정책과 참여 원천이 필요합니다.')
    hash(reconciliation.resultHash)
    const ids = new Set(reconciliation.inputs.map((input) => input.fact.recordId))
    if (ids.size !== reconciliation.inputs.length || !ids.has(source.fact.recordId))
      throw new InvalidInputError('reconciliation', '중복 없는 참여 원천과 주 원천이 필요합니다.')
    for (const input of reconciliation.inputs)
      assertDecisionFactCostSource({
        ...input,
        policyVersion: 'decision-fact-costs/1',
        inputFingerprint: source.inputFingerprint,
        dependencies: source.dependencies,
      })
  }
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
