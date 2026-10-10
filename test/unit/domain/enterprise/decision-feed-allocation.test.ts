import { describe, expect, it } from 'vitest'
import {
  evaluateDecisionFeedMapping,
  assertDecisionFeedMapping,
  sumDecisionFeedCosts,
} from '@/domain/enterprise/decision-feed-mapping'
import { makeDecisionFact, factScope } from '../../../support/decision-facts'
import type { DecisionFeedMappingRevision } from '@/domain/enterprise/decision-feed-mapping'
const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`
const period = {
  start: '2026-01-01T00:00:00.000Z',
  end: '2027-01-01T00:00:00.000Z',
  timeZone: 'Asia/Seoul',
}
const mapping: DecisionFeedMappingRevision = {
  ...factScope,
  id: id(1),
  entityId: id(2),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: '2026-10-10T00:00:00.000Z',
  createdBy: id(3),
  sourceId: 'synthetic-lineage',
  serviceKey: 'support',
  reason: '공유 업무의 확정 배부 정책',
  syntheticDependency: true,
  segments: [
    {
      period,
      moneyMinorUnit: '1',
      quantityMinorUnit: '1',
      recipients: [
        { serviceId: id(10), serviceRevisionId: id(11), share: '0.6' },
        { serviceId: id(20), serviceRevisionId: id(21), share: '0.3' },
      ],
    },
  ],
}
const billing = (amount = '100') =>
  makeDecisionFact({
    kind: 'billing',
    data: {
      economicEventKey: 'shared-bill',
      usageRecordKey: null,
      amount,
      currency: 'KRW',
      recognitionBasis: 'period_cost',
      chargeType: amount.startsWith('-') ? 'credit' : 'usage',
      estimated: false,
      paidAt: null,
    },
  })

describe('자동 연동 업무 매핑·배부', () => {
  it('배부 결과에도 원천 종류와 추정 청구 여부를 유지한다', () => {
    const fact = billing()
    if (fact.kind !== 'billing') throw new Error('청구 fixture가 필요합니다.')
    const estimate = makeDecisionFact({ ...fact, data: { ...fact.data, estimated: true } })
    expect(evaluateDecisionFeedMapping(estimate, mapping)).toMatchObject({
      sourceKind: 'synthetic_fixture',
      sourceEstimated: true,
      syntheticDependency: true,
    })
    expect(evaluateDecisionFeedMapping(fact, mapping)).toMatchObject({ sourceEstimated: false })
    expect(evaluateDecisionFeedMapping(makeDecisionFact(), mapping)).toMatchObject({
      sourceEstimated: null,
    })
  })
  it('100건과100원의 60·30·미배부10을 같은 정책으로 보존한다', () => {
    for (const fact of [makeDecisionFact(), billing()]) {
      const result = evaluateDecisionFeedMapping(fact, mapping)
      expect(result).toMatchObject({
        status: 'partially_mapped',
        sourceValue: '100',
        unallocatedValue: '10',
        unallocatedShare: '0.1',
        syntheticDependency: true,
      })
      expect(result.allocations.map((v) => v.value)).toEqual(['60', '30'])
      expect(result.mappingRevisionId).toBe(mapping.id)
      expect(result.source.payloadHash).toBe(fact.payloadHash)
    }
  })
  it('100% 초과·중복 서비스·기간 중복을 거부한다', () => {
    const segment = mapping.segments[0]!
    for (const segments of [
      [{ ...segment, recipients: segment.recipients.map((r) => ({ ...r, share: '0.6' })) }],
      [{ ...segment, recipients: [segment.recipients[0]!, segment.recipients[0]!] }],
      [segment, segment],
    ])
      expect(() => assertDecisionFeedMapping({ ...mapping, segments })).toThrow()
  })
  it('기간 밖·시간대 차이·매핑 없음은 전체 미배부로 남긴다', () => {
    const fact = billing()
    expect(evaluateDecisionFeedMapping(fact, null)).toMatchObject({
      status: 'unmapped',
      sourceValue: '100',
      unallocatedValue: '100',
      allocations: [],
    })
    expect(
      evaluateDecisionFeedMapping(fact, {
        ...mapping,
        segments: [
          { ...mapping.segments[0]!, period: { ...period, start: '2026-10-01T00:00:00.000Z' } },
        ],
      }).status,
    ).toBe('period_mismatch')
    expect(
      evaluateDecisionFeedMapping(fact, {
        ...mapping,
        segments: [{ ...mapping.segments[0]!, period: { ...period, timeZone: 'UTC' } }],
      }).status,
    ).toBe('period_mismatch')
  })
  it('음수 credit·0·반올림 잔차와 입력 순서 변경을 보존한다', () => {
    expect(
      evaluateDecisionFeedMapping(billing('-100'), mapping).allocations.map((v) => v.value),
    ).toEqual(['-60', '-30'])
    expect(evaluateDecisionFeedMapping(billing('0'), mapping).unallocatedValue).toBe('0')
    const m = {
      ...mapping,
      segments: [
        {
          ...mapping.segments[0]!,
          recipients: mapping.segments[0]!.recipients.map((r) => ({
            ...r,
            share: '0.333333333333',
          })),
        },
      ],
    }
    const result = evaluateDecisionFeedMapping(billing('1'), m)
    expect(result.allocations.map((v) => v.value)).toEqual(['0', '0'])
    expect(result.unallocatedValue).toBe('1')
    expect(
      evaluateDecisionFeedMapping(billing('1'), {
        ...m,
        segments: [{ ...m.segments[0]!, recipients: [...m.segments[0]!.recipients].reverse() }],
      }),
    ).toEqual(result)
  })
  it('품질·계약·예산을 비율로 나누어 관측값으로 만들지 않는다', () => {
    const fact = makeDecisionFact({
      kind: 'labor',
      data: { roleKey: 'review', minutes: null, basis: 'assumed' },
      completeness: 'partial',
      missingFields: ['data.minutes'],
    })
    expect(evaluateDecisionFeedMapping(fact, mapping)).toMatchObject({
      status: 'unsupported_split',
      sourceValue: null,
      unallocatedValue: null,
      allocations: [],
    })
    const single = {
      ...mapping,
      segments: [
        {
          ...mapping.segments[0]!,
          recipients: [{ ...mapping.segments[0]!.recipients[0]!, share: '1' }],
        },
      ],
    }
    expect(evaluateDecisionFeedMapping(fact, single)).toMatchObject({
      status: 'mapped',
      valueKind: 'reference',
      sourceValue: null,
      sourceCompleteness: 'partial',
    })
  })
  it('같은 원천의 공유 비용은 조직 합계에 한 번만 포함한다', () => {
    const result = evaluateDecisionFeedMapping(billing(), mapping)
    expect(sumDecisionFeedCosts([result, result], { kind: 'organization' })).toEqual({
      amount: '100',
      currency: 'KRW',
      recognitionBasis: 'period_cost',
    })
    expect(
      sumDecisionFeedCosts([result, result], { kind: 'services', serviceIds: [id(10), id(20)] })
        .amount,
    ).toBe('90')
    expect(() =>
      sumDecisionFeedCosts([result, { ...result, mappingRevisionId: id(99) }], {
        kind: 'organization',
      }),
    ).toThrow()
  })
  it('정정·취소·다른 통화/원가 기준을 임의로 합치지 않는다', () => {
    const result = evaluateDecisionFeedMapping(billing(), mapping)
    expect(() =>
      sumDecisionFeedCosts(
        [
          result,
          {
            ...result,
            source: { ...result.source, sourceRevision: '2', payloadHash: 'b'.repeat(64) },
          },
        ],
        { kind: 'organization' },
      ),
    ).toThrow()
    expect(() =>
      sumDecisionFeedCosts([result, { ...result, economicEventKey: 'other', currency: 'USD' }], {
        kind: 'organization',
      }),
    ).toThrow()
    expect(() =>
      evaluateDecisionFeedMapping(
        {
          ...billing(),
          operation: 'cancel',
          supersedes: { sourceRecordKey: 'x', sourceRevision: '0' },
        },
        mapping,
      ),
    ).toThrow()
  })
  it('누락한 통화·원가 기준과 빈 원천을0원 합계로 반환하지 않는다', () => {
    const result = evaluateDecisionFeedMapping(billing(), mapping)
    expect(() => sumDecisionFeedCosts([], { kind: 'organization' })).toThrow()
    expect(() =>
      sumDecisionFeedCosts([{ ...result, currency: null }], { kind: 'organization' }),
    ).toThrow()
    expect(() =>
      sumDecisionFeedCosts([{ ...result, recognitionBasis: null }], { kind: 'organization' }),
    ).toThrow()
  })
  it('기간 경계와 최소 단위가 맞지 않으면 임의로 나누거나 반올림하지 않는다', () => {
    const split = {
      ...mapping,
      segments: [
        { ...mapping.segments[0]!, period: { ...period, end: '2026-09-15T00:00:00.000Z' } },
        { ...mapping.segments[0]!, period: { ...period, start: '2026-09-15T00:00:00.000Z' } },
      ],
    }
    expect(evaluateDecisionFeedMapping(billing(), split)).toMatchObject({
      status: 'period_mismatch',
      unallocatedValue: '100',
    })
    expect(evaluateDecisionFeedMapping(billing('0.5'), mapping)).toMatchObject({
      status: 'rounding_mismatch',
      unallocatedValue: '0.5',
    })
  })
})
