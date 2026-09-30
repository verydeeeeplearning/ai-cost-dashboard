import { describe, expect, it } from 'vitest'
import { createApiOption, createGpuOption } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  apiMonthlyCostDetailAt,
  apiMonthlyCostDetailOf,
  compareMonthlyCosts,
  findCrossover,
  findThroughputThreshold,
  monthlyCostsAt,
  selfHostMonthlyCostDetailAt,
  type CrossoverInput,
  type ThroughputThresholdInput,
  type UsageComponent,
} from '@/domain/services/crossover'
import { FORMULA_IDS } from '@/domain/services/formula-ids'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { apiOptionProps, gpuOptionProps, hardwareOptionProps } from '../../../support/builders'
import { captureError } from '../../../support/capture-error'
import { d, usd } from '../../../support/values'

const BILLION = d('1000000000')
const billions = (value: string) => d(value).times(BILLION)

// 워크북 2년차 수요의 입력 토큰 비중이다(입력 448,588.8M ÷ 전체 627,897.6M).
const inputShare = d('448588.8').dividedBy(d('627897.6'))

// Balanced Open API: 백만 토큰당 입력 $0.3, 출력 $0.75
const openBalanced = createApiOption(apiOptionProps())

// NeoCloud A100 1년 예약 $1.28/시간, 여유율 1.2, 인력비와 소프트웨어 비용 합계 월 $22,500
function neocloud(throughputBillions?: string) {
  return createGpuOption(
    gpuOptionProps({
      capacity: {
        headroomFactor: d('1.2'),
        gpusPerUnit: d('1'),
        ...(throughputBillions === undefined
          ? {}
          : {
              throughput: {
                tokensPerGpuPerMonth: billions(throughputBillions),
                source: 'estimated' as const,
              },
            }),
      },
      acquisition: {
        kind: 'rental',
        pricingCondition: 'reserved_1_year',
        pricePerGpu: d('1.28'),
        billingUnit: 'gpu_hour',
      },
      recurringCosts: [
        { component: 'personnel', basis: 'per_year', amount: d('240000') },
        { component: 'software', basis: 'per_year', amount: d('30000') },
      ],
    }),
  )
}

const crossoverInput = (overrides: Partial<CrossoverInput> = {}): CrossoverInput => ({
  api: openBalanced,
  selfHost: neocloud('2'),
  inputShare,
  minMonthlyTokens: billions('1'),
  maxMonthlyTokens: billions('300'),
  ...overrides,
})

const thresholdInput = (
  overrides: Partial<ThroughputThresholdInput> = {},
): ThroughputThresholdInput => ({
  api: openBalanced,
  selfHost: neocloud('2'),
  inputShare,
  monthlyTokens: d('156974400000'),
  step: billions('0.1'),
  maxThroughput: billions('100'),
  ...overrides,
})

