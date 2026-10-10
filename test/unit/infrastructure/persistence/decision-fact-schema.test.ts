import { beforeAll, describe, expect, it } from 'vitest'
import {
  decisionFactSchema,
  decisionFactHash,
  parseDecisionFact,
} from '@/infrastructure/persistence/decision-fact-schema'
import { createSyntheticDecisionFeeds } from '@/infrastructure/enterprise/synthetic-decision-fact-feed'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { decisionScope as scope } from '../../domain/enterprise/decision-fixtures'

describe('연동 사실의 단위·범위·정정 형식', () => {
  let facts: readonly DecisionFact[]
  beforeAll(async () => {
    const company = await createSyntheticDecisionFeeds({
      scope,
      seed: 'schema',
      profile: 'integrated',
      clock: { now: () => '2026-11-10T00:00:00Z' },
      publicReader: { readFixed: async () => null },
      publicRequests: [],
    })
    const feed = company.feeds[0]!,
      { source } = await feed.describe(scope)
    facts = (
      await feed.readBatch({
        scope,
        sourceId: source.id,
        cursor: null,
        through: '2026-11-10T00:00:00Z',
        limit: 500,
      })
    ).records
  })
  const fact = (kind: DecisionFact['kind']) => facts.find((v) => v.kind === kind)!
  it('모든 자료군의 정규화 hash와 원래 합성 의존을 보존한다', () => {
    for (const value of facts)
      expect(parseDecisionFact(JSON.parse(JSON.stringify(value)))).toEqual(value)
  })
  it('원문 변경·알 수 없는 필드·부정한 시각을 거부한다', () => {
    const value = fact('usage')
    expect(() => parseDecisionFact({ ...value, serviceKey: 'tampered' })).toThrow('HASH')
    expect(decisionFactSchema.safeParse({ ...value, extra: true }).success).toBe(false)
    expect(
      decisionFactSchema.safeParse({ ...value, observedAt: '2026-02-30T00:00:00Z' }).success,
    ).toBe(false)
    expect(
      decisionFactSchema.safeParse({
        ...value,
        effectivePeriod: { ...value.effectivePeriod, timeZone: '+09:00' },
      }).success,
    ).toBe(false)
  })
  it('원천의 불투명 식별자를 공백 정리로 합치지 않는다', () => {
    const value = fact('usage')
    const distinct = { ...value, sourceRecordKey: `${value.sourceRecordKey} ` }
    expect(decisionFactSchema.parse(distinct).sourceRecordKey).toBe(distinct.sourceRecordKey)
    expect(decisionFactHash(distinct)).not.toBe(decisionFactHash(value))
  })
  it('저장할 수 없는 NUL과 단독 surrogate 식별자를 거부하고 정상 유니코드는 보존한다', () => {
    const value = fact('usage')
    for (const sourceRecordKey of ['bad\0key', 'bad\ud800key'])
      expect(decisionFactSchema.safeParse({ ...value, sourceRecordKey }).success).toBe(false)
    const sourceRecordKey = '상담-😀-개정'
    expect(decisionFactSchema.parse({ ...value, sourceRecordKey }).sourceRecordKey).toBe(
      sourceRecordKey,
    )
  })
  it('품질·공수·지급 일정 미확인을0으로 정규화하지 않는다', () => {
    const values = facts.filter((v) => v.completeness === 'partial')
    expect(values.some((v) => v.kind === 'outcome' && v.data.qualityPassedCount === null)).toBe(
      true,
    )
    expect(values.some((v) => v.kind === 'labor' && v.data.minutes === null)).toBe(true)
    expect(values.some((v) => v.kind === 'contract' && v.data.payments === null)).toBe(true)
    for (const value of values)
      expect(
        decisionFactSchema.safeParse({ ...value, completeness: 'complete', missingFields: [] })
          .success,
      ).toBe(value.kind === 'resource')
  })
  it('자기 대체와 참조 없는 정정·취소, latest 개정을 거부한다', () => {
    const value = fact('billing')
    expect(decisionFactSchema.safeParse({ ...value, operation: 'correct' }).success).toBe(false)
    expect(decisionFactSchema.safeParse({ ...value, operation: 'cancel' }).success).toBe(false)
    expect(
      decisionFactSchema.safeParse({
        ...value,
        operation: 'correct',
        supersedes: {
          sourceRecordKey: value.sourceRecordKey,
          sourceRevision: value.sourceRevision,
        },
      }).success,
    ).toBe(false)
    expect(decisionFactSchema.safeParse({ ...value, sourceRevision: 'latest' }).success).toBe(false)
  })
  it('수치·공동 통과·합성 표기를 훼손한 자료를 거부한다', () => {
    const value = fact('outcome')
    expect(decisionFactSchema.safeParse({ ...value, syntheticDependency: false }).success).toBe(
      false,
    )
    expect(
      decisionFactSchema.safeParse({
        ...value,
        data: { ...value.data, jointPassedCount: '9999999' },
      }).success,
    ).toBe(false)
    expect(
      decisionFactSchema.safeParse({
        ...value,
        data: { ...value.data, jointBasis: 'marginal_only' },
      }).success,
    ).toBe(false)
    expect(() =>
      decisionFactSchema.safeParse({ ...value, data: { ...value.data, eligibleCount: 'NaN' } }),
    ).not.toThrow()
  })
  it('기간 원가·지급·명시적 credit을 구분하고 큰 금액을 정밀하게 보존한다', () => {
    const value = fact('billing')
    const parsed = decisionFactSchema.parse({
      ...value,
      data: { ...value.data, amount: '9007199254740993.123456789012' },
    })
    if (parsed.kind !== 'billing') throw new Error('청구 자료가 필요합니다.')
    expect(parsed.data.amount).toBe('9007199254740993.123456789012')
    expect(parsed.data.paidAt).toBeNull()
    expect(
      decisionFactSchema.safeParse({
        ...parsed,
        data: { ...parsed.data, amount: '-10', chargeType: 'usage' },
      }).success,
    ).toBe(false)
    const credit = decisionFactSchema.parse({
      ...parsed,
      data: { ...parsed.data, amount: '-10', chargeType: 'credit' },
    })
    expect(parseDecisionFact({ ...credit, payloadHash: decisionFactHash(credit) }).kind).toBe(
      'billing',
    )
  })
})
