import { describe, expect, it } from 'vitest'
import type { CrossoverSettings, CrossoverViewDto } from '@/application/dtos/crossover-view'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { AnalyzeCrossover } from '@/application/use-cases/analyze-crossover'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import {
  convertedToKrw,
  FakeHasher,
  FakeReferenceDataRepository,
  measuredCurve,
  RESPONSE_TARGET_50,
  syntheticRelease,
  syntheticScenario,
  withoutRecord,
  withParticipation,
  withWorkload,
} from '../../../support/application'
import {
  comparisonCurves,
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'

const usd = (amount: string) => ({ status: 'calculated', value: { amount, currency: 'USD' } })

function createUseCase(release: ScopedRelease = syntheticRelease()) {
  return new AnalyzeCrossover({
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  })
}

async function crossoverOf(
  settings: CrossoverSettings = {},
  scenario = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
): Promise<CrossoverViewDto> {
  const result = await createUseCase(release).execute(scenario, settings)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

const noUsage = { Y1: '0', Y2: '0' }

describe('AnalyzeCrossover', () => {
  it('GPU 비교에서 명시한 업무·API를 유지하고 다른 업무나 더 싼 API로 바꾸지 않는다', async () => {
    const release = syntheticRelease()
    const source = release.options.find((row) => row.id === 'api-balanced')!
    const changed = syntheticRelease({
      options: [...release.options, { ...source, id: 'api-selected', name: '선택한 API' }],
    })
    const view = await crossoverOf(
      { workloadId: 'analysis', apiOptionId: 'api-selected' },
      syntheticScenario(),
      changed,
    )
    expect(view.apiOptionIds).toEqual(['api-selected'])
    expect(view.workloadIds).toEqual(['analysis'])
    expect(view.monthlyTokens).toBe('100000000')
  })
  it('자체 운영 대안과 같은 등급의 API 대안을 비교 대상으로 정한다', async () => {
    // Act
    const view = await crossoverOf()

    // Assert
    expect(view).toMatchObject({
      tier: 'balanced',
      selfHostOptionId: 'gpu-rental',
      apiOptionIds: ['api-balanced'],
      workloadIds: ['chat', 'analysis'],
    })
  })

  it('조건을 충족하는 업무의 기간별 월 사용량을 사용량 선택지로 제공하고 마지막 기간을 기본값으로 쓴다', async () => {
    // Act
    const view = await crossoverOf()

    // Assert
    expect(view.usagePresets).toEqual([
      { periodId: 'Y1', label: '1년차', monthlyTokens: '250000000' },
      { periodId: 'Y2', label: '2년차', monthlyTokens: '500000000' },
    ])
    expect(view.monthlyTokens).toBe('500000000')
    expect(view.inputShare).toBe('0.56')
  })

  it('사용량 범위를 로그 간격으로 나눠 대안별 월 비용 곡선을 계산한다', async () => {
    // Act
    const view = await crossoverOf()

    // Assert
    expect(view.range).toEqual({ minMonthlyTokens: '1000000', maxMonthlyTokens: '10000000000' })
    const api = view.series.find((series) => series.optionId === 'api-balanced')
    expect(api?.points.map((point) => point.monthlyTokens)).toEqual([
      '1000000',
      '10000000',
      '100000000',
      '1000000000',
      '10000000000',
    ])
    expect(api?.points[3]?.cost).toEqual(usd('720'))
    const selfHost = view.series.find((series) => series.optionId === 'gpu-rental')
    expect(selfHost?.kind).toBe('gpu')
    expect(selfHost?.points[3]?.cost).toEqual(usd('1730'))
  })

  it('선택한 사용량에서 대안별 월 비용과 GPU 수를 계산하고 운영 고정비를 월 비용으로 보여준다', async () => {
    // Act
    const view = await crossoverOf()

    // Assert
    expect(
      view.costsAtUsage.map(({ optionId, cost, provisionedGpus }) => ({
        optionId,
        cost,
        provisionedGpus,
      })),
    ).toEqual([
      { optionId: 'api-balanced', cost: usd('360'), provisionedGpus: undefined },
      { optionId: 'gpu-rental', cost: usd('1730'), provisionedGpus: '1' },
    ])
    expect(view.operatingCostPerMonth).toEqual(usd('1000'))
  })

  it('선택한 사용량의 대안별 월 비용에 계산 순서대로 근거를 붙인다', async () => {
    // Act
    const view = await crossoverOf()

    // Assert
    const formulas = (optionId: string) =>
      view.costsAtUsage
        .find((item) => item.optionId === optionId)
        ?.evidence.map(({ formulaId }) => formulaId)
    expect(formulas('api-balanced')).toEqual(['api.token_cost'])
    expect(formulas('gpu-rental')).toEqual([
      'capacity.gpu_count',
      'self_host.gpu_rent',
      'recurring.component_cost',
    ])
    const sizing = view.costsAtUsage.find((item) => item.optionId === 'gpu-rental')?.evidence[0]
    expect(sizing?.inputs).toContainEqual({
      name: 'monthlyTokens',
      value: '500000000',
      unit: 'tokens/month',
    })
  })

  it('선택한 사용량의 월 비용을 낮은 순으로 정렬하고 가장 낮은 대안과 다음 대안의 차이를 계산한다', async () => {
    // Act
    const view = await crossoverOf()

    // Assert
    expect(view.ranking).toEqual({
      ranked: [
        { optionId: 'api-balanced', rank: 1, amount: { amount: '360', currency: 'USD' } },
        { optionId: 'gpu-rental', rank: 2, amount: { amount: '1730', currency: 'USD' } },
      ],
      excluded: [],
      gapToRunnerUp: { amount: '1370', currency: 'USD' },
    })
  })

  it('미산정 대안은 순위에서 제외하고 사유를 함께 반환한다', async () => {
    // Act: 1년 예약 단가가 없는 인스턴스 대안
    const view = await crossoverOf({ selfHostOptionId: 'gpu-instance' })

    // Assert
    expect(view.ranking.ranked.map(({ optionId }) => optionId)).toEqual(['api-balanced'])
    expect(view.ranking.excluded).toEqual([
      {
        optionId: 'gpu-instance',
        cost: {
          status: 'unknown',
          reasonCode: 'MISSING_PRICE',
          missingFields: ['pricePerGpu'],
          knownPartial: { amount: '1000', currency: 'USD' },
        },
      },
    ])
    expect(view.ranking.gapToRunnerUp).toBeUndefined()
  })

  it('전환 지점을 분석할 수 있는 자체 운영 대안을 선택지로 제공한다', async () => {
    // Act
    const view = await crossoverOf()

    // Assert
    expect(view.selfHostCandidates).toEqual(['gpu-rental', 'gpu-instance'])
  })

  it('처리량과 운영 고정비를 바꾸면 전환 지점을 다시 계산한다', async () => {
    // Act
    const view = await crossoverOf({
      tokensPerGpuPerMonth: '10000000000',
      operatingCostPerMonth: '0',
    })

    // Assert
    expect(view.throughput).toEqual({ tokensPerGpuPerMonth: '10000000000', source: 'estimated' })
    expect(view.operatingCostPerMonth).toEqual(usd('0'))
    expect(view.crossovers).toEqual([
      {
        apiOptionId: 'api-balanced',
        result: {
          status: 'found',
          monthlyTokens: '1013888889',
          selfHostCost: { amount: '730', currency: 'USD' },
          apiCost: { amount: '730.00000008', currency: 'USD' },
        },
      },
    ])
  })

  it('선택한 사용량에서 자체 운영이 저렴해지는 처리량 임계값을 계산한다', async () => {
    // Act
    const view = await crossoverOf({ operatingCostPerMonth: '0', monthlyTokens: '5000000000' })

    // Assert
    expect(view.threshold).toEqual({
      apiOptionId: 'api-balanced',
      result: {
        status: 'found',
        tokensPerGpuPerMonth: '1300000000',
        selfHostCost: { amount: '2920', currency: 'USD' },
        apiCost: { amount: '3600', currency: 'USD' },
      },
    })
  })

  it('시나리오에 측정 처리량이 있으면 출처와 측정일을 표시한다', async () => {
    // Act
    const view = await crossoverOf(
      {},
      syntheticScenario({
        throughput: {
          tokensPerGpuPerMonth: '3000000000',
          source: 'measured',
          sourceRef: 'bench.csv',
          measuredAt: '2026-09-01',
        },
      }),
    )

    // Assert
    expect(view.throughput).toEqual({
      tokensPerGpuPerMonth: '3000000000',
      source: 'measured',
      sourceRef: 'bench.csv',
      measuredAt: '2026-09-01',
    })
  })

  it.each<[string, CrossoverSettings, string]>([
    [
      '임대 대안이 아닌 자체 운영 대안',
      { selfHostOptionId: 'api-basic' },
      'crossover.selfHostOptionId',
    ],
    ['처리량 형식', { tokensPerGpuPerMonth: '-1' }, 'crossover.tokensPerGpuPerMonth'],
    ['운영 고정비 형식', { operatingCostPerMonth: 'abc' }, 'crossover.operatingCostPerMonth'],
    ['사용량 범위', { monthlyTokens: '0' }, 'crossover.monthlyTokens'],
  ])('잘못된 설정은 INVALID_SCENARIO로 반환한다: %s', async (_label, settings, path) => {
    // Act
    const result = await createUseCase().execute(syntheticScenario(), settings)

    // Assert
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('INVALID_SCENARIO')
    expect(result.error.issues.map((issue) => issue.path)).toEqual([path])
  })

  it('자체 운영 대안을 지정하면 그 대안의 단위 단가와 GPU 수로 계산한다', async () => {
    // Act
    const view = await crossoverOf(
      { selfHostOptionId: 'gpu-instance' },
      syntheticScenario({ pricingCondition: 'on_demand' }),
    )

    // Assert
    expect(view.selfHostOptionId).toBe('gpu-instance')
    expect(view.costsAtUsage.find((item) => item.optionId === 'gpu-instance')).toMatchObject({
      optionId: 'gpu-instance',
      cost: usd('12680'),
      provisionedGpus: '8',
    })
  })

  it('선택한 단가 조건의 단가가 없는 대안은 전환 지점과 처리량 임계값이 미산정이다', async () => {
    // Act
    const view = await crossoverOf({ selfHostOptionId: 'gpu-instance' })

    // Assert
    const missingPrice = {
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['pricePerGpu'],
    }
    expect(view.crossovers[0]?.result).toEqual(missingPrice)
    expect(view.threshold.result).toEqual(missingPrice)
    expect(view.series.find((series) => series.kind === 'gpu')?.points[0]?.cost.status).toBe(
      'unknown',
    )
  })

  it('API 대안의 비용이 모두 미산정이면 처리량 임계값은 첫 API 대안 기준으로 미산정이다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'api-balanced' && option.kind === 'api' ? { ...option, pricing: {} } : option,
      ),
    })

    // Act
    const view = await crossoverOf({}, syntheticScenario(), release)

    // Assert
    expect(view.threshold).toEqual({
      apiOptionId: 'api-balanced',
      result: {
        status: 'unknown',
        reasonCode: 'MISSING_PRICE',
        missingFields: ['inputPrice', 'outputPrice'],
      },
    })
  })

  it('마지막 기간의 사용량이 0이면 사용량 범위의 최솟값을 기본 사용량으로 쓴다', async () => {
    // Arrange
    const scenario = withParticipation(syntheticScenario(), {
      chat: { Y1: '0.5', Y2: '0' },
      analysis: { Y1: '0.2', Y2: '0' },
    })

    // Act
    const view = await crossoverOf({}, scenario)

    // Assert
    expect(view.usagePresets.map((preset) => preset.monthlyTokens)).toEqual(['250000000', '0'])
    expect(view.monthlyTokens).toBe('1000000')
    expect(view.inputShare).toBe('0.56')
  })

  it('대안을 사용할 수 있는 업무의 사용량이 모두 0이면 INVALID_SCENARIO로 반환한다', async () => {
    // Arrange
    const scenario = withParticipation(syntheticScenario(), { chat: noUsage, analysis: noUsage })

    // Act
    const result = await createUseCase().execute(scenario, {})

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: [{ path: 'crossover.selfHostOptionId', code: 'NO_USAGE' }],
      },
    })
  })

  it('같은 등급의 API 대안이 없는 자체 운영 대안은 분석하지 않는다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.filter((option) => option.id !== 'api-balanced'),
    })
    const scenario = syntheticScenario({
      baselineSelection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'api-flagship' },
    })

    // Act
    const result = await createUseCase(release).execute(scenario, {})

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: { issues: [{ path: 'crossover.selfHostOptionId', code: 'NO_API_OPTION' }] },
    })
  })

  it('설정이 다르면 계산 실행 ID가 다르다', async () => {
    // Act
    const [plain, adjusted] = await Promise.all([
      crossoverOf(),
      crossoverOf({ selfHostOptionId: 'gpu-rental', monthlyTokens: '1000000000.0' }),
    ])

    // Assert
    expect(adjusted.record.runId).not.toBe(plain.record.runId)
    expect(adjusted.monthlyTokens).toBe('1000000000')
  })

  it('기본 설정으로 분석하면 다른 화면과 같은 계산 실행 ID를 사용한다', async () => {
    // Arrange
    const mix = await new BuildDeploymentMix({
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
    }).execute(syntheticScenario())
    if (!mix.ok) throw new Error(JSON.stringify(mix.error))

    // Act
    const [implicit, explicit] = await Promise.all([
      crossoverOf(),
      crossoverOf({ selfHostOptionId: 'gpu-rental' }),
    ])

    // Assert
    expect(implicit.record.runId).toBe(mix.value.record.runId)
    expect(explicit.record.runId).toBe(mix.value.record.runId)
  })

  it('API 대안을 사용할 수 없는 업무는 사용량에서 제외한다', async () => {
    // Arrange: 자체 관리 환경이 필요한 업무는 API 대안으로 옮길 수 없다.
    const scenario = withWorkload(
      syntheticScenario({
        baselineSelection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      'analysis',
      { dataRequirement: 'self_managed_only' },
    )

    // Act
    const view = await crossoverOf({}, scenario)

    // Assert
    expect(view.workloadIds).toEqual(['chat'])
    expect(view.usagePresets.map((preset) => preset.monthlyTokens)).toEqual([
      '200000000',
      '400000000',
    ])
    expect(view.inputShare).toBe('0.5')
  })
})

