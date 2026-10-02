import { describe, expect, it } from 'vitest'
import type {
  HardwareComparisonSettings,
  HardwareComparisonViewDto,
  HardwareRowDto,
} from '@/application/dtos/hardware-comparison-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { CompareHardware } from '@/application/use-cases/compare-hardware'
import { decisionDraft } from '../../../support/decision-input'
import { input as concreteInput, releaseWithPrices } from '../../../support/concrete-api'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  RESPONSE_TARGET_50,
  syntheticRelease,
  syntheticScenario,
  withWorkload,
} from '../../../support/application'
import {
  comparisonCurves,
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeGpuPriceCatalogRepository,
  FakeSelfHostCandidateRepository,
  priceEntry,
  syntheticCurve,
  syntheticPriceCatalog,
  syntheticSnapshot,
} from '../../../support/benchmarks'

const oneK = { isl: 1024, osl: 1024 }
const snapshot = comparisonSnapshot()
const { plainB200, mtpB200 } = comparisonCurves

function createUseCase(
  benchmarks = snapshot,
  prices = syntheticPriceCatalog(),
  release = syntheticRelease(),
) {
  return new CompareHardware({
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository(benchmarks),
    candidates: new FakeSelfHostCandidateRepository(),
    prices: new FakeGpuPriceCatalogRepository(prices),
  })
}

