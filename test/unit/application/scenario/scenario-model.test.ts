import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { buildScenarioModel, isPriced } from '@/application/scenario/scenario-model'
import { required } from '@/application/scenario/required'
import type { DeploymentOption } from '@/domain/entities/deployment-option'
import {
  measuredCurve,
  releaseWithPurchaseOption,
  releaseWithSeatOption,
  RESPONSE_TARGET_50,
  SEAT_OPTION,
  syntheticRelease,
  syntheticScenario,
  taskScenario,
  taskSetRelease,
  withWorkload,
} from '../../../support/application'
import { d } from '../../../support/values'
import { priceRevisionInput } from '../../../support/price-revision'

const demandOf = (
  model: ReturnType<typeof buildScenarioModel>,
  workloadId: string,
  periodId = 'Y1',
) =>
  required(
    model.demands.find((item) => item.workloadId === workloadId && item.periodId === periodId),
    `${workloadId}.${periodId}`,
  )

const optionOf = (
  model: ReturnType<typeof buildScenarioModel>,
  optionId: string,
): DeploymentOption =>
  required(
    model.options.find(({ id }) => id === optionId),
    optionId,
  )

describe('buildScenarioModel', () => {
  it('정적 단가를 비운 API 대안도 실제 가격 개정을 해석할 수 있으면 단가 확인 상태다', () => {
    const base = syntheticRelease()
    const query = {
      scope: { kind: 'public' as const },
      modelId: 'gpt-4-1',
      optionId: 'api-basic',
      provider: 'OpenAI',
      channel: 'native_api',
      region: null,
      valuationDate: '2026-09-28',
    }
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.kind === 'api' && option.id === query.optionId
          ? {
              ...option,
              pricing: {},
              priceSelection: {
                query,
                revisions: [
                  priceRevisionInput({ optionId: query.optionId }),
                  priceRevisionInput({
                    id: 'output-revision',
                    optionId: query.optionId,
                    dimension: 'output_token',
                  }),
                ],
              },
            }
          : option,
      ),
    })
    expect(
      isPriced(optionOf(buildScenarioModel(syntheticScenario(), release), query.optionId)),
    ).toBe(true)
  })

  it('실제 약정 기간·선납액·과금 시간을 GPU 대안에 고정한다', () => {
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.kind === 'gpu' && option.acquisition.kind === 'rental'
          ? {
              ...option,
              acquisition: {
                ...option.acquisition,
                prices: option.acquisition.prices.map((price) => ({
                  ...price,
                  commitmentMonths: d('6'),
                  upfrontPerUnit: d('120'),
                  billedHoursPerMonth: d('720'),
                })),
              },
            }
          : option,
      ),
    })
    const gpu = optionOf(buildScenarioModel(syntheticScenario(), release), 'gpu-rental')
    expect(gpu.kind === 'gpu' && gpu.acquisition).toMatchObject({
      commitmentMonths: d('6'),
      upfrontPerUnit: d('120'),
      billedHoursPerMonth: d('720'),
    })
  })

  it('배치 항목별 단가와 캐시 조합을 계산용 대안으로 보존한다', () => {
    const original = syntheticRelease()
    const batch = {
      kind: 'prices' as const,
      inputPerMillion: d('0.25'),
      outputPerMillion: d('2'),
      cache: { readPerMillion: d('0.05'), writePerMillion: d('0.75') },
      sourceRef: 'batch-price-revision',
    }
    const release = syntheticRelease({
      options: original.options.map((option) =>
        option.kind === 'api' && option.id === 'api-basic'
          ? { ...option, pricing: { ...option.pricing, batch } }
          : option,
      ),
    })
    const option = optionOf(buildScenarioModel(syntheticScenario(), release), 'api-basic')
    expect(option.kind === 'api' && option.pricing.batch).toEqual(batch)
  })

  it('품질 조건을 설정하지 않은 업무는 가장 낮은 등급으로 모든 대안을 비교한다', () => {
    // Act
    const model = buildScenarioModel(
      withWorkload(syntheticScenario(), 'agent', { requiredTier: null }),
      syntheticRelease(),
    )

    // Assert
    expect(model.workloads[2]?.requiredTier).toBe('basic')
    expect(model.workloadEntries[2]?.requiredTier).toBeNull()
    expect(model.workloadsWithoutQualityCondition).toEqual(['agent'])
  })

  it('참여율 배수를 적용해도 참여율은 1을 넘지 않는다', () => {
    // Arrange
    const scenario = withWorkload(syntheticScenario(), 'chat', {
      participationRates: { Y1: '0.9', Y2: '0.5' },
    })

    // Act
    const model = buildScenarioModel(scenario, syntheticRelease(), {
      adjustment: { kind: 'participation_multiplier', factor: d('1.5') },
    })

    // Assert
    expect(demandOf(model, 'chat', 'Y1').participationRate?.toString()).toBe('1')
    expect(demandOf(model, 'chat', 'Y2').participationRate?.toString()).toBe('0.75')
  })

  it('업무 토큰 가정은 대상 업무의 요청당 토큰만 바꾸고 근거에 사용자 입력으로 기록한다', () => {
    // Act
    const model = buildScenarioModel(syntheticScenario(), syntheticRelease(), {
      adjustment: {
        kind: 'workload_tokens',
        workloadId: 'agent',
        inputTokensPerRequest: d('20000'),
        outputTokensPerRequest: d('5000'),
      },
    })

    // Assert
    const agent = demandOf(model, 'agent')
    expect(agent.result.monthly.input.toString()).toBe('40000000')
    expect(
      agent.result.evidence.inputs.find(({ name }) => name === 'inputTokensPerRequest')?.sourceRef,
    ).toBe('user-input')
    expect(demandOf(model, 'chat').result.monthly.input.toString()).toBe('100000000')
  })

  it('업무 수요 가정을 바꾸면 수요에 반영하고 바꾼 항목만 근거에 사용자 입력으로 기록한다', () => {
    // Act
    const model = buildScenarioModel(
      withWorkload(syntheticScenario(), 'chat', {
        demand: { requestsPerUserPerDay: '20', multiplier: '1.5', workingDaysPerMonth: '20' },
      }),
      syntheticRelease(),
    )

    // Assert
    const chat = demandOf(model, 'chat')
    const sources = Object.fromEntries(
      chat.result.evidence.inputs.map(({ name, sourceRef }) => [name, sourceRef]),
    )
    expect(chat.result.monthly.input.toString()).toBe('300000000')
    expect(sources['requestsPerUserPerDay']).toBe('user-input')
    expect(sources['multiplier']).toBe('user-input')
    expect(sources['workingDaysPerMonth']).not.toBe('user-input')
    expect(sources['inputTokensPerRequest']).not.toBe('user-input')
    expect(demandOf(model, 'analysis').result.monthly.input.toString()).toBe(
      demandOf(
        buildScenarioModel(syntheticScenario(), syntheticRelease()),
        'analysis',
      ).result.monthly.input.toString(),
    )
  })

  it('민감도 분석의 토큰 가정은 사용자가 바꾼 요청당 토큰보다 우선한다', () => {
    // Act
    const model = buildScenarioModel(
      withWorkload(syntheticScenario(), 'agent', {
        demand: { inputTokensPerRequest: '1', outputTokensPerRequest: '1' },
      }),
      syntheticRelease(),
      {
        adjustment: {
          kind: 'workload_tokens',
          workloadId: 'agent',
          inputTokensPerRequest: d('20000'),
          outputTokensPerRequest: d('5000'),
        },
      },
    )

    // Assert
    expect(demandOf(model, 'agent').result.monthly.input.toString()).toBe('40000000')
  })

  it('처리량 배수는 시나리오의 측정 처리량에 적용하고 출처를 유지한다', () => {
    // Arrange
    const scenario: ScenarioInput = syntheticScenario({
      throughput: {
        tokensPerGpuPerMonth: '3000000000',
        source: 'measured',
        sourceRef: 'bench.csv',
        measuredAt: '2026-09-01',
      },
    })

    // Act
    const model = buildScenarioModel(scenario, syntheticRelease(), {
      adjustment: { kind: 'throughput_multiplier', factor: d('0.5') },
    })

    // Assert
    expect(model.throughput).toEqual({
      tokensPerGpuPerMonth: d('1500000000'),
      source: 'measured',
      sourceRef: 'bench.csv',
      measuredAt: '2026-09-01',
    })
    const gpu = optionOf(model, 'gpu-rental')
    expect(gpu.kind === 'gpu' && gpu.capacity.throughput?.tokensPerGpuPerMonth.toString()).toBe(
      '1500000000',
    )
  })

  it('처리량을 직접 지정하면 원본 위치 없이 추정값으로 표시한다', () => {
    // Act
    const model = buildScenarioModel(syntheticScenario(), syntheticRelease(), {
      throughput: d('5000000000'),
    })

    // Assert
    expect(model.throughput).toEqual({ tokensPerGpuPerMonth: d('5000000000'), source: 'estimated' })
  })

  it('기준정보 처리량에 원본 위치가 없으면 원본 위치 없이 사용한다', () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      gpuSizing: {
        ...base.gpuSizing,
        throughput: { value: d('1000000000'), source: 'estimated' },
      },
    })

    // Act & Assert
    expect(buildScenarioModel(syntheticScenario(), release).throughput).toEqual({
      tokensPerGpuPerMonth: d('1000000000'),
      source: 'estimated',
    })
  })

  it('구매 대안은 단가 조건과 관계없이 구매 단가를 사용한다', () => {
    // Act
    const model = buildScenarioModel(syntheticScenario(), releaseWithPurchaseOption())

    // Assert
    const owned = optionOf(model, 'gpu-owned')
    expect(owned.kind === 'gpu' && owned.acquisition).toEqual({
      kind: 'purchase',
      pricePerGpu: undefined,
      pricePerUnit: d('100000'),
      sourceRef: 'Capex!P1',
    })
    expect(isPriced(owned)).toBe(true)
  })

  it('단가가 하나라도 없는 API 대안은 단가 확인 전이다', () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.kind === 'api' && option.id === 'api-basic'
          ? { ...option, pricing: { outputPerMillion: d('2') } }
          : option,
      ),
    })

    // Act & Assert
    expect(isPriced(optionOf(buildScenarioModel(syntheticScenario(), release), 'api-basic'))).toBe(
      false,
    )
  })

  it.each<[string, ScenarioInput]>([
    ['기간', syntheticScenario({ periods: [{ periodId: 'Y1', employees: '1000' }] })],
    ['업무', { ...syntheticScenario(), workloads: syntheticScenario().workloads.slice(1) }],
    ['참여율', withWorkload(syntheticScenario(), 'chat', { participationRates: { Y1: '0.5' } })],
  ])('형식 검사를 통과하지 않은 입력은 결함으로 거부한다: %s', (_label, input) => {
    expect(() => buildScenarioModel(input, syntheticRelease())).toThrow(
      '검사를 통과한 입력에 없는 값이다',
    )
  })
})