describe('AnalyzeCrossover 응답 속도 조건', () => {
  it('사용량에 포함한 업무의 응답 속도 목표를 자체 운영 비용에 반영한다', async () => {
    // Arrange
    const curve = syntheticScenario({ throughput: measuredCurve('60') })
    const targeted = withWorkload(curve, 'chat', { responseTarget: RESPONSE_TARGET_50 })
    const gpuCost = (view: CrossoverViewDto) =>
      view.costsAtUsage.find(({ optionId }) => optionId === 'gpu-rental')

    // Act
    const [without, withTarget] = await Promise.all([
      crossoverOf({}, curve),
      crossoverOf({}, targeted),
    ])

    // Assert: 월 500M 중 chat 400M은 목표 50의 처리량 0.36B로, analysis 100M은 1.0B로 나눠 GPU 2개다.
    expect(without.responseTargets).toEqual([])
    expect(withTarget.responseTargets).toEqual([{ workloadId: 'chat', interactivity: '50' }])
    expect(gpuCost(without)?.provisionedGpus).toBe('1')
    expect(gpuCost(withTarget)?.provisionedGpus).toBe('2')
  })
})

describe('AnalyzeCrossover 하드웨어 대안', () => {
  function hardwareUseCase() {
    return new AnalyzeCrossover({
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
    })
  }

  async function hardwareCrossoverOf(
    settings: CrossoverSettings = {},
    scenario = hardwareScenario(),
  ): Promise<CrossoverViewDto> {
    const result = await hardwareUseCase().execute(scenario, settings)
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    return result.value
  }

  it('같은 등급의 API 대안이 있는 하드웨어 대안을 자체 운영 대안 선택지에 포함한다', async () => {
    // Act
    const view = await hardwareCrossoverOf()

    // Assert
    expect(view.selfHostOptionId).toBe('gpu-rental')
    expect(view.selfHostCandidates).toEqual(['gpu-rental', 'gpu-instance', 'hw-b200'])
    expect(view).not.toHaveProperty('measured')
  })

  it('하드웨어 대안을 선택하면, 업무별 측정 곡선으로 GPU 수를 산정하고, 측정 처리량을 반환한다', async () => {
    // Act: 운영점 30의 처리량은 1,360토큰/초 × 3,600초 × 730시간 × 가동률 0.75 = GPU당 월 2,680,560,000토큰이다.
    const view = await hardwareCrossoverOf({ selfHostOptionId: 'hw-b200' })

    // Assert
    expect(view).toMatchObject({
      tier: 'balanced',
      selfHostOptionId: 'hw-b200',
      apiOptionIds: ['api-balanced'],
      workloadIds: ['chat', 'analysis'],
      monthlyTokens: '500000000',
    })
    expect(view.measured).toEqual({ tokensPerGpuPerMonth: '2680560000', approximated: true })
    const hardware = view.costsAtUsage.find(({ optionId }) => optionId === 'hw-b200')
    expect(hardware).toMatchObject({ cost: usd('3920'), provisionedGpus: '1' })
    expect(hardware?.evidence[0]?.formulaId).toBe('capacity.gpu_count_by_workload_curve')
  })

  it('하드웨어 대안의 사용량은 측정 곡선을 적용한 업무만 포함한다', async () => {
    // Arrange
    const scenario = hardwareScenario([
      hardwareOptionInput({
        workloads: { analysis: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '30' } },
      }),
    ])

    // Act
    const view = await hardwareCrossoverOf({ selfHostOptionId: 'hw-b200' }, scenario)

    // Assert
    expect(view.workloadIds).toEqual(['analysis'])
    expect(view.usagePresets.map(({ monthlyTokens }) => monthlyTokens)).toEqual([
      '50000000',
      '100000000',
    ])
  })

  it('처리량 조작 값은 하드웨어 대안의 GPU 수 산정과 측정 처리량을 바꾸지 않는다', async () => {
    // Act
    const [plain, adjusted] = await Promise.all([
      hardwareCrossoverOf({ selfHostOptionId: 'hw-b200' }),
      hardwareCrossoverOf({ selfHostOptionId: 'hw-b200', tokensPerGpuPerMonth: '100000000' }),
    ])

    // Assert
    expect(adjusted.costsAtUsage).toEqual(plain.costsAtUsage)
    expect(adjusted.measured).toEqual(plain.measured)
  })

  it('시나리오에 없는 대안을 지정하면, INVALID_SCENARIO로 반환한다', async () => {
    // Act
    const result = await hardwareUseCase().execute(hardwareScenario(), {
      selfHostOptionId: 'hw-h100',
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: [{ path: 'crossover.selfHostOptionId', code: 'UNSUPPORTED_OPTION' }],
      },
    })
  })
})

describe('AnalyzeCrossover 표시 통화', () => {
  it('원화로 표시하면 곡선, 사용량별 비용, 순위, 전환 지점, 임계값을 모두 같은 환율로 환산한다', async () => {
    // Act
    const [inUsd, inKrw] = await Promise.all([
      crossoverOf(),
      crossoverOf({}, syntheticScenario({ displayCurrency: 'KRW' })),
    ])

    // Assert
    expect(withoutRecord(inKrw)).toEqual(withoutRecord(convertedToKrw(inUsd)))
  })

  it('운영 고정비는 USD로 입력받고, 결과에는 환산한 금액과 입력 금액을 함께 반환한다', async () => {
    // Act
    const view = await crossoverOf(
      { operatingCostPerMonth: '2500' },
      syntheticScenario({ displayCurrency: 'KRW' }),
    )

    // Assert
    expect(view.operatingCostPerMonth).toEqual({
      status: 'calculated',
      value: { amount: '3250000', currency: 'KRW', original: { amount: '2500', currency: 'USD' } },
    })
  })
})
