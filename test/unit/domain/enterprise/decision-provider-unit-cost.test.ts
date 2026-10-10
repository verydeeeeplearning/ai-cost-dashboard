import { describe, expect, it } from 'vitest'
import {
  calculateDecisionProviderCost,
  compareDecisionProviderCostScopes,
  type DecisionProviderCostInput,
} from '@/domain/enterprise/decision-provider-unit-cost'
import { priceRevisionInput } from '../../../support/price-revision'
import { usd } from '../../../support/values'

const period = {
  start: '2026-10-01T00:00:00+09:00',
  end: '2026-11-01T00:00:00+09:00',
  timeZone: 'Asia/Seoul',
}
const scope = {
  supportPlan: 'standard',
  includedResourceIds: ['compute', 'power'],
  power: 'included' as const,
  taxes: 'excluded' as const,
}
type Mutable<T> = { -readonly [K in keyof T]: T[K] }
type TestInput = Omit<Mutable<DecisionProviderCostInput>, 'selection'> & {
  selection: Mutable<DecisionProviderCostInput['selection']>
}
function gpu(): TestInput {
  return {
    period,
    currency: 'USD',
    temporalPolicy: 'effective_period',
    scope,
    usage: {
      kind: 'gpu',
      units: '2',
      gpusPerUnit: 8,
      billingPeriod: 'hour',
      months: '1',
      hoursPerMonth: '744',
      pricingCondition: 'on_demand',
    },
    selection: {
      query: {
        scope: { kind: 'public' },
        modelId: null,
        optionId: 'gpu-a',
        provider: '시험 공급자',
        channel: 'gpu_rental',
        region: 'ap-northeast-2',
        valuationDate: '2026-10-01',
      },
      revisions: [
        priceRevisionInput({
          id: 'eight-gpu-hour',
          modelId: null,
          optionId: 'gpu-a',
          provider: '시험 공급자',
          channel: 'gpu_rental',
          region: 'ap-northeast-2',
          dimension: 'gpu_hour',
          unitQuantity: '1',
          rate: '24',
          conditions: { gpusPerUnit: 8, billingPeriod: 'hour' },
        }),
      ],
    },
  }
}
function api(): TestInput {
  const prices = [
    ['input_token', '0.002'],
    ['output_token', '0.006'],
    ['cache_read', '0.0005'],
    ['cache_write', '0.0025'],
  ] as const
  return {
    period,
    currency: 'USD',
    temporalPolicy: 'effective_period',
    scope,
    usage: {
      kind: 'api',
      tokens: {
        input_token: '1000000',
        output_token: '200000',
        cache_read: '500000',
        cache_write: '100000',
      },
      requests: null,
      batch: false,
      contextTokens: 1000,
      cacheTtlSeconds: 300,
    },
    selection: {
      query: {
        scope: { kind: 'public' },
        modelId: 'gpt-4-1',
        optionId: 'api-gpt-4-1',
        provider: 'OpenAI',
        channel: 'native_api',
        region: null,
        valuationDate: '2026-10-01',
      },
      revisions: prices.map(([dimension, rate]) =>
        priceRevisionInput({ id: dimension, dimension, unitQuantity: '1000', rate }),
      ),
    },
  }
}