describe('buildScenarioModel 좌석형 대안', () => {
  it('조직의 required 가격 선택을 좌석 계산 대안에도 전달해 정적 단가 대체를 차단한다', () => {
    const release = releaseWithSeatOption(syntheticRelease(), {
      ...SEAT_OPTION,
      priceSelection: {
        query: {
          scope: { kind: 'organization', organizationId: 'org-a' },
          contractPolicy: 'contract_required',
          modelId: null,
          optionId: SEAT_OPTION.id,
          provider: 'provider-test',
          channel: 'subscription',
          region: null,
          valuationDate: '2026-09-28',
        },
        revisions: [],
      },
    })
    const model = buildScenarioModel(syntheticScenario(), release)
    const seat = optionOf(model, SEAT_OPTION.id)
    expect(isPriced(seat)).toBe(false)
    expect(seat.kind === 'seat' && seat.subscription.priceResolution).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_MISSING',
    })
  })
  it.each([
    ['reserved_1_year', 'annual', '25', 'Seat!A'],
    ['reserved_3_year', 'annual', '25', 'Seat!A'],
    ['on_demand', 'monthly', '30', 'Seat!M'],
    ['reserved_1_month', 'monthly', '30', 'Seat!M'],
  ] as const)(
    '단가 조건 %s에는 %s 결제의 좌석 단가를 적용한다',
    (pricingCondition, billing, price, sourceRef) => {
      // Act
      const model = buildScenarioModel(
        syntheticScenario({ pricingCondition }),
        releaseWithSeatOption(),
      )

      // Assert
      const seat = optionOf(model, 'seat-team')
      expect(seat.kind === 'seat' && seat.subscription).toEqual({
        billing,
        pricePerSeatPerMonth: d(price),
        minimumSeats: d('5'),
        sourceRef,
      })
      expect(isPriced(seat)).toBe(true)
    },
  )

  it('결제 방식의 단가가 없으면 단가를 비워 두어 미산정으로 처리한다', () => {
    // Arrange
    const monthlyOnly = releaseWithSeatOption(syntheticRelease(), {
      ...SEAT_OPTION,
      prices: SEAT_OPTION.prices.filter(({ billing }) => billing === 'monthly'),
    })

    // Act
    const model = buildScenarioModel(syntheticScenario(), monthlyOnly)

    // Assert
    const seat = optionOf(model, 'seat-team')
    expect(seat.kind === 'seat' && seat.subscription.billing).toBe('annual')
    expect(seat.kind === 'seat' && seat.subscription.pricePerSeatPerMonth).toBeUndefined()
    expect(isPriced(seat)).toBe(false)
  })

  it('업무의 사용 방식을 계산용 업무에 전달한다', () => {
    // Act
    const model = buildScenarioModel(syntheticScenario(), syntheticRelease())

    // Assert
    expect(model.workloads.map(({ id, usageMode }) => [id, usageMode])).toEqual([
      ['chat', 'interactive'],
      ['analysis', 'interactive'],
      ['agent', 'automated'],
    ])
  })
})