async function compare(
  settings: HardwareComparisonSettings = {},
  scenario: ScenarioInput = syntheticScenario(),
): Promise<HardwareComparisonViewDto> {
  const result = await createUseCase().execute(scenario, settings)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

async function issuesOf(settings: HardwareComparisonSettings) {
  const result = await createUseCase().execute(syntheticScenario(), settings)
  if (result.ok) throw new Error('입력 오류가 필요하다')
  return { code: result.error.code, paths: result.error.issues.map(({ path }) => path) }
}

const row = (view: HardwareComparisonViewDto, hardwareId: string): HardwareRowDto => {
  const found = view.hardware.find((item) => item.hardwareId === hardwareId)
  if (found === undefined) throw new Error(`하드웨어가 없다: ${hardwareId}`)
  return found
}

const usd = (amount: string) => ({ amount, currency: 'USD' })

/** 값 시험의 운영점이다. 운영점 30에서 B200은 MTP 구성을 사용한다. */
const AT_30 = { operatingPoint: '30' } as const

describe('CompareHardware 기본 조건', () => {
  it.each(['방식 미선택', '없는 방식', '없는 업무', '없는 API'] as const)(
    '부분 초안의 누락·삭제된 비교 문맥을 거부한다: %s',
    async (kind) => {
      const draft = decisionDraft({
        workloadSetId:
          kind === '방식 미선택'
            ? null
            : kind === '없는 방식'
              ? 'outside'
              : decisionDraft().workloadSetId,
      })
      const result = await createUseCase().executeDraft(draft, {
        workloadId: kind === '없는 업무' ? 'outside' : 'analysis',
        modelKey: 'alpha-bench',
        ...(kind === '없는 API' ? { apiOptionId: 'outside' } : {}),
      })
      expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
      expect(draft.baselineSelection).toBeNull()
    },
  )
  it('현대 전체 입력에서도 명시 API 기준을 유지하며 GPU 선택을 다른 API로 대체하지 않는다', async () => {
    const source = concreteInput()
    const full = concreteInput({ selection: { ...source.selection, analysis: 'gpu-rental' } })
    const service = createUseCase(snapshot, syntheticPriceCatalog(), releaseWithPrices())
    const explicit = await service.execute(full, {
      workloadId: 'analysis',
      modelKey: 'alpha-bench',
      apiOptionId: 'api-balanced',
    })
    expect(explicit).toMatchObject({
      ok: true,
      value: { apiBaseline: { optionId: 'api-balanced' } },
    })
    const missing = await service.execute(full, { workloadId: 'analysis', modelKey: 'alpha-bench' })
    expect(missing.ok).toBe(true)
    if (missing.ok) expect(missing.value.apiBaseline).toBeUndefined()
  })
  it('선택한 API를 바꾼 뒤 이전 화면의 API ID를 유지한 비교를 거부한다', async () => {
    const result = await createUseCase().executeDraft(
      decisionDraft({ selection: { analysis: 'api-balanced' } }),
      { workloadId: 'analysis', modelKey: 'alpha-bench', apiOptionId: 'api-basic' },
    )
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: expect.arrayContaining([expect.objectContaining({ code: 'STALE_API_OPTION' })]),
      },
    })
  })
  it('최초 기준 전에도 명시한 업무·모델로 비교하고 현재 API 선택이 없으면 최저가로 대체하지 않는다', async () => {
    const draft = decisionDraft()
    const before = structuredClone(draft)
    const result = await createUseCase().executeDraft(draft, {
      workloadId: 'analysis',
      modelKey: 'alpha-bench',
      priceRegion: 'asia',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toMatchObject({
      workloadId: 'analysis',
      model: { key: 'alpha-bench' },
      priceRegion: 'asia',
      costBasis: 'workload_reference',
    })
    expect(result.value.apiBaseline).toBeUndefined()
    expect(draft).toEqual(before)
    expect(draft.baselineSelection).toBeNull()
  })
  it('부분 초안은 업무와 모델의 명시 선택 및 수요를 요구한다', async () => {
    for (const settings of [{}, { workloadId: 'analysis' }, { modelKey: 'alpha-bench' }]) {
      const result = await createUseCase().executeDraft(decisionDraft(), settings)
      expect(result.ok).toBe(false)
    }
    const draft = decisionDraft()
    const result = await createUseCase().executeDraft(
      { ...draft, workloads: draft.workloads.map((row) => ({ ...row, demand: {} })) },
      { workloadId: 'analysis', modelKey: 'alpha-bench' },
    )
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: expect.arrayContaining([expect.objectContaining({ code: 'MISSING' })]),
      },
    })
  })
  it('사용량이 있는 첫 업무, 요구 등급을 충족하는 첫 후보 모델, 가장 가까운 길이의 시나리오를 사용한다', async () => {
    // Act
    const view = await compare()

    // Assert: chat은 요청당 입력·출력 1,000토큰이므로, 1k/1k 측정값을 근사값으로 사용한다.
    expect(view.workloadId).toBe('chat')
    expect(view.model).toEqual({ key: 'alpha-bench', name: 'Alpha-Bench', qualityTier: 'balanced' })
    expect(view.scenarios).toEqual(['1k/1k', '8k/1k'])
    expect(view.scenario).toMatchObject({
      id: '1k/1k',
      isl: 1024,
      osl: 1024,
      approximated: true,
      workload: { inputTokens: '1000', outputTokens: '1000' },
      selection: 'length_match',
    })
    expect(view.scenario.distance).toBeGreaterThan(0)
    expect(view.precisions).toEqual(['fp4', 'fp8'])
    expect(view.precision).toBe('fp8')
  })

  it('운영점, 월 사용량, 가동률, 여유율, 운영 고정비의 기본값과 선택지를 반환한다', async () => {
    // Act
    const view = await compare()

    // Assert: 응답 속도 목표가 없으므로, H100(20~40)과 B200(20~90)의 공통 범위에서 가장 낮은 20을 사용한다.
    expect(view).toMatchObject({
      operatingPoint: '20',
      operatingPointSource: 'common_range',
      monthlyTokens: '400000000',
      utilization: '0.75',
      headroomFactor: '1',
      operatingCostPerMonth: usd('1000'),
      currency: 'USD',
    })
    expect(view.models.map(({ key }) => key)).toEqual(['alpha-bench', 'omega-bench'])
    expect(view.workloads).toEqual([
      { id: 'chat', name: '업무 chat', monthlyTokens: '400000000' },
      { id: 'analysis', name: '업무 analysis', monthlyTokens: '100000000' },
      { id: 'agent', name: '업무 agent', monthlyTokens: '60000000' },
    ])
  })

  it('하드웨어의 측정 범위에 공통 범위가 없으면, 기본 운영점 30을 사용한다', async () => {
    // Arrange: H100(50~60)과 B200(20~40)의 측정 범위가 겹치지 않는다.
    const disjoint = syntheticSnapshot({
      curves: [
        syntheticCurve({ ...oneK, date: '2026-09-20' }, [
          ['20', '1200', 64],
          ['40', '600', 8],
        ]),
        syntheticCurve({ ...oneK, hardwareId: 'h100' }, [
          ['50', '500', 64],
          ['60', '300', 16],
        ]),
      ],
    })

    // Act
    const result = await createUseCase(disjoint).execute(syntheticScenario(), {})

    // Assert
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.operatingPoint).toBe('30')
    expect(result.value.operatingPointSource).toBe('default')
  })

  it('응답 속도 목표가 있는 업무는 목표를 운영점으로 사용한다', async () => {
    // Arrange
    const scenario = withWorkload(syntheticScenario(), 'chat', {
      responseTarget: RESPONSE_TARGET_50,
    })

    // Act
    const view = await compare({}, scenario)

    // Assert
    expect(view.operatingPoint).toBe('50')
    expect(view.operatingPointSource).toBe('workload_target')
    expect(view.workloads[0]?.responseTarget).toBe('50')
  })

  it('요구 등급이 Flagship인 업무는 Flagship 후보 모델과 해당 모델이 측정한 시나리오를 사용한다', async () => {
    // Act
    const view = await compare({ workloadId: 'agent' })

    // Assert
    expect(view.model.key).toBe('omega-bench')
    expect(view.scenario.id).toBe('8k/1k')
    expect(view.precision).toBe('fp4')
    expect(view.hardware.map(({ hardwareId }) => hardwareId)).toEqual(['mi355x', 'a100'])
    expect(view.apiBaseline).toMatchObject({
      optionId: 'api-flagship',
      qualityTier: 'flagship',
      cost: { status: 'calculated', value: usd('400') },
    })
  })

  it('측정 출처, 스냅숏 ID와 내용 해시, 가격 목록 ID와 계산 기록을 반환한다', async () => {
    // Act
    const view = await compare()

    // Assert
    expect(view.source).toEqual({
      name: 'SemiAnalysis InferenceX™',
      snapshotId: 'inferencex-2026-09-29',
      contentHash: 'a'.repeat(64),
      apiVersion: 'v1',
      retrievedAt: '2026-09-29',
    })
    expect(view.priceCatalog).toEqual({
      catalogId: 'gpu-prices-2026-09',
      sourceNote: '합성 가격 목록이다.',
    })
    expect(view.record.releaseId).toBe('synthetic-release')
  })
})