describe('findCrossover', () => {
  it('워크북 가정(GPU당 월 2.0B)에서는 월 1~300B 범위에 전환 지점이 없다', () => {
    expect(findCrossover(crossoverInput())).toEqual({
      status: 'not_found',
      reasonCode: 'NO_CROSSOVER_IN_RANGE',
    })
  })

  it('GPU당 처리량이 월 10B이면 월 약 72.13B에서 전환 지점이 생긴다', () => {
    // Arrange
    const input = crossoverInput({ selfHost: neocloud('10') })

    // Act
    const result = findCrossover(input)

    // Assert
    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(result.monthlyTokens.compare(billions('72.13'))).toBe(1)
    expect(result.monthlyTokens.compare(billions('72.14'))).toBe(-1)
    expect(result.selfHostCost.compare(result.apiCost)).toBeLessThanOrEqual(0)
    const justBefore = monthlyCostsAt(input, result.monthlyTokens.minus(d('1')))
    expect(
      justBefore.selfHost.status === 'calculated' && justBefore.api.status === 'calculated',
    ).toBe(true)
    if (justBefore.selfHost.status !== 'calculated' || justBefore.api.status !== 'calculated')
      return
    expect(justBefore.selfHost.value.compare(justBefore.api.value)).toBe(1)
  })

  it('API 고정비가 커서 범위 시작점부터 자체 운영 비용이 낮으면 시작점이 전환 지점이다', () => {
    // Arrange
    const api = createApiOption(
      apiOptionProps({
        recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('100000') }],
      }),
    )

    // Act
    const result = findCrossover(crossoverInput({ api }))

    // Assert
    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(result.monthlyTokens.toString()).toBe('1000000000')
  })

  it('API 단가가 없으면 전환 지점은 미산정이다', () => {
    // Arrange
    const api = createApiOption(apiOptionProps({ pricing: { inputPerMillion: d('0.3') } }))

    // Act & Assert
    expect(findCrossover(crossoverInput({ api }))).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['outputPrice'],
    })
  })

  it('GPU 처리량이 없으면 전환 지점은 미산정이다', () => {
    expect(findCrossover(crossoverInput({ selfHost: neocloud() }))).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_THROUGHPUT',
      missingFields: ['throughputPerGpu'],
    })
  })

  it('API 단가와 GPU 처리량이 모두 없으면 누락 필드를 모두 반환한다', () => {
    // Arrange
    const api = createApiOption(apiOptionProps({ pricing: { inputPerMillion: d('0.3') } }))

    // Act & Assert
    expect(findCrossover(crossoverInput({ api, selfHost: neocloud() }))).toEqual({
      status: 'unknown',
      reasonCode: 'INCOMPLETE_COMPONENTS',
      missingFields: ['outputPrice', 'throughputPerGpu'],
    })
  })

  it('GPU 구매 대안은 월 비용 전환 지점 분석을 지원하지 않는다', () => {
    // Arrange
    const onPremise = createGpuOption(
      gpuOptionProps({ acquisition: { kind: 'purchase', pricePerGpu: d('14500') } }),
    )

    // Act
    const error = captureError(() => findCrossover(crossoverInput({ selfHost: onPremise })))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('acquisition')
  })

  it('범위 안에 정수 토큰 수가 없으면 단가가 없어도 전환 지점이 없다', () => {
    // Arrange
    const api = createApiOption(apiOptionProps({ pricing: { inputPerMillion: d('0.3') } }))

    // Act & Assert
    expect(
      findCrossover(
        crossoverInput({ api, minMonthlyTokens: d('1.2'), maxMonthlyTokens: d('1.8') }),
      ),
    ).toEqual({ status: 'not_found', reasonCode: 'NO_CROSSOVER_IN_RANGE' })
  })

  it('두 대안의 통화가 다르면 거부한다', () => {
    // Arrange
    const api = createApiOption(apiOptionProps({ currency: 'KRW' }))

    // Act
    const error = captureError(() => findCrossover(crossoverInput({ api })))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('currency')
  })

  it.each<[string, Partial<CrossoverInput>]>([
    ['minMonthlyTokens', { minMonthlyTokens: d('0') }],
    ['maxMonthlyTokens', { minMonthlyTokens: billions('10'), maxMonthlyTokens: billions('5') }],
    ['inputShare', { inputShare: d('1.5') }],
  ])('%s 값이 규칙에 맞지 않으면 거부한다', (field, overrides) => {
    // Act
    const error = captureError(() => findCrossover(crossoverInput(overrides)))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})

describe('monthlyCostsAt', () => {
  it('월 사용량이 0이면 API 비용은 $0이고 자체 운영 비용은 고정비만 남는다', () => {
    // Act
    const costs = monthlyCostsAt(crossoverInput(), d('0'))

    // Assert
    expect(costs.api).toEqual(calculatedCost(usd('0')))
    expect(costs.selfHost).toEqual(calculatedCost(usd('22500')))
  })

  it('음수 사용량을 거부한다', () => {
    // Act
    const error = captureError(() => monthlyCostsAt(crossoverInput(), d('-1')))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('monthlyTokens')
  })
})