describe('의사결정의 GPU·API 원문 과금 단위', () => {
  it('DBE-11: 8 GPU 구성 가격을 두 인스턴스의 744시간에 한 번만 곱합니다', () => {
    const result = calculateDecisionProviderCost(gpu())
    expect(result.subtotal).toEqual({ status: 'calculated', value: usd('35712') })
    expect(result.lines[0]).toMatchObject({
      quantity: '1488',
      unit: 'instance_hour',
      normalizedRate: '24',
      normalizedUnitQuantity: '1',
      original: { rate: '24', unitQuantity: '1', gpusPerUnit: 8 },
      price: { id: 'eight-gpu-hour', contentHash: 'a'.repeat(64) },
    })
    expect(result.claims).toEqual({
      fullTca: false,
      cashSavings: false,
      customerQuality: false,
      contractConfirmed: false,
    })
  })
  it('GPU당 가격과 구성당 가격이 같은 총액을 만들며 원문 단위는 다르게 보존합니다', () => {
    const input = gpu()
    input.selection.revisions = [
      priceRevisionInput({
        ...input.selection.revisions[0],
        rate: '3',
        conditions: { billingPeriod: 'hour' },
      }),
    ]
    const result = calculateDecisionProviderCost(input)
    expect(result.subtotal).toEqual({ status: 'calculated', value: usd('35712') })
    expect(result.lines[0]).toMatchObject({
      quantity: '11904',
      unit: 'gpu_hour',
      normalizedRate: '3',
    })
  })
  it('월 과금은 선언한 개월만 사용하고 시간 과금에 730시간을 임의 적용하지 않습니다', () => {
    const input = gpu()
    if (input.usage.kind !== 'gpu') throw new Error('fixture')
    input.usage = { ...input.usage, billingPeriod: 'month', months: '3', hoursPerMonth: null }
    input.period = { ...period, end: '2027-01-01T00:00:00+09:00' }
    input.selection.revisions = [
      priceRevisionInput({
        ...input.selection.revisions[0],
        dimension: 'gpu_month',
        rate: '2000',
        conditions: { billingPeriod: 'month', gpusPerUnit: 8 },
      }),
    ]
    expect(calculateDecisionProviderCost(input).subtotal).toEqual({
      status: 'calculated',
      value: usd('12000'),
    })
    const hourly = gpu()
    if (hourly.usage.kind !== 'gpu') throw new Error('fixture')
    hourly.usage = { ...hourly.usage, hoursPerMonth: null }
    expect(calculateDecisionProviderCost(hourly).subtotal).toMatchObject({
      status: 'unknown',
      missingFields: ['hoursPerMonth'],
    })
  })
  it('토큰의 입력·출력·캐시를 중복 없이 더하고 1천 토큰 단가의 변환을 추적합니다', () => {
    const result = calculateDecisionProviderCost(api())
    // 1M/1000×.002 + .2M/1000×.006 + .5M/1000×.0005 + .1M/1000×.0025
    expect(result.subtotal).toEqual({ status: 'calculated', value: usd('3.7') })
    expect(result.lines[0]).toMatchObject({
      normalizedRate: '2',
      normalizedUnitQuantity: '1000000',
      original: { rate: '0.002', unitQuantity: '1000' },
      quantity: '1000000',
    })
    expect(result.lines.map((line) => line.dimension)).toEqual([
      'input_token',
      'output_token',
      'cache_read',
      'cache_write',
    ])
  })
  it('사용한 캐시 가격이 없으면 확인한 부분합만 보존합니다', () => {
    const input = api()
    input.selection.revisions = input.selection.revisions.filter(
      (v) => v.dimension !== 'cache_read',
    )
    expect(calculateDecisionProviderCost(input).subtotal).toMatchObject({
      status: 'unknown',
      knownPartial: usd('3.45'),
    })
  })
  it('명시적 0과 알 수 없는 사용량을 구분합니다', () => {
    const input = api()
    if (input.usage.kind !== 'api') throw new Error('fixture')
    input.selection.revisions = []
    input.usage = {
      ...input.usage,
      tokens: { input_token: '0', output_token: '0', cache_read: '0', cache_write: '0' },
    }
    expect(calculateDecisionProviderCost(input).subtotal).toEqual({
      status: 'calculated',
      value: usd('0'),
    })
    input.usage = { ...input.usage, tokens: { ...input.usage.tokens, cache_read: null } }
    expect(calculateDecisionProviderCost(input).subtotal).toMatchObject({
      status: 'unknown',
      missingFields: ['cache_read.quantity'],
    })
  })
  it('배치·캐시 TTL·컨텍스트 조건을 맞추지 못한 가격은 일반 가격으로 대체하지 않습니다', () => {
    for (const conditions of [
      { batch: true },
      { cacheTtlSeconds: 3600 },
      { contextTokens: { from: 2000, until: null } },
    ]) {
      const input = api()
      input.selection.revisions = input.selection.revisions.map((p) => ({ ...p, conditions }))
      expect(calculateDecisionProviderCost(input).subtotal.status).toBe('unknown')
    }
  })
  it('확인한 요청별 부가 요금을 더하고 요청 수 미확인을 숨기지 않습니다', () => {
    const input = api()
    if (input.usage.kind !== 'api') throw new Error('fixture')
    input.selection.revisions = [
      ...input.selection.revisions,
      priceRevisionInput({ id: 'request', dimension: 'request', unitQuantity: '1000', rate: '1' }),
    ]
    expect(calculateDecisionProviderCost(input).subtotal).toMatchObject({
      status: 'unknown',
      knownPartial: usd('3.7'),
    })
    input.usage = { ...input.usage, requests: '1000' }
    expect(calculateDecisionProviderCost(input).subtotal).toEqual({
      status: 'calculated',
      value: usd('4.7'),
    })
  })
  it('요청 요금의 조건을 맞추지 못해도 부가 요금이 없는 것으로 처리하지 않습니다', () => {
    const input = api()
    input.selection.revisions = [
      ...input.selection.revisions,
      priceRevisionInput({
        id: 'request',
        dimension: 'request',
        rate: '1',
        conditions: { contextTokens: { from: 2000, until: null } },
      }),
    ]
    expect(calculateDecisionProviderCost(input).subtotal).toMatchObject({
      status: 'unknown',
      knownPartial: usd('3.7'),
    })
  })
  it('평가 기간 중 끝나는 효력일과 스냅숏 추정 정책을 구분합니다', () => {
    const input = gpu()
    input.selection.revisions = [{ ...input.selection.revisions[0]!, effectiveUntil: '2026-10-15' }]
    expect(calculateDecisionProviderCost(input).subtotal).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_PERIOD_NOT_COVERED',
    })
    input.temporalPolicy = 'snapshot_reference'
    expect(calculateDecisionProviderCost(input)).toMatchObject({
      subtotal: { status: 'calculated' },
      warnings: expect.arrayContaining(['SNAPSHOT_ASSUMPTION_REQUIRED']),
    })
  })
  it('원통화 금액을 보존하고 환율 없는 다른 통화의 합계를 계산하지 않습니다', () => {
    const input = gpu()
    input.selection.revisions = [
      { ...input.selection.revisions[0]!, currency: 'KRW', rate: '24000' },
    ]
    const result = calculateDecisionProviderCost(input)
    expect(result.lines[0]?.cost).toMatchObject({
      status: 'calculated',
      value: { currency: 'KRW' },
    })
    expect(result.subtotal).toMatchObject({ status: 'unknown', reasonCode: 'FX_REQUIRED' })
  })
  it('약정의 사용료 부분합과 선납·잔여 계약 의무를 구분합니다', () => {
    const input = gpu()
    if (input.usage.kind !== 'gpu') throw new Error('fixture')
    input.usage = { ...input.usage, pricingCondition: 'reserved_1_year' }
    input.selection.query = { ...input.selection.query, commitmentMonths: 12 }
    input.selection.revisions = [
      {
        ...input.selection.revisions[0]!,
        conditions: {
          billingPeriod: 'hour',
          gpusPerUnit: 8,
          commitmentMonths: 12,
          upfrontAmount: '1000',
        },
      },
    ]
    expect(calculateDecisionProviderCost(input)).toMatchObject({
      subtotal: { status: 'calculated', value: usd('35712') },
      warnings: expect.arrayContaining(['COMMITMENT_OBLIGATION_SEPARATE']),
      lines: [{ upfrontPerUnit: '1000', commitmentMonths: 12 }],
    })
  })
  it('지원·포함 자원·지역·약정이 다른 대안은 같은 조건의 가격 순위가 아닙니다', () => {
    const left = calculateDecisionProviderCost(gpu()),
      input = gpu()
    input.scope = { ...scope, supportPlan: 'premium' }
    expect(
      compareDecisionProviderCostScopes(left, calculateDecisionProviderCost(input)),
    ).toMatchObject({ status: 'different', differences: ['SUPPORT_PLAN_DIFFERENT'] })
    input.scope = { ...scope, supportPlan: null }
    expect(
      compareDecisionProviderCostScopes(left, calculateDecisionProviderCost(input)).status,
    ).toBe('unknown')
    expect(
      compareDecisionProviderCostScopes(left, calculateDecisionProviderCost(gpu())).status,
    ).toBe('same')
  })
  it('속성 순서와 숫자 표기만 다른 동일 사용량은 비교를 막지 않습니다', () => {
    const input = api()
    if (input.usage.kind !== 'api') throw new Error('fixture')
    input.usage = {
      ...input.usage,
      tokens: {
        cache_write: '100000.0',
        cache_read: '500000',
        output_token: '200000',
        input_token: '1000000',
      },
    }
    expect(
      compareDecisionProviderCostScopes(
        calculateDecisionProviderCost(api()),
        calculateDecisionProviderCost(input),
      ).status,
    ).toBe('same')
  })
  it('음수·과도한 수량·무효 구성과 원문 변환 정밀도 손실을 거부합니다', () => {
    const input = gpu()
    if (input.usage.kind !== 'gpu') throw new Error('fixture')
    const usage = input.usage
    for (const units of ['-1', '1.5', '1'.repeat(41)])
      expect(() =>
        calculateDecisionProviderCost({ ...input, usage: { ...usage, units } }),
      ).toThrow()
    input.selection.revisions = [{ ...input.selection.revisions[0]!, unitQuantity: '3', rate: '1' }]
    expect(calculateDecisionProviderCost(input).subtotal).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })
  it('양수 사용료가 정밀도 밖에서 0으로 사라지면 무료로 표시하지 않습니다', () => {
    const input = api()
    if (input.usage.kind !== 'api') throw new Error('fixture')
    input.usage = {
      ...input.usage,
      tokens: { input_token: '1', output_token: '0', cache_read: '0', cache_write: '0' },
    }
    input.selection.revisions = [
      priceRevisionInput({ id: 'tiny', rate: '0.000000000001', unitQuantity: '1000000' }),
    ]
    expect(calculateDecisionProviderCost(input).subtotal).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_PRECISION_UNSUPPORTED',
    })
  })
  it('미확인 지원 문구와 GPU 상품 구성이 다른 경우에 동일 비교로 표시하지 않습니다', () => {
    const baseline = gpu(),
      input = gpu()
    input.scope = { ...scope, supportPlan: 'unknown' }
    expect(
      compareDecisionProviderCostScopes(
        calculateDecisionProviderCost(baseline),
        calculateDecisionProviderCost(input),
      ).status,
    ).toBe('unknown')
    input.scope = scope
    input.selection.query = { ...input.selection.query, optionId: 'different-gpu' }
    input.selection.revisions = [{ ...input.selection.revisions[0]!, optionId: 'different-gpu' }]
    expect(
      compareDecisionProviderCostScopes(
        calculateDecisionProviderCost(baseline),
        calculateDecisionProviderCost(input),
      ),
    ).toMatchObject({ status: 'different', differences: ['GPU_CONFIGURATION_DIFFERENT'] })
  })
  it('공개 가격을 조직 계약으로 자동 대체하지 않고 다른 시장의 요청 요금을 섞지 않습니다', () => {
    const input = api()
    input.selection.query = {
      ...input.selection.query,
      scope: { kind: 'organization', organizationId: 'org-a' },
      contractPolicy: 'contract_required',
    }
    expect(calculateDecisionProviderCost(input).subtotal.status).toBe('unknown')
    const publicInput = api()
    publicInput.selection.revisions = [
      ...publicInput.selection.revisions,
      priceRevisionInput({
        id: 'other-request',
        dimension: 'request',
        rate: '1000',
        provider: '다른 공급자',
      }),
    ]
    expect(calculateDecisionProviderCost(publicInput).subtotal).toEqual({
      status: 'calculated',
      value: usd('3.7'),
    })
  })
  it('종료일을 제외한 서울 시간대 기간과 배치 전용 단가를 적용합니다', () => {
    const input = gpu()
    input.selection.revisions = [{ ...input.selection.revisions[0]!, effectiveUntil: '2026-11-01' }]
    expect(calculateDecisionProviderCost(input).subtotal.status).toBe('calculated')
    const batch = api()
    if (batch.usage.kind !== 'api') throw new Error('fixture')
    batch.usage = { ...batch.usage, batch: true }
    batch.selection.revisions = batch.selection.revisions.map((p) => ({
      ...p,
      conditions: { batch: true, cacheTtlSeconds: 300 },
    }))
    expect(calculateDecisionProviderCost(batch).subtotal).toEqual({
      status: 'calculated',
      value: usd('3.7'),
    })
  })
})
