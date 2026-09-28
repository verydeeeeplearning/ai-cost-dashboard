import { describe, expect, it } from 'vitest'
import { createApiOption, createGpuOption } from '@/domain/entities/deployment-option'
import { createWorkload } from '@/domain/entities/workload'
import {
  priceRevisionOf,
  type PriceConditions,
  type PriceDimension,
  type PriceRevision,
} from '@/domain/platform/catalog/price-revision'
import type { PriceQuery } from '@/domain/platform/catalog/resolve-price'
import { calculateApiOptionCost, type ApiBillingMix } from '@/domain/services/api-cost'
import { buildDeploymentMix } from '@/domain/services/mix'
import { applyExperiments } from '@/domain/services/experiment'
import { apiMonthlyCostDetailAt, monthlyCostsAt } from '@/domain/services/crossover'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { apiOptionProps, gpuOptionProps, workloadProps } from '../../../support/builders'
import { priceRevisionInput } from '../../../support/price-revision'
import { d } from '../../../support/values'

const query = {
  scope: { kind: 'public' as const },
  modelId: 'gpt-4-1',
  optionId: 'api-gpt-4-1',
  provider: 'OpenAI',
  channel: 'native_api',
  region: null,
  valuationDate: '2026-09-28',
}

function price(
  dimension: PriceDimension,
  rate: string,
  conditions: PriceConditions = {},
  overrides: Partial<PriceRevision> = {},
) {
  return priceRevisionOf(
    priceRevisionInput({
      id: dimension + (conditions.batch ? '-batch' : '') + '-' + rate.replace('.', '-'),
      logicalKey: dimension,
      dimension,
      rate,
      unitQuantity: '1000000',
      conditions,
      ...overrides,
    }),
  )
}

function option(
  revisions: readonly PriceRevision[],
  selection: Omit<PriceQuery, 'dimension'> = query,
) {
  return createApiOption(
    apiOptionProps({
      id: query.optionId,
      pricing: { inputPerMillion: d('99'), outputPerMillion: d('99') },
      recurringCosts: [],
      priceSelection: { query: selection, revisions },
    }),
  )
}

function run(
  revisions: readonly PriceRevision[],
  extra: {
    readonly inputTokensPerRequest?: ReturnType<typeof d>
    readonly cacheTtlSeconds?: number
    readonly billing?: ApiBillingMix
  } = {},
) {
  return calculateApiOptionCost(
    option(revisions),
    [{ key: 'work', volume: tokenVolume(d('1000000'), d('1000000')), ...extra }],
    d('1'),
  )
}

