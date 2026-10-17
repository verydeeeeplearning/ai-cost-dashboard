import { describe, expect, it } from 'vitest'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import {
  createDecisionFactObservation,
  type DecisionFactObservationInput,
  type DecisionFactObservationRef,
} from '@/domain/enterprise/decision-fact-observation'

const context = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo' as const,
  serviceKey: 'support',
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
  populationId: 'support-roots',
  cohortId: 'support-october',
  configurationKey: 'model-a-with-review',
  definitionKey: 'accepted-joint',
  unit: 'item' as const,
}
const fact = (key: string, kind: DecisionFact['kind'], data: unknown): DecisionFact =>
  ({
    organizationId: context.organizationId,
    dataMode: context.dataMode,
    serviceKey: context.serviceKey,
    effectivePeriod: context.period,
    schemaVersion: 1,
    sourceId: 'synthetic',
    sourceRecordKey: key,
    sourceRevision: '1',
    eventTime: '2026-10-02T00:00:00Z',
    observedAt: '2026-10-03T00:00:00Z',
    operation: 'upsert',
    supersedes: null,
    sourceKind: 'synthetic_fixture',
    syntheticDependency: true,
    completeness: 'complete',
    missingFields: [],
    provenanceRefs: [],
    payloadHash: 'a'.repeat(64),
    kind,
    data,
  }) as DecisionFact
const usage = fact('usage', 'usage', {
  providerKey: 'provider',
  modelKey: 'model',
  quantity: '4',
  unit: 'request',
  inputTokens: '100000',
  outputTokens: '20000',
  cachedTokens: '80000',
})
const charge = fact('charge', 'billing', {
  economicEventKey: 'charged-all-attempts',
  usageRecordKey: null,
  amount: '5.5',
  currency: 'USD',
  recognitionBasis: 'period_cost',
  chargeType: 'usage',
  estimated: false,
  paidAt: null,
})
const credit = fact('credit', 'billing', { ...charge.data, amount: '-0.5', chargeType: 'credit' })
const outcome = fact('outcome', 'outcome', {
  definitionKey: context.definitionKey,
  populationId: context.populationId,
  completedCount: '4',
  populationCount: '4',
  eligibleCount: '4',
  missingCount: '0',
  qualityPassedCount: '3',
  sloPassedCount: '3',
  jointPassedCount: '2',
  latencyP95Ms: null,
  jointBasis: 'direct_joint',
  sampleMethod: 'synthetic_sample',
})
const ref = (record: DecisionFact): DecisionFactObservationRef => ({
  sourceId: record.sourceId,
  sourceRecordKey: record.sourceRecordKey,
  sourceRevision: record.sourceRevision,
  payloadHash: record.payloadHash,
})
const input = (
  changes: Partial<DecisionFactObservationInput> = {},
): DecisionFactObservationInput => ({
  context,
  records: [charge, credit, outcome],
  selectedAttempts: [],
  tokenSemantics: [],
  ...changes,
})
const token = {
  factRef: ref(usage),
  cacheReadTokens: '80000',
  cacheWriteTokens: '0',
  reasoningTokens: '10000',
  cacheIncludedInInput: true,
  cacheWriteIncludedInInput: true,
  reasoningIncludedInOutput: true,
}