describe('CompareHardware 하드웨어별 곡선과 운영점 값', () => {
  it('측정 하드웨어를 스냅숏 순서로 반환하고, 추정 처리량의 A100을 마지막에 둔다', async () => {
    // Act
    const view = await compare()

    // Assert
    expect(view.hardware.map(({ hardwareId, measurement }) => [hardwareId, measurement])).toEqual([
      ['h100', 'curve'],
      ['b200', 'curve'],
      ['a100', 'estimate'],
    ])
    expect(row(view, 'a100').estimate).toEqual({
      tokensPerGpuPerMonth: '1000000000',
      source: 'estimated',
    })
  })

  it('운영점에서 처리량이 가장 높은 구성의 곡선을 측정점, 지표 3개, 측정 범위, 구성, 실행 링크와 함께 반환한다', async () => {
    // Act
    const b200 = row(await compare(AT_30), 'b200')

    // Assert
    expect(b200.curveSelection).toBe('best_at_operating_point')
    expect(b200.curve).toMatchObject({
      id: mtpB200.id,
      framework: 'sglang',
      specDecoding: 'mtp',
      disaggregated: false,
      date: '2026-09-18',
      range: { min: '25', max: '90' },
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
    })
    expect(b200.curveOptions.map(({ id }) => id)).toEqual([plainB200.id, mtpB200.id])
    const first = b200.curve?.points[0]
    expect(first).toMatchObject({
      interactivity: '25',
      throughputPerGpu: '1500',
      tokensPerDollar: '1350000',
      concurrency: 64,
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
    })
    expect(Number(first?.costPerMillion)).toBeCloseTo(4_000_000 / 5_400_000, 9)
  })

  it('운영점의 처리량으로 GPU 수와 월 비용을 계산하고, 가격 목록의 공개 온디맨드 중앙값을 사용한다', async () => {
    // Act
    const b200 = row(await compare(AT_30), 'b200')

    // Assert: 1,360토큰/초 × 3,600 × 730 × 0.75 = GPU당 월 2,680,560,000토큰이다.
    expect(b200.operating).toMatchObject({
      status: 'calculated',
      throughputPerGpu: '1360',
      interpolated: true,
      monthlyThroughputPerGpu: '2680560000',
      requiredGpus: '1',
      provisionedGpus: '1',
      monthlyGpuCost: usd('2920'),
      monthlyTotal: usd('3920'),
    })
    expect(b200.price).toMatchObject({
      rule: 'public_median',
      source: 'public_list',
      hourlyPerGpu: '4',
      entry: { id: 'lambda-b200', provider: 'Lambda', asOf: '2026-09-29', gpusPerUnit: '1' },
    })
    expect(b200.gpusPerUnit).toBe('1')
    expect(b200.priceEntries.map(({ id }) => id)).toEqual(['lambda-b200', 'cloud-b200-8x'])
  })

  it('공개 가격이 없는 하드웨어는 참고 추정가를 선택하기 전까지 가격 입력 필요로 표시하고, GPU 수만 계산한다', async () => {
    // Act
    const h100Row = row(await compare(AT_30), 'h100')

    // Assert
    expect(h100Row.price).toBeUndefined()
    expect(h100Row.referenceAvailable).toBe(true)
    expect(h100Row.operating).toMatchObject({
      status: 'price_required',
      throughputPerGpu: '400',
      provisionedGpus: '1',
    })
    expect(h100Row.operating).not.toHaveProperty('monthlyTotal')
  })

  it('공개 온디맨드 가격이 있으면, 참고 추정가 항목이 있어도, 참고 추정가 적용을 제공하지 않고, 가격 항목에서 선택하게 한다', async () => {
    // Arrange: 참고 추정가 적용은 공개 가격이 없을 때만 가격을 바꾼다(H4). 따라서 공개 가격이 있으면, 선택을 제공하지 않는다.
    const prices = syntheticPriceCatalog([
      ...syntheticPriceCatalog().entries,
      priceEntry('semianalysis-b200', 'b200', '3', '1', 'SemiAnalysis', 'reference_estimate'),
    ])

    // Act
    const result = await createUseCase(snapshot, prices).execute(syntheticScenario(), AT_30)

    // Assert
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    const b200 = row(result.value, 'b200')
    expect(b200.referenceAvailable).toBe(false)
    expect(b200.price).toMatchObject({ rule: 'public_median' })
    expect(b200.priceEntries.map(({ id }) => id)).toContain('semianalysis-b200')
  })

  it('추정 처리량의 A100은 운영점과 관계없이 기준정보 처리량으로 GPU 수와 월 비용을 계산한다', async () => {
    // Act
    const a100 = row(await compare({ operatingPoint: '100' }), 'a100')

    // Assert
    expect(a100.curve).toBeUndefined()
    expect(a100.operating).toMatchObject({
      status: 'calculated',
      monthlyThroughputPerGpu: '1000000000',
      provisionedGpus: '1',
      monthlyTotal: usd('2460'),
    })
  })

  it('운영점을 이동하면, 곡선 선택과 운영점 값이 함께 바뀐다', async () => {
    // Act
    const view = await compare({ operatingPoint: '22' })

    // Assert: 22는 추측 디코딩 없음 구성만 측정 범위에 포함한다.
    expect(view.operatingPointSource).toBe('input')
    expect(row(view, 'b200').curve?.id).toBe(plainB200.id)
    expect(row(view, 'b200').operating).toMatchObject({ throughputPerGpu: '1160' })
    expect(row(view, 'h100').operating).toMatchObject({ throughputPerGpu: '480' })
  })

  it('운영점이 측정 범위 밖이면, 값을 계산하지 않고 가장 가까운 구성의 측정 범위를 반환한다', async () => {
    // Act
    const view = await compare({ operatingPoint: '100' })

    // Assert
    expect(row(view, 'b200').curve?.id).toBe(mtpB200.id)
    expect(row(view, 'b200').operating).toEqual({
      status: 'out_of_range',
      range: { min: '25', max: '90' },
    })
    expect(row(view, 'h100').operating).toEqual({
      status: 'out_of_range',
      range: { min: '20', max: '40' },
    })
  })

  it('업무 길이와 측정 길이가 다르면, 하드웨어별 결과와 곡선 근거에 근사를 표시한다', async () => {
    // Act
    const b200 = row(await compare(AT_30), 'b200')

    // Assert
    expect(b200.approximated).toBe(true)
    expect(b200.curve?.evidence.assumptions).toContainEqual({
      code: 'LENGTH_MATCH',
      value: 'nearest_scenario',
    })
  })
})

