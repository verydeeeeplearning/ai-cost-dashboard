import { describe, expect, it, vi } from 'vitest'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { prepareDecisionFactObservation } from '@/application/enterprise/decision-fact-observation'
import {
  decisionFactHash,
  parseDecisionFact,
} from '@/infrastructure/persistence/decision-fact-schema'

const context = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo' as const,
  serviceKey: 'support',
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
  populationId: 'support-roots',
  cohortId: 'october',
  configurationKey: 'model-a',
  definitionKey: 'joint',
  unit: 'item' as const,
}
function billing(amount = '5.5', chargeType = 'usage'): DecisionFact {
  const value = {
    organizationId: context.organizationId,
    dataMode: context.dataMode,
    serviceKey: context.serviceKey,
    schemaVersion: 1,
    sourceId: 'synthetic',
    sourceRecordKey: chargeType,
    sourceRevision: '1',
    eventTime: '2026-10-02T00:00:00Z',
    observedAt: '2026-10-03T00:00:00Z',
    effectivePeriod: context.period,
    operation: 'upsert',
    supersedes: null,
    sourceKind: 'synthetic_fixture',
    syntheticDependency: true,
    completeness: 'complete',
    missingFields: [],
    provenanceRefs: [],
    payloadHash: 'a'.repeat(64),
    kind: 'billing',
    data: {
      economicEventKey: 'all-attempts',
      usageRecordKey: null,
      amount,
      currency: 'USD',
      recognitionBasis: 'period_cost',
      chargeType,
      estimated: false,
      paidAt: null,
    },
  } as DecisionFact
  return { ...value, payloadHash: decisionFactHash(value) }
}
const input = (records: readonly unknown[]) => ({
  context,
  records,
  selectedAttempts: [],
  tokenSemantics: [],
})

describe('기존 strict fact codec의 분석 입력 소비', () => {
  it('모든 원천 행을 기존 codec/hash로 검사하고 명시 credit·집계 원값을 유지한다', () => {
    const records = [billing(), billing('-0.5', 'credit')]
    const parse = vi.fn(parseDecisionFact)
    const value = prepareDecisionFactObservation(input(records), { parse })
    expect(parse).toHaveBeenCalledTimes(2)
    expect(
      value.records.map((record) => (record.kind === 'billing' ? record.data.amount : null)),
    ).toEqual(['5.5', '-0.5'])
    expect(value.detailCoverage.attribution).toBe('partial')
    expect(value.records[0]).toMatchObject({ schemaVersion: 1, syntheticDependency: true })
  })
  it('hash 변조·추가 field·음수 청구와 양수 credit을 packet으로 받지 않는다', () => {
    const valid = billing()
    for (const changed of [
      { ...valid, data: { ...valid.data, amount: '99' } },
      { ...valid, trace: [] },
      { ...valid, data: { ...valid.data, amount: '-1' } },
      { ...valid, data: { ...valid.data, chargeType: 'credit' } },
    ])
      expect(() =>
        prepareDecisionFactObservation(input([changed]), { parse: parseDecisionFact }),
      ).toThrow()
  })
  it('행 한도를 codec 처리 전에 검사하고 같은 source의 replay만 한 번 남긴다', () => {
    const record = billing(),
      parse = vi.fn(parseDecisionFact)
    expect(() =>
      prepareDecisionFactObservation(input(Array.from({ length: 501 }, () => record)), { parse }),
    ).toThrow()
    expect(parse).not.toHaveBeenCalled()
    expect(prepareDecisionFactObservation(input([record, record]), { parse }).records).toHaveLength(
      1,
    )
  })
})