describe('같은 집단의 집계와 선택 시도 관측', () => {
  it('선택 trace 없이도 비용과 직접 공동 결과의 원값·고정 참조를 보존한다', () => {
    const value = createDecisionFactObservation(input())
    expect(value.records).toEqual([charge, credit, outcome])
    expect(value.sourceRefs).toEqual([ref(charge), ref(credit), ref(outcome)])
    expect(value.requiresCurrentAccessCheck).toBe(true)
    expect(value.detailCoverage.attribution).toBe('partial')
    expect(value.context).toEqual(context)
  })
  it('같은 고정 행 replay는 한 번만 남기고 다른 source의 같은 경제 사건은 합치지 않는다', () => {
    const other = { ...charge, sourceId: 'other-provider' }
    const value = createDecisionFactObservation(
      input({ records: [charge, charge, other, credit, outcome] }),
    )
    expect(value.records).toEqual([charge, other, credit, outcome])
  })
  it('동일 source record의 서로 다른 개정과 hash를 현재 행으로 함께 받지 않는다', () => {
    for (const changed of [
      { ...charge, sourceRevision: '2' },
      { ...charge, payloadHash: 'b'.repeat(64) },
    ])
      expect(() => createDecisionFactObservation(input({ records: [charge, changed] }))).toThrow()
  })
  it.each([
    'organizationId',
    'dataMode',
    'serviceKey',
    'period',
    'populationId',
    'definitionKey',
  ] as const)('%s가 다른 결과를 같은 집단으로 연결하지 않는다', (field) => {
    const other =
      field === 'period'
        ? { ...outcome, effectivePeriod: { ...context.period, timeZone: 'Asia/Seoul' } }
        : field === 'populationId' || field === 'definitionKey'
          ? { ...outcome, data: { ...outcome.data, [field]: 'another' } }
          : {
              ...outcome,
              [field]:
                field === 'organizationId'
                  ? '22222222-2222-4222-8222-222222222222'
                  : field === 'dataMode'
                    ? 'customer'
                    : 'another',
            }
    expect(() =>
      createDecisionFactObservation(input({ records: [other as DecisionFact] })),
    ).toThrow()
  })
  it('선택 시도는 현재 고정 행만 참조하며 옛 hash와 모호한 root 배정을 거부한다', () => {
    const selected = {
      factRef: ref(charge),
      rootTaskKey: 'task-1',
      attemptKey: 'attempt-1',
      attemptKind: 'retry' as const,
    }
    expect(
      createDecisionFactObservation(input({ selectedAttempts: [selected] })).selectedAttempts,
    ).toEqual([selected])
    expect(() =>
      createDecisionFactObservation(
        input({
          selectedAttempts: [
            { ...selected, factRef: { ...selected.factRef, payloadHash: 'b'.repeat(64) } },
          ],
        }),
      ),
    ).toThrow()
    expect(() =>
      createDecisionFactObservation(
        input({ selectedAttempts: [selected, { ...selected, rootTaskKey: 'task-2' }] }),
      ),
    ).toThrow()
  })
  it('cache와 reasoning이 전체 입력/출력의 부분집합인 경우 초과·음수·분수 토큰을 거부한다', () => {
    for (const changed of [
      { ...token, cacheReadTokens: '100001' },
      { ...token, reasoningTokens: '20001' },
      { ...token, cacheWriteTokens: '20001' },
      { ...token, cacheWriteTokens: '-1' },
      { ...token, reasoningTokens: '0.5' },
    ])
      expect(() =>
        createDecisionFactObservation(input({ records: [usage], tokenSemantics: [changed] })),
      ).toThrow()
    expect(
      createDecisionFactObservation(input({ records: [usage], tokenSemantics: [token] }))
        .tokenSemantics,
    ).toEqual([token])
  })
  it('cache write의 입력 포함·추가 과금·미확인과 0을 별도로 보존한다', () => {
    const additional = { ...token, cacheWriteTokens: '40000', cacheWriteIncludedInInput: false }
    expect(
      createDecisionFactObservation(input({ records: [usage], tokenSemantics: [additional] }))
        .tokenSemantics,
    ).toEqual([additional])
    const zero = { ...token, cacheWriteIncludedInInput: null }
    expect(
      createDecisionFactObservation(input({ records: [usage], tokenSemantics: [zero] }))
        .detailCoverage.tokenSemantics,
    ).toBe('complete')
    const missing = { ...additional, cacheWriteIncludedInInput: null }
    expect(
      createDecisionFactObservation(input({ records: [usage], tokenSemantics: [missing] }))
        .detailCoverage.tokenSemantics,
    ).toBe('partial')
  })
  it('토큰 포함 관계와 직접 공동 분모가 미확인이거나 0이어도 원값을 바꾸지 않는다', () => {
    const unknown = { ...token, reasoningTokens: null, reasoningIncludedInOutput: null }
    const zero = {
      ...outcome,
      data: {
        ...outcome.data,
        qualityPassedCount: '0',
        sloPassedCount: '0',
        jointPassedCount: '0',
      },
    } as DecisionFact
    const value = createDecisionFactObservation(
      input({ records: [usage, zero], tokenSemantics: [unknown] }),
    )
    expect(value.tokenSemantics[0]?.reasoningTokens).toBeNull()
    expect(value.detailCoverage.tokenSemantics).toBe('partial')
    expect(value.records[1]?.data).toMatchObject({ jointPassedCount: '0' })
    const marginal = {
      ...outcome,
      data: { ...outcome.data, jointBasis: 'marginal_only', jointPassedCount: null },
    } as DecisionFact
    expect(
      createDecisionFactObservation(input({ records: [marginal] })).records[0]?.data,
    ).toMatchObject({ jointBasis: 'marginal_only', jointPassedCount: null })
  })
  it('입력 변경으로 고정 packet을 바꾸지 않으며 빈 기준과 과다 행을 거부한다', () => {
    const source = structuredClone(input())
    const value = createDecisionFactObservation(source)
    ;(source.records[0] as { data: { amount: string } }).data.amount = '99'
    expect(value.records[0]?.data).toMatchObject({ amount: '5.5' })
    expect(() =>
      createDecisionFactObservation(input({ context: { ...context, cohortId: '' } })),
    ).toThrow()
    expect(() =>
      createDecisionFactObservation(input({ records: Array.from({ length: 501 }, () => charge) })),
    ).toThrow()
  })
})