describe('findThroughputThreshold', () => {
  it('월 156.974B의 처리량 임계값은 0.1B 단위 탐색에서 GPU당 월 4.1B다', () => {
    // Act
    const result = findThroughputThreshold(thresholdInput())

    // Assert
    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(result.tokensPerGpuPerMonth.toString()).toBe('4100000000')
    expect(result.selfHostCost.toString()).toBe('65482.4 USD')
    expect(result.selfHostCost.compare(result.apiCost)).toBe(-1)
  })

  it('자체 운영 고정비가 API 비용 이상이면 FIXED_COST_EXCEEDS다', () => {
    // Arrange
    const expensive = createGpuOption(
      gpuOptionProps({
        recurringCosts: [{ component: 'personnel', basis: 'per_year', amount: d('1200000') }],
      }),
    )

    // Act & Assert
    expect(findThroughputThreshold(thresholdInput({ selfHost: expensive }))).toEqual({
      status: 'not_found',
      reasonCode: 'FIXED_COST_EXCEEDS',
    })
  })

  it('처리량을 높여도 GPU 최소 단위와 고정비의 합이 API 비용보다 크면 MIN_CAPACITY_COST_EXCEEDS다', () => {
    // 고정비 월 $22,500 < API 비용 약 $22,998 < 고정비 + GPU 1개 $934.4
    expect(
      findThroughputThreshold(
        thresholdInput({ monthlyTokens: d('53670000000'), maxThroughput: billions('1000') }),
      ),
    ).toEqual({ status: 'not_found', reasonCode: 'MIN_CAPACITY_COST_EXCEEDS' })
  })

  it('처리량 임계값은 최대 처리량을 넘지 않는다', () => {
    // Arrange
    const api = createApiOption(
      apiOptionProps({
        recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('30') }],
      }),
    )
    const selfHost = createGpuOption(gpuOptionProps())

    // Act
    const result = findThroughputThreshold(
      thresholdInput({
        api,
        selfHost,
        monthlyTokens: d('10'),
        step: d('3'),
        maxThroughput: d('5.999999999999'),
      }),
    )

    // Assert
    expect(result).toEqual({ status: 'not_found', reasonCode: 'NOT_FOUND_IN_RANGE' })
  })

  it('탐색 범위에서 임계값을 찾지 못하면 NOT_FOUND_IN_RANGE다', () => {
    expect(findThroughputThreshold(thresholdInput({ maxThroughput: billions('3') }))).toEqual({
      status: 'not_found',
      reasonCode: 'NOT_FOUND_IN_RANGE',
    })
  })

  it('처리량 입력이 없는 대안도 임계값을 탐색할 수 있다', () => {
    expect(findThroughputThreshold(thresholdInput({ selfHost: neocloud() })).status).toBe('found')
  })

  it('API 단가가 없으면 임계값은 미산정이다', () => {
    // Arrange
    const api = createApiOption(apiOptionProps({ pricing: { outputPerMillion: d('0.75') } }))

    // Act & Assert
    expect(findThroughputThreshold(thresholdInput({ api }))).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['inputPrice'],
    })
  })

  it('GPU 단가가 없으면 임계값은 미산정이다', () => {
    // Arrange
    const unpriced = createGpuOption({
      ...neocloud('2'),
      acquisition: { kind: 'rental', pricingCondition: 'on_demand', billingUnit: 'gpu_hour' },
    })

    // Act & Assert
    expect(findThroughputThreshold(thresholdInput({ selfHost: unpriced }))).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['pricePerGpu'],
    })
  })

  it('API 단가와 GPU 단가가 모두 없으면 누락 필드를 모두 반환한다', () => {
    // Arrange
    const api = createApiOption(apiOptionProps({ pricing: { outputPerMillion: d('0.75') } }))
    const unpriced = createGpuOption({
      ...neocloud('2'),
      acquisition: { kind: 'rental', pricingCondition: 'on_demand', billingUnit: 'gpu_hour' },
    })

    // Act & Assert
    expect(findThroughputThreshold(thresholdInput({ api, selfHost: unpriced }))).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['inputPrice', 'pricePerGpu'],
    })
  })

  it.each<[string, Partial<ThroughputThresholdInput>]>([
    ['monthlyTokens', { monthlyTokens: d('0') }],
    ['step', { step: d('0') }],
    ['maxThroughput', { step: billions('1'), maxThroughput: billions('0.5') }],
  ])('%s 값이 규칙에 맞지 않으면 거부한다', (field, overrides) => {
    // Act
    const error = captureError(() => findThroughputThreshold(thresholdInput(overrides)))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})

describe('apiMonthlyCostDetailAt', () => {
  it('월 비용과 입력·출력 토큰으로 나눈 토큰 비용 근거를 반환한다', () => {
    // Arrange
    const tokens = d('1000000000')

    // Act
    const detail = apiMonthlyCostDetailAt(openBalanced, inputShare, tokens)

    // Assert
    expect(detail.cost).toEqual(monthlyCostsAt(crossoverInput(), tokens).api)
    expect(detail.evidence.map(({ formulaId }) => formulaId)).toEqual([FORMULA_IDS.apiTokenCost])
    expect(detail.sizing).toBeUndefined()
  })

  it('API 고정비가 있으면 토큰 비용 다음에 고정비 근거를 둔다', () => {
    // Arrange
    const api = createApiOption(
      apiOptionProps({
        recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('100') }],
      }),
    )

    // Act
    const detail = apiMonthlyCostDetailAt(api, inputShare, d('0'))

    // Assert
    expect(detail.cost).toEqual(calculatedCost(usd('100')))
    expect(detail.evidence.map(({ formulaId }) => formulaId)).toEqual([
      FORMULA_IDS.apiTokenCost,
      FORMULA_IDS.recurringCost,
    ])
  })
})