describe('CompareHardware 가격과 구성 선택', () => {
  it('참고 추정가를 선택하면, 참고 추정가로 계산하고, 가격 출처를 참고 추정가로 표시한다', async () => {
    // Act
    const h100Row = row(
      await compare({ ...AT_30, hardware: { h100: { useReference: true } } }),
      'h100',
    )

    // Assert
    expect(h100Row.price).toMatchObject({
      rule: 'reference_estimate',
      source: 'reference_estimate',
      hourlyPerGpu: '2',
      entry: { id: 'semianalysis-h100', provider: 'SemiAnalysis' },
    })
    expect(h100Row.operating).toMatchObject({ status: 'calculated', monthlyTotal: usd('2460') })
  })

  it('가격 항목을 선택하면, 해당 항목의 가격과 임대 단위로 GPU 수를 올림한다', async () => {
    // Act
    const b200 = row(
      await compare({ ...AT_30, hardware: { b200: { entryId: 'cloud-b200-8x' } } }),
      'b200',
    )

    // Assert: 필요 GPU 1개를 8개 단위로 임대하므로, 8개 × $6 × 730시간이다.
    expect(b200.price).toMatchObject({ rule: 'chosen_entry', hourlyPerGpu: '6' })
    expect(b200.gpusPerUnit).toBe('8')
    expect(b200.operating).toMatchObject({
      requiredGpus: '1',
      provisionedGpus: '8',
      monthlyGpuCost: usd('35040'),
      monthlyTotal: usd('36040'),
    })
  })

  it('조직 견적은 가격 목록보다 먼저 사용하고, 임대 단위는 하드웨어의 최소 임대 단위다', async () => {
    // Act
    const b200 = row(await compare({ ...AT_30, hardware: { b200: { orgQuote: '3.5' } } }), 'b200')

    // Assert
    expect(b200.price).toEqual({ rule: 'org_quote', source: 'org_quote', hourlyPerGpu: '3.5' })
    expect(b200.gpusPerUnit).toBe('1')
    expect(b200.operating).toMatchObject({ monthlyTotal: usd('3555') })
  })

  it('임대 단위와 구성을 직접 선택하면, 선택한 값으로 계산한다', async () => {
    // Act
    const b200 = row(
      await compare({
        ...AT_30,
        hardware: { b200: { gpusPerUnit: '8', curveId: plainB200.id } },
      }),
      'b200',
    )

    // Assert
    expect(b200.curveSelection).toBe('input')
    expect(b200.curve?.id).toBe(plainB200.id)
    expect(b200.operating).toMatchObject({
      throughputPerGpu: '1000',
      provisionedGpus: '8',
      monthlyTotal: usd('24360'),
    })
  })

  it('가격이 있는 측정 곡선으로 응답 속도 구간별 최저 비용 하드웨어와 교차점을 반환한다', async () => {
    // Act
    const view = await compare({
      ...AT_30,
      hardware: { h100: { useReference: true }, b200: { entryId: 'cloud-b200-8x' } },
    })

    // Assert: 20~25는 H100만 측정했고, 25 이후는 B200의 가격 대비 처리량이 더 크다.
    expect(view.envelope).toEqual([
      { hardwareId: 'h100', from: '20', to: '25' },
      { hardwareId: 'b200', from: '25', to: '90' },
    ])
    expect(view.crossings).toEqual([{ interactivity: '25', from: 'h100', to: 'b200' }])
  })

  it('같은 등급의 API 대안 중 대상 업무의 월 비용이 가장 낮은 대안을 비교 기준으로 반환한다', async () => {
    // Act
    const view = await compare()

    // Assert: chat의 월 입력·출력 200M토큰 × $0.5·$1이다.
    expect(view.apiBaseline).toMatchObject({
      optionId: 'api-balanced',
      name: 'API api-balanced',
      qualityTier: 'balanced',
      cost: { status: 'calculated', value: usd('300') },
    })
  })

  it('표시 통화가 원화이면, 월 비용을 원화로 환산하고, 원래 금액을 함께 반환한다', async () => {
    // Act
    const view = await compare(AT_30, syntheticScenario({ displayCurrency: 'KRW' }))

    // Assert
    expect(row(view, 'b200').operating).toMatchObject({
      monthlyTotal: { amount: '5096000', currency: 'KRW', original: usd('3920') },
    })
  })
})

