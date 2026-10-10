import { describe, expect, it } from 'vitest'
import {
  decomposeDecisionCostDrivers,
  decisionCostTrend,
  type DecisionCostDriverInput,
} from '@/domain/enterprise/decision-cost-drivers'
import { ORG_ID } from '../../../support/platform-db'

const period = { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' }
const pin = { kind: 'input_snapshot' as const, id: 'snapshot-1', payloadHash: 'a'.repeat(64) }
function input(): DecisionCostDriverInput {
  return {
    currency: 'KRW',
    opening: { amount: '9000000', complete: true },
    closing: { amount: '11000000', complete: true },
    groups: [
      {
        key: 'requests',
        fixedCost: '1000000',
        retryRepresentation: 'separate',
        cacheRepresentation: 'separate',
        models: [
          {
            key: 'a',
            inputTokensPerRequest: '1000000',
            outputTokensPerRequest: '0',
            inputPerMillion: '100000',
            outputPerMillion: null,
            cacheReadPerMillion: '0',
          },
          {
            key: 'b',
            inputTokensPerRequest: '1000000',
            outputTokensPerRequest: '0',
            inputPerMillion: '120000',
            outputPerMillion: null,
            cacheReadPerMillion: '0',
          },
        ],
        before: {
          requests: '80',
          modelShares: { a: '1', b: '0' },
          retryRequests: { a: '0', b: '0' },
          cachedInputTokens: { a: '0', b: '0' },
        },
        after: {
          requests: '100',
          modelShares: { a: '0.8', b: '0.2' },
          retryRequests: { a: '3', b: '0' },
          cachedInputTokens: { a: '7000000', b: '0' },
        },
        factorSources: { throughput: [pin], model_mix: [pin], retry: [pin], cache: [pin] },
      },
    ],
  }
}
describe('고정 API 입력의 비용 변화 분해', () => {
  it('공통 API 산식의 순차 대체로 독립 oracle과 보존식을 계산한다', () => {
    const result = decomposeDecisionCostDrivers(input())
    expect(result.steps.map((v) => v.amount)).toEqual(['2000000', '400000', '300000', '-700000'])
    expect(result.residual).toBe('0')
    expect(result.reconstructedClosing).toBe('11000000')
    expect(result.causalAttribution).toBe(false)
  })
  it('고정 입력 수요를 바꾸면 oracle 외의 값도 실제로 재계산한다', () => {
    const value = input()
    value.groups[0]!.after.requests = '120'
    value.closing.amount = '13080000'
    const result = decomposeDecisionCostDrivers(value)
    expect(result.steps.map((v) => v.amount)).toEqual(['4000000', '480000', '300000', '-700000'])
    expect(result.residual).toBe('0')
  })
  it('원천이 없는 요인은 null이며 그 미설명 차이는 잔차에 남는다', () => {
    const value = input()
    value.groups[0]!.factorSources.cache = []
    const result = decomposeDecisionCostDrivers(value)
    expect(result.steps[3]).toMatchObject({ amount: null, reasonCodes: ['SOURCE_UNAVAILABLE'] })
    expect(result.residual).toBe('-700000')
    expect(result.reconstructedClosing).toBe('11000000')
  })
  it('모델 구성에 포함한 cache를 별도로 중복 계산하지 않는다', () => {
    const value = input()
    value.groups[0]!.cacheRepresentation = 'included_in_model_mix'
    value.groups[0]!.after.retryRequests = { a: '0', b: '0' }
    value.closing.amount = '10700000'
    const result = decomposeDecisionCostDrivers(value)
    expect(result.steps.map((v) => v.amount)).toEqual(['2000000', '-300000', '0', null])
    expect(result.steps[3]!.reasonCodes).toContain('ALREADY_INCLUDED')
    expect(result.residual).toBe('0')
  })
  it('처리량에 포함한 재시도를 다시 과금하지 않는다', () => {
    const value = input()
    value.groups[0]!.retryRepresentation = 'included_in_throughput'
    value.closing.amount = '10700000'
    const result = decomposeDecisionCostDrivers(value)
    expect(result.steps[2]).toMatchObject({ amount: null, reasonCodes: ['ALREADY_INCLUDED'] })
    expect(result.residual).toBe('0')
  })
  it('부분 총액은 부분합을 보존하고 전체 잔차를 꾸미지 않는다', () => {
    const value = input()
    value.closing.complete = false
    const result = decomposeDecisionCostDrivers(value)
    expect(result.closing).toBeNull()
    expect(result.closingKnownPartial).toBe('11000000')
    expect(result.residual).toBeNull()
    expect(result.reconstructedClosing).toBeNull()
  })
  it('미산정 총액과 미확인 단가는 0으로 채우지 않는다', () => {
    const value = input()
    value.opening.amount = null
    value.opening.complete = false
    value.groups[0]!.models[0]!.inputPerMillion = null
    const result = decomposeDecisionCostDrivers(value)
    expect(result.opening).toBeNull()
    expect(result.steps.every((v) => v.amount === null)).toBe(true)
    expect(result.residual).toBeNull()
  })
  it('음수 수요와 구성 합 불일치와 중복 집단을 거부한다', () => {
    const value = input()
    value.groups[0]!.after.requests = '-1'
    expect(() => decomposeDecisionCostDrivers(value)).toThrow()
    const mix = input()
    mix.groups[0]!.after.modelShares!.a = '0.7'
    expect(() => decomposeDecisionCostDrivers(mix)).toThrow()
    const duplicate = input()
    duplicate.groups.push(duplicate.groups[0]!)
    expect(() => decomposeDecisionCostDrivers(duplicate)).toThrow()
  })
  it('음수 credit 총액의 실제 변화와 소수 보존을 허용한다', () => {
    const value = input()
    value.opening.amount = '-0.1'
    value.closing.amount = '-0.3'
    value.groups = []
    const result = decomposeDecisionCostDrivers(value)
    expect(result.residual).toBe('-0.2')
    expect(result.reconstructedClosing).toBe('-0.3')
  })
})
describe('관측·전망·부분 기간 비용 추이', () => {
  const basis = {
    organizationId: ORG_ID,
    dataMode: 'demo' as const,
    serviceId: ORG_ID,
    currency: 'KRW',
    recognitionBasis: 'period_cost' as const,
    scopeKey: 'direct_api',
    period,
  }
  const observed = () => ({
    ...basis,
    key: 'observed',
    kind: 'observed' as const,
    representation: 'invoiced_cost' as const,
    coveredPeriod: { ...period, end: '2026-09-16T00:00:00Z' },
    dataThrough: '2026-09-16T00:00:00Z',
    amount: '100',
    complete: false,
    pins: [pin],
  })
  it('부분 관측 금액과 전망을 분리하고 실제 월 합계로 더하지 않는다', () => {
    const result = decisionCostTrend([
      observed(),
      {
        ...observed(),
        key: 'forecast',
        kind: 'forecast',
        representation: 'forecast',
        coveredPeriod: { ...period, start: '2026-09-16T00:00:00Z' },
        dataThrough: null,
        amount: '120',
        complete: true,
      },
    ])
    expect(result[0]).toMatchObject({ amount: null, knownPartial: '100', partialPeriod: true })
    expect(result[1]).toMatchObject({ amount: '120', kind: 'forecast', partialPeriod: true })
  })
  it('겹치는 동일 관측 기간과 원천 없는 금액과 미래 관측을 거부한다', () => {
    expect(() => decisionCostTrend([observed(), { ...observed(), key: 'other' }])).toThrow()
    expect(() => decisionCostTrend([{ ...observed(), pins: [] }])).toThrow()
    expect(() =>
      decisionCostTrend([{ ...observed(), dataThrough: '2026-09-10T00:00:00Z' }]),
    ).toThrow()
  })
  it('미확인 수집 범위 끝은 null로 유지하고 고정 원천 기간을 바꾸지 않는다', () => {
    const point = { ...observed(), dataThrough: null }
    const result = decisionCostTrend([point])[0]!
    expect(result.dataThrough).toBeNull()
    expect(result.coveredPeriod).toEqual(point.coveredPeriod)
    expect(result.knownPartial).toBe('100')
  })
})