describe('가격 개정을 실제 API 비용에 적용', () => {
  it('대안 A가 대안 B의 가격 선택과 후보를 자기 계산 가격으로 사용할 수 없다', () => {
    const api = option([price('input_token', '2'), price('output_token', '8')])
    expect(() => createApiOption({ ...api, id: 'other-api' })).toThrow()
  })

  it.each(['1000000', '0'])(
    '지원하지 않는 API 선납 조건은 토큰 수 %s에서도 비용을 누락하지 않는다',
    (tokens) => {
      const api = option(
        [
          price('input_token', '2', { commitmentMonths: 1, upfrontAmount: '120' }),
          price('output_token', '8'),
        ],
        { ...query, commitmentMonths: 1 },
      )
      const result = calculateApiOptionCost(
        api,
        [{ key: 'work', volume: tokenVolume(d(tokens), d(tokens)) }],
        d('1'),
      )
      expect(result.total).toMatchObject({
        status: 'unknown',
        reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
      })
    },
  )

  it('컨텍스트 감소 실험은 요청당 입력 조건도 줄여 변경된 가격 구간을 선택한다', () => {
    const short = { contextTokens: { from: 0, until: 200000 } }
    const long = { contextTokens: { from: 200000, until: null } }
    const api = option([
      price('input_token', '2', short),
      price('output_token', '8', short),
      price('input_token', '4', long),
      price('output_token', '12', long),
    ])
    const base = workloadProps({ id: 'work' })
    const workload = createWorkload({
      ...base,
      demandProfile: { ...base.demandProfile, inputTokensPerRequest: d('200000') },
    })
    const experiment = applyExperiments(
      {
        workloads: [workload],
        options: [api],
        periods: [{ periodId: 'p1', months: d('1'), employees: d('10') }],
        demands: [
          {
            workloadId: workload.id,
            periodId: 'p1',
            monthly: tokenVolume(d('1000000'), d('1000000')),
            users: d('1'),
          },
        ],
        selection: { [workload.id]: api.id },
      },
      [{ kind: 'context_reduction', workloadIds: [workload.id], reduction: d('0.5') }],
    )
    const total = buildDeploymentMix(experiment.input).periods[0]!.total
    if (total.status !== 'calculated') throw new Error('산정 값이 필요하다.')
    expect(total.value.amount.toString()).toBe('9')
    expect(workload.demandProfile.inputTokensPerRequest.toString()).toBe('200000')
  })

  it.each([
    { requests: '10', topShare: '0.6', rate: '0.05', input: '1000000', expected: '10.5' },
    {
      requests: '0.000000000001',
      topShare: '0.5',
      rate: '1000000000000',
      input: '0',
      expected: '1',
    },
  ])(
    '모델 구성 실험은 요청 수 %s를 나누고 요청당 비용을 중복하거나 버리지 않는다',
    ({ requests, topShare, rate, input, expected }) => {
      const api = option([
        price('input_token', '2'),
        price('output_token', '8'),
        price('request', rate, {}, { unitQuantity: '1' }),
      ])
      const routed = createApiOption({
        ...api,
        id: 'api-second',
        qualityTier: 'basic',
        priceSelection: {
          query: { ...api.priceSelection!.query, optionId: 'api-second' },
          revisions: api.priceSelection!.revisions.map((price) => ({
            ...price,
            optionId: 'api-second',
            id: price.id + '-second',
          })),
        },
      })
      const workload = createWorkload(workloadProps({ id: 'work' }))
      const experiment = applyExperiments(
        {
          workloads: [workload],
          options: [api, routed],
          periods: [{ periodId: 'p1', months: d('1'), employees: d('10') }],
          demands: [
            {
              workloadId: workload.id,
              periodId: 'p1',
              monthly: tokenVolume(d(input), d(input)),
              users: d('1'),
              monthlyRequests: d(requests),
            },
          ],
          selection: { [workload.id]: api.id },
        },
        [
          {
            kind: 'model_routing',
            workloadIds: [workload.id],
            topShare: d(topShare),
            routedOptionId: routed.id,
          },
        ],
      )
      expect(experiment.input.demands).toHaveLength(2)
      const count = experiment.input.demands.reduce(
        (sum, demand) => sum.plus(demand.monthlyRequests!),
        d('0'),
      )
      expect(count.toString()).toBe(requests)
      const total = buildDeploymentMix(experiment.input).periods[0]!.total
      if (total.status !== 'calculated') throw new Error('산정 값이 필요하다.')
      expect(total.value.amount.toString()).toBe(expected)
    },
  )

  it('평균 컨텍스트의 소수부를 부동소수점으로 반올림해 다른 가격 구간을 선택하지 않는다', () => {
    const short = { contextTokens: { from: 0, until: 200000 } }
    const long = { contextTokens: { from: 200000, until: null } }
    const result = run(
      [
        price('input_token', '2', short),
        price('output_token', '8', short),
        price('input_token', '4', long),
        price('output_token', '12', long),
      ],
      { inputTokensPerRequest: d('199999.999999999999') },
    )
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it('같은 개정 ID의 조건을 두 후보로 바꾸어 미확인 참조를 만들 수 없다', () => {
    const first = price(
      'input_token',
      '2',
      { contextTokens: { from: 0, until: 200000 } },
      { id: 'same-id' },
    )
    const second = price(
      'input_token',
      '2',
      { contextTokens: { from: 200000, until: null } },
      { id: 'same-id' },
    )
    expect(() => option([first, second])).toThrow()
  })

  it('양수인 원문 가격이 USD 환산 정밀도 아래에서 0으로 바뀌면 무료 가격으로 계산하지 않는다', () => {
    const api = option(
      [
        price(
          'input_token',
          '0.000000000001',
          {},
          { currency: 'KRW', conversionFxRevisionId: 'fixed-fx' },
        ),
        price('output_token', '8'),
      ],
      {
        ...query,
        conversionRates: [{ revisionId: 'fixed-fx', currency: 'KRW', perUsd: d('1400') }],
      },
    )
    const result = calculateApiOptionCost(
      api,
      [{ key: 'work', volume: tokenVolume(d('1000000'), d('1000000')) }],
      d('1'),
    )
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
    if (result.total.status === 'unknown')
      expect(result.total.knownPartial?.amount.toString()).toBe('8')
  })

  it('양수인 원문 선납액이 USD 환산 정밀도 아래에서 사라지면 계산 가능한 가격으로 반환하지 않는다', () => {
    const api = option(
      [
        price(
          'input_token',
          '5600',
          { commitmentMonths: 1, upfrontAmount: '0.000000000001' },
          {
            currency: 'KRW',
            conversionFxRevisionId: 'fixed-fx',
          },
        ),
        price('output_token', '8'),
      ],
      {
        ...query,
        commitmentMonths: 1,
        conversionRates: [{ revisionId: 'fixed-fx', currency: 'KRW', perUsd: d('1400') }],
      },
    )
    const result = calculateApiOptionCost(
      api,
      [{ key: 'work', volume: tokenVolume(d('1000000'), d('1000000')) }],
      d('1'),
    )
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it('실제 조합 계산은 업무의 요청당 컨텍스트를 가격 선택에 전달한다', () => {
    const short = { contextTokens: { from: 0, until: 200000 } }
    const long = { contextTokens: { from: 200000, until: null } }
    const api = option([
      price('input_token', '2', short),
      price('output_token', '8', short),
      price('input_token', '4', long),
      price('output_token', '12', long),
    ])
    const workloads = [199999, 200000].map((length, index) => {
      const base = workloadProps({ id: 'work-' + index })
      return createWorkload({
        ...base,
        demandProfile: { ...base.demandProfile, inputTokensPerRequest: d(String(length)) },
      })
    })
    const result = buildDeploymentMix({
      workloads,
      options: [api],
      periods: [{ periodId: 'p1', months: d('1'), employees: d('10') }],
      demands: workloads.map(({ id }) => ({
        workloadId: id,
        periodId: 'p1',
        monthly: tokenVolume(d('1000000'), d('1000000')),
        users: d('1'),
      })),
      selection: Object.fromEntries(workloads.map(({ id }) => [id, api.id])),
    })
    const total = result.periods[0]!.total
    if (total.status !== 'calculated') throw new Error('산정 값이 필요하다.')
    expect(total.value.amount.toString()).toBe('26')
  })

  it('전환 지점의 월 비용과 근거도 컨텍스트가 다른 업무를 각각 계산한다', () => {
    const short = { contextTokens: { from: 0, until: 200000 } }
    const long = { contextTokens: { from: 200000, until: null } }
    const api = option([
      price('input_token', '2', short),
      price('output_token', '8', short),
      price('input_token', '4', long),
      price('output_token', '12', long),
    ])
    const usageMix = [199999, 200000].map((length, index) => ({
      key: 'work-' + index,
      weight: d('1'),
      demandProfile: {
        inputTokensPerRequest: d(String(length)),
        outputTokensPerRequest: d(String(length)),
      },
    }))
    const total = monthlyCostsAt(
      {
        api,
        selfHost: createGpuOption(gpuOptionProps()),
        inputShare: d('0.5'),
        usageMix,
      },
      d('4000000'),
    ).api
    if (total.status !== 'calculated') throw new Error('산정 값이 필요하다.')
    expect(total.value.amount.toString()).toBe('26')
    const detail = apiMonthlyCostDetailAt(api, d('0.5'), d('4000000'), usageMix)
    expect(detail.cost).toEqual(total)
    expect(
      detail.evidence.filter(({ formulaId }) => formulaId === 'api.price_revision_cost'),
    ).toHaveLength(2)
  })

  it('요청당 비용은 실제 요청 수에 적용하며 토큰 가격만으로 누락하지 않는다', () => {
    const api = option([
      price('input_token', '2'),
      price('output_token', '8'),
      price('request', '0.05', {}, { unitQuantity: '1' }),
    ])
    const result = calculateApiOptionCost(
      api,
      [
        {
          key: 'work',
          volume: tokenVolume(d('1000000'), d('1000000')),
          requests: d('10'),
        },
      ],
      d('1'),
    )
    if (result.total.status !== 'calculated') throw new Error('산정 값이 필요하다.')
    expect(result.total.value.amount.toString()).toBe('10.5')
  })

  it('요청 수가 없는 요청당 비용은 미산정이고 확인된 토큰 비용을 보존한다', () => {
    const result = run([
      price('input_token', '2'),
      price('output_token', '8'),
      price('request', '0.05', {}, { unitQuantity: '1' }),
    ])
    expect(result.total).toMatchObject({ status: 'unknown', reasonCode: 'MISSING_REQUEST_COUNT' })
    if (result.total.status === 'unknown')
      expect(result.total.knownPartial?.amount.toString()).toBe('10')
  })

  it('한 대안을 사용하는 업무의 요청당 컨텍스트 구간을 각각 선택하고 실제 금액을 더한다', () => {
    const short = { contextTokens: { from: 0, until: 200000 } }
    const long = { contextTokens: { from: 200000, until: null } }
    const api = option([
      price('input_token', '2', short),
      price('output_token', '8', short),
      price('input_token', '4', long),
      price('output_token', '12', long),
    ])
    const volume = tokenVolume(d('1000000'), d('1000000'))
    const result = calculateApiOptionCost(
      api,
      [
        { key: 'short-work', volume, inputTokensPerRequest: d('199999') },
        { key: 'long-work', volume, inputTokensPerRequest: d('200000') },
      ],
      d('1'),
    )
    expect(result.total).toMatchObject({ status: 'calculated' })
    if (result.total.status === 'calculated')
      expect(result.total.value.amount.toString()).toBe('26')
    expect(
      result.usageCosts.map(({ calculation }) =>
        calculation.cost.status === 'calculated'
          ? calculation.cost.value.amount.toString()
          : 'unknown',
      ),
    ).toEqual(['10', '16'])
  })

  it('배치 입력·출력·캐시 TTL별 단가 8개를 실제 비중에 적용하고 개정 ID를 근거에 기록한다', () => {
    const cache = { cacheTtlSeconds: 300 }
    const revisions = [
      price('input_token', '2'),
      price('output_token', '8'),
      price('cache_read', '0.2', cache),
      price('cache_write', '4', cache),
      price('input_token', '1', { batch: true }),
      price('output_token', '3', { batch: true }),
      price('cache_read', '0.1', { ...cache, batch: true }),
      price('cache_write', '2', { ...cache, batch: true }),
    ]
    const result = run(revisions, {
      cacheTtlSeconds: 300,
      billing: { cacheReadShare: d('0.25'), cacheWriteShare: d('0.25'), batchShare: d('0.5') },
    })
    if (result.total.status !== 'calculated') throw new Error('산정 값이 필요하다.')
    expect(result.total.value.amount.toString()).toBe('7.0375')
    const sourceRefs = result.usageCosts[0]!.calculation.evidence.inputs.flatMap(
      (input) => input.sourceRef ?? [],
    )
    for (const revision of revisions) expect(sourceRefs).toContain(revision.id)
  })

  it('누락한 배치 출력 가격을 일반 가격으로 바꾸지 않고 확인된 부분합을 보존한다', () => {
    const result = run(
      [
        price('input_token', '2'),
        price('output_token', '8'),
        price('input_token', '1', { batch: true }),
      ],
      { billing: { cacheReadShare: d('0'), cacheWriteShare: d('0'), batchShare: d('0.5') } },
    )
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_MISSING',
      missingFields: ['batchOutputPrice'],
    })
    if (result.total.status === 'unknown')
      expect(result.total.knownPartial?.amount.toString()).toBe('5.5')
  })

  it('캐시 TTL을 정하지 않은 사용분은 미산정이고 일반 입력·출력의 부분합은 유지한다', () => {
    const result = run(
      [
        price('input_token', '2'),
        price('output_token', '8'),
        price('cache_read', '0.2', { cacheTtlSeconds: 300 }),
        price('cache_write', '4', { cacheTtlSeconds: 300 }),
      ],
      { billing: { cacheReadShare: d('0.25'), cacheWriteShare: d('0.25'), batchShare: d('0') } },
    )
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
    if (result.total.status === 'unknown')
      expect(result.total.knownPartial?.amount.toString()).toBe('9')
  })

  it('시간 분포가 없는 시간대 가격을 기존 상수 단가로 대체하지 않는다', () => {
    const conditions = {
      utcWindows: [{ weekdays: [1], startMinute: 0, endMinute: 60, priority: 1 }],
    }
    const result = run([
      price('input_token', '2', conditions),
      price('output_token', '8', conditions),
    ])
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it('고정 환율이 없는 원화 가격은 미산정이고 확인한 USD 출력 금액만 보존한다', () => {
    const result = run([
      price('input_token', '5600', {}, { currency: 'KRW', conversionFxRevisionId: 'fixed-fx' }),
      price('output_token', '8'),
    ])
    expect(result.total).toMatchObject({ status: 'unknown', reasonCode: 'FX_REQUIRED' })
    if (result.total.status === 'unknown')
      expect(result.total.knownPartial?.amount.toString()).toBe('8')
  })

  it('조직 계약 누락은 다른 조직 가격으로 대체하지 않는다', () => {
    const api = option(
      [
        price('input_token', '2'),
        price('output_token', '8'),
        price('input_token', '1', {}, { scope: { kind: 'organization', organizationId: 'org-a' } }),
        price(
          'output_token',
          '0',
          {},
          { scope: { kind: 'organization', organizationId: 'org-b' } },
        ),
      ],
      {
        ...query,
        scope: { kind: 'organization', organizationId: 'org-a' },
        contractPolicy: 'contract_required',
      },
    )
    const result = calculateApiOptionCost(
      api,
      [{ key: 'work', volume: tokenVolume(d('1000000'), d('1000000')) }],
      d('1'),
    )
    expect(result.total).toMatchObject({ status: 'unknown', reasonCode: 'PRICE_MISSING' })
    if (result.total.status === 'unknown')
      expect(result.total.knownPartial?.amount.toString()).toBe('1')
  })
})