describe('apiMonthlyCostDetailOf', () => {
  it('업무의 입력·출력 토큰량을 비중으로 환산하지 않고 그대로 사용한다', () => {
    // Arrange: 입력 40M·출력 20M의 입력 비중은 0.666…이므로, 비중으로 환산하면, 소수 12자리에서 반올림된다.
    const volume = tokenVolume(d('40000000'), d('20000000'))

    // Act
    const detail = apiMonthlyCostDetailOf(openBalanced, [{ key: 'agent', volume }])

    // Assert: 40M × $0.3 + 20M × $0.75 = $12 + $15다.
    expect(detail.cost).toEqual(calculatedCost(usd('27')))
    expect(detail.evidence.map(({ formulaId }) => formulaId)).toEqual([FORMULA_IDS.apiTokenCost])
  })
})

describe('selfHostMonthlyCostDetailAt', () => {
  it('월 비용, GPU 수, 계산 순서대로 나열한 근거를 반환한다', () => {
    // Arrange: 올림(156.9744B × 1.2 ÷ 2B) = 95개, 95 × $1.28 × 730시간 + 월 $22,500
    const tokens = d('156974400000')

    // Act
    const detail = selfHostMonthlyCostDetailAt(neocloud('2'), tokens)

    // Assert
    expect(detail.cost).toEqual(calculatedCost(usd('111268')))
    expect(detail.cost).toEqual(monthlyCostsAt(crossoverInput(), tokens).selfHost)
    expect(detail.sizing?.status === 'calculated' && detail.sizing.provisionedGpus).toEqual(d('95'))
    expect(detail.evidence.map(({ formulaId }) => formulaId)).toEqual([
      FORMULA_IDS.gpuSizing,
      FORMULA_IDS.gpuRent,
      FORMULA_IDS.recurringCost,
      FORMULA_IDS.recurringCost,
    ])
  })

  it('GPU 구매 대안은 월 비용 근거를 지원하지 않는다', () => {
    // Arrange
    const purchase = createGpuOption(
      gpuOptionProps({ acquisition: { kind: 'purchase', pricePerGpu: d('14500') } }),
    )

    // Act
    const error = captureError(() => selfHostMonthlyCostDetailAt(purchase, d('1')))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
  })
})