describe('buildScenarioModel 응답 속도 조건', () => {
  const curvePoints = (option: DeploymentOption) =>
    option.kind === 'gpu'
      ? option.capacity.throughput?.curve?.points.map(({ interactivity, throughput }) => [
          interactivity.toString(),
          throughput.toString(),
        ])
      : undefined

  it('업무의 응답 속도 목표를 계산용 업무에 전달한다', () => {
    // Act
    const model = buildScenarioModel(
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
      syntheticRelease(),
    )

    // Assert
    const chat = model.workloads.find(({ id }) => id === 'chat')
    expect(chat?.responseTarget?.interactivity.toString()).toBe('50')
    expect(model.workloads.find(({ id }) => id === 'agent')?.responseTarget).toBeUndefined()
  })

  it('처리량 곡선을 모든 GPU 대안에 적용하고, 처리량 배수는 곡선의 처리량에도 적용한다', () => {
    // Act
    const model = buildScenarioModel(
      syntheticScenario({ throughput: measuredCurve() }),
      syntheticRelease(),
      { adjustment: { kind: 'throughput_multiplier', factor: d('0.5') } },
    )

    // Assert
    expect(curvePoints(optionOf(model, 'gpu-rental'))).toEqual([
      ['10', '500000000'],
      ['40', '100000000'],
    ])
    expect(curvePoints(optionOf(model, 'gpu-instance'))).toEqual([
      ['10', '500000000'],
      ['40', '100000000'],
    ])
    expect(model.throughput.curve?.map(({ throughput }) => throughput.toString())).toEqual([
      '500000000',
      '100000000',
    ])
  })

  it('처리량을 직접 지정하면 처리량 곡선을 사용하지 않는다', () => {
    // Act
    const model = buildScenarioModel(
      syntheticScenario({ throughput: measuredCurve() }),
      syntheticRelease(),
      { throughput: d('5000000000') },
    )

    // Assert
    expect(curvePoints(optionOf(model, 'gpu-rental'))).toBeUndefined()
    expect(model.throughput.curve).toBeUndefined()
  })

  it('API 대안의 응답 속도는 기준정보 값을 사용하고, 값이 없으면 비워 둔다', () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'api-basic'
          ? { ...option, responseSpeed: { value: d('80'), sourceRef: 'Api!S1' } }
          : option.id === 'api-balanced'
            ? { ...option, responseSpeed: { note: '응답 속도 자료가 없다' } }
            : option,
      ),
    })

    // Act
    const model = buildScenarioModel(syntheticScenario(), release)

    // Assert
    const basic = optionOf(model, 'api-basic')
    const balanced = optionOf(model, 'api-balanced')
    expect(basic.kind === 'api' && basic.responseSpeed).toEqual({
      interactivity: d('80'),
      sourceRef: 'Api!S1',
    })
    expect(balanced.kind === 'api' && balanced.responseSpeed).toBeUndefined()
  })

  it('API 대안의 캐시 단가와 배치 할인율은 기준정보 값과 원본 위치를 사용한다', () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.kind === 'api' && option.id === 'api-basic'
          ? {
              ...option,
              pricing: {
                ...option.pricing,
                cache: {
                  readPerMillion: d('0.1'),
                  writePerMillion: d('1.25'),
                  sourceRef: 'pricing-docs',
                  note: '5분 캐시 쓰기 단가다',
                },
                batch: { discountRate: d('0.5'), sourceRef: 'Api!L10' },
              },
            }
          : option,
      ),
    })

    // Act
    const model = buildScenarioModel(syntheticScenario(), release)

    // Assert
    const basic = optionOf(model, 'api-basic')
    const balanced = optionOf(model, 'api-balanced')
    expect(basic.kind === 'api' && basic.pricing.cache).toEqual({
      readPerMillion: d('0.1'),
      writePerMillion: d('1.25'),
      sourceRef: 'pricing-docs',
    })
    expect(basic.kind === 'api' && basic.pricing.batch).toEqual({
      discountRate: d('0.5'),
      sourceRef: 'Api!L10',
    })
    expect(balanced.kind === 'api' && balanced.pricing.cache).toBeUndefined()
  })
})