describe('CompareHardware 가격 지역(아시아 가격 4단계)', () => {
  // 기본 범위 B200 중앙값은 Lambda 4이고, 아시아 범위는 AWS 도쿄 7, Azure 서울 9의 낮은 쪽 중앙값인 7이다. A100은
  // 지역이 없는 CoreWeave 가격만 있으므로, 아시아 범위에는 공개 가격이 없다.
  const asiaPrices = syntheticPriceCatalog([
    ...syntheticPriceCatalog().entries,
    { ...priceEntry('aws-b200-asia', 'b200', '7', '8', 'AWS'), region: 'ap-northeast-1' },
    {
      ...priceEntry('azure-b200-asia', 'b200', '9', '8', 'Microsoft Azure'),
      region: 'koreacentral',
    },
  ])
  const compareWith = async (settings: HardwareComparisonSettings) => {
    const result = await createUseCase(snapshot, asiaPrices).execute(syntheticScenario(), settings)
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    return result.value
  }

  it('가격 지역을 지정하지 않으면, 기본 범위 중앙값을 사용하고, 화면 값의 가격 지역은 default다', async () => {
    // Act
    const view = await compareWith(AT_30)

    // Assert
    expect(view.priceRegion).toBe('default')
    expect(row(view, 'b200').price).toMatchObject({ rule: 'public_median', hourlyPerGpu: '4' })
  })

  it('가격 지역이 아시아이면, 아시아 지역 가격의 중앙값을 사용하고, 가격 항목에 지역과 도시를 표시한다', async () => {
    // Act
    const view = await compareWith({ ...AT_30, priceRegion: 'asia' })

    // Assert
    const b200 = row(view, 'b200')
    expect(view.priceRegion).toBe('asia')
    expect(b200.price).toMatchObject({
      rule: 'public_median',
      hourlyPerGpu: '7',
      entry: { id: 'aws-b200-asia', region: 'ap-northeast-1', asiaCity: 'tokyo' },
    })
    expect(b200.gpusPerUnit).toBe('8')
    expect(b200.priceEntries.find(({ id }) => id === 'azure-b200-asia')).toMatchObject({
      region: 'koreacentral',
      asiaCity: 'seoul',
    })
    expect(b200.priceEntries.find(({ id }) => id === 'lambda-b200')).not.toHaveProperty('region')
  })

  it('아시아 범위에 공개 가격이 없는 하드웨어는 가격 입력 필요로 표시한다', async () => {
    // Act
    const view = await compareWith({ ...AT_30, priceRegion: 'asia' })

    // Assert
    const a100 = row(view, 'a100')
    expect(a100.price).toBeUndefined()
    expect(a100.operating).toMatchObject({ status: 'price_required' })
    expect(a100.referenceAvailable).toBe(false)
  })

  it('가격 지역이 다르면, 계산 기록의 입력 해시가 다르다', async () => {
    // Act
    const base = await compareWith({})
    const asia = await compareWith({ priceRegion: 'asia' })

    // Assert
    expect(asia.record.inputHash).not.toBe(base.record.inputHash)
  })
})