describe('사용량 구성과 응답 속도 목표', () => {
  /** 응답 속도 10에서 GPU당 월 2.0B, 50에서 1.0B인 곡선을 가진 NeoCloud 대안이다. */
  function neocloudWithCurve() {
    const base = neocloud('2')
    return createGpuOption({
      ...base,
      capacity: {
        ...base.capacity,
        throughput: {
          tokensPerGpuPerMonth: billions('2'),
          source: 'measured',
          curve: createThroughputCurve([
            { interactivity: d('10'), throughput: billions('2') },
            { interactivity: d('50'), throughput: billions('1') },
          ]),
        },
      },
    })
  }

  /** 출력 500토큰을 10초 안에 완료하는 목표다. 사용자당 초당 50토큰이 필요하다. */
  const chatTarget = createResponseTarget({ outputTokens: d('500'), completionSeconds: d('10') })

  /** chat(비중 3, 목표 사용자당 초당 50토큰)과 batch(비중 1, 목표 없음)의 사용량 구성이다. */
  const usageMix: UsageComponent[] = [
    { key: 'chat', weight: d('3'), responseTarget: chatTarget },
    { key: 'batch', weight: d('1') },
  ]

  it('월 사용량을 업무 비중으로 나누고, 업무마다 목표 응답 속도의 처리량으로 GPU 수를 산정한다', () => {
    // Act: chat 30B × 1.2 ÷ 1.0B = 36개, batch 10B × 1.2 ÷ 2.0B = 6개다.
    const detail = selfHostMonthlyCostDetailAt(neocloudWithCurve(), billions('40'), usageMix)

    // Assert
    expect(detail.sizing?.status === 'calculated' && detail.sizing.requiredGpus.toString()).toBe(
      '42',
    )
    expect(detail.sizing?.evidence.inputs.map(({ name, value }) => [name, value])).toContainEqual([
      'monthlyTokens:chat',
      '30000000000',
    ])
  })

  it('응답 속도 목표가 없는 사용량 구성은 월 사용량 전체를 하나로 산정한다', () => {
    // Act
    const detail = selfHostMonthlyCostDetailAt(neocloudWithCurve(), billions('40'), [
      { key: 'chat', weight: d('3') },
      { key: 'batch', weight: d('1') },
    ])

    // Assert: 40B × 1.2 ÷ 2.0B = 24개다.
    expect(detail.sizing?.status === 'calculated' && detail.sizing.requiredGpus.toString()).toBe(
      '24',
    )
    expect(detail.sizing?.evidence.formulaId).toBe('capacity.gpu_count')
  })

  it('나누어떨어지지 않는 비중도 업무별 사용량의 합이 월 사용량과 같다', () => {
    // Act
    const detail = selfHostMonthlyCostDetailAt(neocloudWithCurve(), d('10'), [
      { key: 'chat', weight: d('1'), responseTarget: chatTarget },
      { key: 'batch', weight: d('2') },
    ])

    // Assert
    const tokens = (detail.sizing?.evidence.inputs ?? [])
      .filter(({ name }) => name.startsWith('monthlyTokens:'))
      .reduce((sum, { value }) => sum.plus(d(value ?? '0')), d('0'))
    expect(tokens.toString()).toBe('10')
  })

  it('전환 지점 탐색은 사용량 구성의 응답 속도 목표를 반영한다', () => {
    // Arrange
    const base = crossoverInput({ selfHost: neocloudWithCurve() })

    // Act
    const without = monthlyCostsAt(base, billions('40')).selfHost
    const withTargets = monthlyCostsAt({ ...base, usageMix }, billions('40')).selfHost

    // Assert: 목표를 반영하면 GPU가 24개에서 42개로 늘어 비용이 높다.
    expect(without.status === 'calculated' && withTargets.status === 'calculated').toBe(true)
    if (without.status !== 'calculated' || withTargets.status !== 'calculated') return
    expect(withTargets.value.compare(without.value)).toBe(1)
  })

  it('처리량 임계값 탐색은 곡선의 모든 측정점에 같은 배수를 적용해 응답 속도 목표를 반영한다', () => {
    // Arrange: 월 400B의 API 비용은 약 $171,403이다. 배수 f에서 GPU 수는 올림(chat 360 ÷ f + batch 60 ÷ f)이다.
    const input = thresholdInput({
      selfHost: neocloudWithCurve(),
      usageMix,
      monthlyTokens: billions('400'),
    })

    // Act
    const result = findThroughputThreshold(input)

    // Assert: 기본 처리량 5.3B(f = 2.65)에서 GPU 159개 × $934.4 + 고정비 $22,500 = $171,069.6이다.
    // 곡선을 제거하면 월 400B × 1.2 ÷ 3.1B = GPU 155개로 계산해 3.1B를 반환한다.
    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(result.tokensPerGpuPerMonth.toString()).toBe('5300000000')
    expect(result.selfHostCost.toString()).toBe('171069.6 USD')
  })

  it('처리량 임계값 탐색이 반환한 처리량보다 현재 처리량이 낮으면 현재 자체 운영 비용이 API 비용보다 높다', () => {
    // Arrange
    const input = thresholdInput({
      selfHost: neocloudWithCurve(),
      usageMix,
      monthlyTokens: billions('400'),
    })

    // Act
    const threshold = findThroughputThreshold(input)
    const current = monthlyCostsAt({ ...crossoverInput(), ...input }, billions('400'))

    // Assert
    expect(threshold.status === 'found' && current.selfHost.status === 'calculated').toBe(true)
    if (threshold.status !== 'found' || current.selfHost.status !== 'calculated') return
    expect(threshold.tokensPerGpuPerMonth.compare(billions('2'))).toBe(1)
    expect(current.selfHost.value.compare(threshold.apiCost)).toBe(1)
  })

  it.each<[string, UsageComponent[]]>([
    ['음수 비중', [{ key: 'chat', weight: d('-1') }]],
    ['비중 합계 0', [{ key: 'chat', weight: d('0') }]],
    [
      '같은 키',
      [
        { key: 'chat', weight: d('1') },
        { key: 'chat', weight: d('2') },
      ],
    ],
  ])('사용량 구성이 규칙에 맞지 않으면 거부한다: %s', (_, mix) => {
    // Act
    const error = captureError(() =>
      selfHostMonthlyCostDetailAt(neocloudWithCurve(), billions('40'), mix),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('usageMix')
  })
})

describe('하드웨어 대안의 업무별 곡선', () => {
  /** chat(비중 3)과 batch(비중 1)의 사용량 구성이다. 응답 속도 목표가 없다. */
  const usageMix: UsageComponent[] = [
    { key: 'chat', weight: d('3') },
    { key: 'batch', weight: d('1') },
  ]

  it('응답 속도 목표가 없어도, 월 사용량을 업무 비중으로 나눠 업무별 곡선으로 GPU 수를 산정한다', () => {
    // Act: 운영점 40의 초당 800토큰은 가동률 1에서 GPU당 월 2,102,400,000토큰이다. chat은 6,307,200,000토큰으로
    // 3개, batch는 2,102,400,000토큰으로 1개다.
    const detail = selfHostMonthlyCostDetailAt(
      createGpuOption(hardwareOptionProps()),
      d('8409600000'),
      usageMix,
    )

    // Assert: GPU 4개 × $4 × 730시간 = $11,680이다.
    expect(detail.sizing?.status === 'calculated' && detail.sizing.requiredGpus.toString()).toBe(
      '4',
    )
    expect(detail.sizing?.evidence.formulaId).toBe('capacity.gpu_count_by_workload_curve')
    expect(detail.cost).toEqual(calculatedCost(usd('11680')))
  })

  it('처리량 임계값은 업무별 곡선 대신 모든 업무에 같은 처리량을 적용해 찾는다', () => {
    // Arrange: 같은 가격과 여유율에 공통 처리량만 있는 대안이다.
    const hardware = createGpuOption(hardwareOptionProps())
    const flat = createGpuOption({
      ...hardware,
      capacity: {
        headroomFactor: d('1'),
        gpusPerUnit: d('1'),
        throughput: { tokensPerGpuPerMonth: billions('2'), source: 'estimated' },
      },
    })
    const search = (selfHost: typeof hardware) =>
      findThroughputThreshold(thresholdInput({ selfHost, usageMix }))

    // Act
    const result = search(hardware)

    // Assert
    expect(result.status).toBe('found')
    expect(result).toEqual(search(flat))
  })
})

describe('compareMonthlyCosts', () => {
  it('산정한 비용을 낮은 순으로 정렬하고 가장 낮은 비용과 두 번째 비용의 차이를 구한다', () => {
    // Act
    const comparison = compareMonthlyCosts([
      { key: 'closed', cost: calculatedCost(usd('923313.6')) },
      { key: 'open', cost: calculatedCost(usd('61383.96')) },
      { key: 'gpu', cost: calculatedCost(usd('102858.4')) },
    ])

    // Assert
    expect(comparison.ranking.ranked.map(({ key, rank }) => [key, rank])).toEqual([
      ['open', 1],
      ['gpu', 2],
      ['closed', 3],
    ])
    expect(comparison.gapToRunnerUp).toEqual(usd('41474.44'))
  })

  it('미산정 비용은 순위에서 제외하고 산정한 비용이 2개 미만이면 차이가 없다', () => {
    // Act
    const comparison = compareMonthlyCosts([
      { key: 'open', cost: calculatedCost(usd('10')) },
      { key: 'gpu', cost: unknownCost('MISSING_PRICE', ['pricePerGpu']) },
    ])

    // Assert
    expect(comparison.ranking.ranked.map(({ key }) => key)).toEqual(['open'])
    expect(comparison.ranking.excluded.map(({ key }) => key)).toEqual(['gpu'])
    expect(comparison.gapToRunnerUp).toBeUndefined()
  })

  it('가장 낮은 비용이 같으면 차이는 $0이고 같은 순위다', () => {
    // Act
    const comparison = compareMonthlyCosts([
      { key: 'open', cost: calculatedCost(usd('10')) },
      { key: 'gpu', cost: calculatedCost(usd('10')) },
    ])

    // Assert
    expect(comparison.ranking.ranked.map(({ rank }) => rank)).toEqual([1, 1])
    expect(comparison.gapToRunnerUp).toEqual(usd('0'))
  })
})