describe('buildScenarioModel 업무별 사용자 수', () => {
  it('업무별 사용자 수로 수요를 계산하고 근거에 사용자 수의 원본 위치를 기록한다', () => {
    // Act
    const model = buildScenarioModel(taskScenario(), taskSetRelease())

    // Assert: 사용자 400명 × 일 5회 × 22일 = 월 44,000회, 요청당 입력 500·출력 1,000 토큰
    const demand = demandOf(model, 'draft', 'annual')
    expect(demand.employees.toString()).toBe('500')
    expect(demand.participationRate).toBeUndefined()
    expect(demand.result.users.toString()).toBe('400')
    expect(demand.result.monthly.input.toString()).toBe('22000000')
    expect(demand.result.monthly.output.toString()).toBe('44000000')
    expect(demand.result.evidence.formulaId).toBe('demand.period_tokens_by_users')
    expect(demand.result.evidence.inputs[0]).toMatchObject({
      name: 'users',
      value: '400',
      sourceRef: 'Tasks!draft-users',
    })
  })

  it('기준정보와 다른 사용자 수는 사용자 입력으로 기록한다', () => {
    // Act
    const model = buildScenarioModel(
      withWorkload(taskScenario(), 'draft', { users: { annual: '450' } }),
      taskSetRelease(),
    )

    // Assert
    expect(demandOf(model, 'draft', 'annual').result.evidence.inputs[0]).toMatchObject({
      name: 'users',
      value: '450',
      sourceRef: 'user-input',
    })
  })

  it('사용자 수 배수를 적용해도 사용자 수는 기간 직원 수를 넘지 않는다', () => {
    // Act
    const model = buildScenarioModel(taskScenario(), taskSetRelease(), {
      adjustment: { kind: 'users_multiplier', factor: d('1.5') },
    })

    // Assert: draft 400 × 1.5 = 600은 직원 500명으로 제한하고, coding 100 × 1.5 = 150이다.
    expect(demandOf(model, 'draft', 'annual').result.users.toString()).toBe('500')
    expect(demandOf(model, 'coding', 'annual').result.users.toString()).toBe('150')
  })

  it('참여율 배수는 업무별 사용자 수를 사용하는 업무에 적용하지 않는다', () => {
    // Act
    const model = buildScenarioModel(taskScenario(), taskSetRelease(), {
      adjustment: { kind: 'participation_multiplier', factor: d('0.5') },
    })

    // Assert
    expect(demandOf(model, 'draft', 'annual').result.users.toString()).toBe('400')
  })

  it('사용자 수 배수는 참여율을 사용하는 업무에 적용하지 않는다', () => {
    // Act
    const model = buildScenarioModel(syntheticScenario(), syntheticRelease(), {
      adjustment: { kind: 'users_multiplier', factor: d('0.5') },
    })

    // Assert: 직원 1,000명 × 참여율 0.5
    expect(demandOf(model, 'chat').result.users.toString()).toBe('500')
  })
})