describe('CompareHardware 입력 검사', () => {
  it.each([
    [{ modelKey: 'unknown-bench' }, 'hardwareComparison.modelKey'],
    [{ workloadId: 'unknown' }, 'hardwareComparison.workloadId'],
    [{ scenarioId: 'agentic-traces' }, 'hardwareComparison.scenarioId'],
    [{ precision: 'int4' }, 'hardwareComparison.precision'],
    [{ operatingPoint: '0' }, 'hardwareComparison.operatingPoint'],
    [{ utilization: '1.5' }, 'hardwareComparison.utilization'],
    [{ hardware: { xyz: {} } }, 'hardwareComparison.hardware.xyz'],
    [{ hardware: { b200: { curveId: 'missing' } } }, 'hardwareComparison.hardware.b200.curveId'],
    [{ hardware: { b200: { gpusPerUnit: '3' } } }, 'hardwareComparison.hardware.b200.gpusPerUnit'],
    [
      { hardware: { b200: { entryId: 'coreweave-a100' } } },
      'hardwareComparison.hardware.b200.entryId',
    ],
    [{ hardware: { b200: { orgQuote: '-1' } } }, 'hardwareComparison.hardware.b200.orgQuote'],
    [{ priceRegion: 'europe' }, 'hardwareComparison.priceRegion'],
  ] as const)('%j은 INVALID_SCENARIO 오류의 %s 경로로 거부한다', async (settings, path) => {
    // Act
    const { code, paths } = await issuesOf(settings)

    // Assert
    expect(code).toBe('INVALID_SCENARIO')
    expect(paths).toContain(path)
  })

  it('조작 값이 다르면, 계산 기록의 입력 해시가 다르다', async () => {
    // Act
    const base = await compare()
    const moved = await compare({ operatingPoint: '40' })

    // Assert
    expect(moved.record.inputHash).not.toBe(base.record.inputHash)
  })
})
