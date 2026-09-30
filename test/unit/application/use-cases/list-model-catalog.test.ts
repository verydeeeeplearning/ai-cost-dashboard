import { describe, expect, it, vi } from 'vitest'
import type { CatalogModelDto, ModelCatalogQuery } from '@/application/dtos/model-catalog'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { FakeReferenceDataRepository } from '../../../support/application'
import {
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import {
  catalogRelease,
  FakeModelCatalogRepository,
  syntheticCatalog,
} from '../../../support/catalog'

const usd = (amount: string) => ({ amount, currency: 'USD' })

function lister(
  release: ScopedRelease = catalogRelease(),
  catalogs = new FakeModelCatalogRepository(),
): ListModelCatalog {
  return new ListModelCatalog({
    referenceData: new FakeReferenceDataRepository(release),
    catalogs,
  })
}

async function catalogOf(query: ModelCatalogQuery = {}, release?: ScopedRelease) {
  const result = await lister(release).execute({ releaseId: 'synthetic-release', ...query })
  if (!result.ok) {
    throw new Error(`모델 목록 조회 실패: ${result.error.code}`)
  }
  return result.value
}

async function modelOf(id: string, release?: ScopedRelease): Promise<CatalogModelDto> {
  const model = (await catalogOf({}, release)).models.find((item) => item.id === id)
  if (model === undefined) {
    throw new Error(`모델이 없다: ${id}`)
  }
  return model
}

describe('ListModelCatalog 모델 목록', () => {
  it('릴리스 정보, 원본 설명, 필터 전 모델 수와 모델 단가표 순서의 모델을 반환한다', async () => {
    // Act
    const catalog = await catalogOf()

    // Assert
    expect(catalog.release).toEqual({
      releaseId: 'synthetic-release',
      title: '합성 기준정보',
      priceAsOf: '2026-06',
      verification: 'unverified',
      currency: 'USD',
    })
    expect(catalog.sourceNote).toBe('테스트용 합성 모델 목록이다.')
    expect(catalog.totalModels).toBe(4)
    expect(catalog.models.map(({ id }) => id)).toEqual(['alpha', 'beta', 'gamma', 'delta'])
    expect(catalog.models[0]).toMatchObject({
      id: 'alpha',
      name: 'Alpha',
      company: 'Open Lab',
      weights: 'open',
      qualityTier: 'balanced',
      useCase: 'Chat',
      capabilities: 'Fast',
      sourceRef: 'Models!B1',
      aliases: [],
    })
  })

  it('모델 단가표의 단가를 목록 단가로 사용하고, 워크북 단가 기록과 API 대안 단가를 출처 순서로 반환한다', async () => {
    // Act
    const alpha = await modelOf('alpha')

    // Assert: 금액은 10진수 표기로 바꾸므로 비용 분석표의 '0.10'은 '0.1'이다.
    expect(alpha.listPrice).toEqual({
      source: 'model_price_sheet',
      recordedName: 'Alpha',
      inputPerMillion: usd('0.1'),
      outputPerMillion: usd('0.3'),
      sourceRef: 'Models!H1:I1',
    })
    expect(alpha.tokenPrices).toEqual([
      alpha.listPrice,
      {
        source: 'cost_analysis',
        recordedName: 'Alpha',
        inputPerMillion: usd('0.1'),
        outputPerMillion: usd('0.3'),
        sourceRef: 'Cost!G1:H1',
        note: '업무 블록 2개에 기록되어 있다.',
      },
      {
        source: 'deployment_option',
        recordedName: 'Alpha, Omega 7B',
        inputPerMillion: usd('0.5'),
        outputPerMillion: usd('1'),
        sourceRef: 'Price!api-balanced',
        option: { id: 'api-balanced', name: 'API api-balanced', channel: 'api' },
      },
    ])
  })

  it('별칭으로 기록한 단가, 조사 기록, 공통 지표를 모델에 연결하고 원문의 모델 표기를 함께 반환한다', async () => {
    // Act
    const beta = await modelOf('beta')

    // Assert
    expect(beta.aliases).toEqual([
      { name: 'Vendor Beta', sourceRef: 'Research!C2', note: '조사표는 공급사 이름을 붙였다.' },
    ])
    expect(
      beta.tokenPrices.map(({ source, recordedName, inputPerMillion, outputPerMillion }) => [
        source,
        recordedName,
        inputPerMillion.amount,
        outputPerMillion.amount,
      ]),
    ).toEqual([
      ['model_price_sheet', 'Beta', '5', '2.5'],
      ['cost_analysis', 'Beta', '0.6', '3.6'],
      ['research', 'Vendor Beta', '0.5', '2.5'],
      ['deployment_option', 'Beta', '5', '10'],
    ])
    expect(beta.profiles).toEqual([
      {
        recordedName: 'Vendor Beta',
        sourceRef: 'Research!C2:O2',
        description: 'Beta 설명',
        strengths: '추론',
      },
    ])
  })

  it('워크북 단가 기록이 서로 다르면 불일치로 판단하고, 여러 모델이 함께 쓰는 대안 단가는 판단에서 제외한다', async () => {
    // Act
    const catalog = await catalogOf()

    // Assert: Alpha는 대안 단가(0.5/1)가 워크북 단가(0.1/0.3)와 다르지만 일치로 판단한다.
    expect(catalog.models.map(({ id, priceAgreement }) => [id, priceAgreement])).toEqual([
      ['alpha', 'consistent'],
      ['beta', 'inconsistent'],
      ['gamma', 'single'],
      ['delta', 'none'],
    ])
    expect(catalog.models.find(({ id }) => id === 'delta')).not.toHaveProperty('listPrice')
  })

  it('GPU 대안의 단가를 단가 조건별 행으로 반환하고, GPU 1개 단가와 구성 단위 단가를 구분한다', async () => {
    // Act
    const alpha = await modelOf('alpha')

    // Assert
    const rental = { id: 'gpu-rental', name: 'GPU 임대', channel: 'gpu' }
    expect(alpha.gpuPrices).toEqual([
      {
        option: rental,
        recordedName: 'Alpha, Omega 7B',
        hosting: 'neocloud',
        hardware: 'A100',
        gpusPerUnit: '1',
        acquisition: 'rental',
        billingUnit: 'gpu_hour',
        pricingCondition: 'on_demand',
        per: 'gpu',
        price: usd('2'),
        sourceRef: 'Gpu!OD',
      },
      {
        option: rental,
        recordedName: 'Alpha, Omega 7B',
        hosting: 'neocloud',
        hardware: 'A100',
        gpusPerUnit: '1',
        acquisition: 'rental',
        billingUnit: 'gpu_hour',
        pricingCondition: 'reserved_1_year',
        per: 'gpu',
        price: usd('1'),
        sourceRef: 'Gpu!R1',
      },
      {
        option: { id: 'gpu-instance', name: 'GPU 인스턴스', channel: 'gpu' },
        recordedName: 'Alpha',
        hosting: 'hyperscaler',
        hardware: 'A100 × 8',
        gpusPerUnit: '8',
        acquisition: 'rental',
        billingUnit: 'gpu_hour',
        pricingCondition: 'on_demand',
        per: 'unit',
        price: usd('16'),
        sourceRef: 'Gpu!I8',
      },
      {
        option: { id: 'gpu-owned', name: 'GPU 구매', channel: 'gpu' },
        recordedName: 'Alpha',
        hosting: 'on_premise',
        hardware: 'A100 × 8',
        gpusPerUnit: '8',
        acquisition: 'purchase',
        per: 'unit',
        price: usd('100000'),
        sourceRef: 'Capex!P1',
      },
    ])
  })

  it('좌석형 대안의 결제 방식별 좌석당 월 단가를 최소 좌석 수와 함께 반환한다', async () => {
    // Act
    const beta = await modelOf('beta')

    // Assert
    const seat = {
      option: { id: 'seat-team', name: '팀 좌석 구독', channel: 'seat' },
      recordedName: 'Beta',
      minimumSeats: { value: '5', sourceRef: 'Seat!MIN' },
    }
    expect(beta.seatPrices).toEqual([
      { ...seat, billing: 'monthly', pricePerSeatPerMonth: usd('30'), sourceRef: 'Seat!M' },
      { ...seat, billing: 'annual', pricePerSeatPerMonth: usd('25'), sourceRef: 'Seat!A' },
    ])
  })

  it('단가 행이 있는 공급 채널과 모델을 사용하는 대시보드 대안을 반환한다', async () => {
    // Act
    const catalog = await catalogOf()

    // Assert
    expect(
      catalog.models.map(({ id, channels, options }) => [
        id,
        channels,
        options.map((option) => option.id),
      ]),
    ).toEqual([
      ['alpha', ['api', 'gpu'], ['api-balanced', 'gpu-rental', 'gpu-instance', 'gpu-owned']],
      ['beta', ['api', 'seat'], ['api-flagship', 'seat-team']],
      ['gamma', ['api'], ['api-basic']],
      ['delta', [], []],
    ])
  })

  it('API 대안의 토큰 단가가 없으면 단가 행을 만들지 않고 대시보드 대안 목록에만 둔다', async () => {
    // Arrange
    const base = catalogRelease()
    const release: ScopedRelease = {
      ...base,
      options: base.options.map((option) =>
        option.id === 'api-basic' && option.kind === 'api'
          ? { ...option, pricing: { sourceRef: 'Price!unknown' } }
          : option,
      ),
    }

    // Act
    const gamma = await modelOf('gamma', release)

    // Assert
    expect(gamma.tokenPrices.map(({ source }) => source)).toEqual(['model_price_sheet'])
    expect(gamma.options).toEqual([{ id: 'api-basic', name: 'API api-basic', channel: 'api' }])
    // 워크북 단가 기록만 있어도 API 채널로 표시한다.
    expect(gamma.channels).toEqual(['api'])
  })

  it('공통 지표는 원문 값, 출처, 측정일을 반환하고, 측정일이 없으면 측정일을 두지 않는다', async () => {
    // Act
    const [alpha, beta] = await Promise.all([modelOf('alpha'), modelOf('beta')])

    // Assert
    expect(alpha.metrics).toEqual([
      {
        kind: 'context_window',
        value: '128K tokens',
        recordedName: 'Alpha',
        sourceRef: 'Models!K1',
      },
      { kind: 'max_output', value: '8K tokens', recordedName: 'Alpha', sourceRef: 'Models!K1' },
    ])
    expect(beta.metrics).toEqual([
      {
        kind: 'benchmark',
        label: 'SWE-Bench Verified',
        value: '80%',
        recordedName: 'Vendor Beta',
        sourceRef: 'Research!P2',
        measuredAt: '2026-05-01',
      },
      { kind: 'speed', value: '50 tokens/s', recordedName: 'Beta', sourceRef: 'Models!K2' },
    ])
  })
})

describe('ListModelCatalog 필터', () => {
  it.each<[string, ModelCatalogQuery, readonly string[]]>([
    ['품질 등급', { qualityTier: 'balanced' }, ['alpha', 'delta']],
    ['API 채널', { channel: 'api' }, ['alpha', 'beta', 'gamma']],
    ['GPU 채널', { channel: 'gpu' }, ['alpha']],
    ['좌석 구독 채널', { channel: 'seat' }, ['beta']],
    ['공개 가중치', { weights: 'open' }, ['alpha', 'gamma']],
    ['비공개 모델', { weights: 'closed' }, ['beta', 'delta']],
    ['품질 등급과 공개 여부', { qualityTier: 'balanced', weights: 'closed' }, ['delta']],
    ['세 조건 모두', { qualityTier: 'basic', channel: 'api', weights: 'open' }, ['gamma']],
    ['조건에 맞는 모델이 없는 조합', { qualityTier: 'flagship', channel: 'gpu' }, []],
  ])('%s 필터는 모든 조건에 맞는 모델만 남긴다', async (_case, query, expected) => {
    // Act
    const catalog = await catalogOf(query)

    // Assert
    expect(catalog.models.map(({ id }) => id)).toEqual(expected)
  })

  it('필터는 필터 전 모델 수와 연결하지 않은 이름 목록을 바꾸지 않는다', async () => {
    // Act
    const [all, filtered] = await Promise.all([catalogOf(), catalogOf({ channel: 'seat' })])

    // Assert
    expect(filtered.totalModels).toBe(4)
    expect(filtered.unlinkedNames).toEqual(all.unlinkedNames)
  })
})

describe('ListModelCatalog 연결하지 않은 이름', () => {
  it('모델에 연결하지 않은 이름은 기록 위치, 단가, 대시보드 대안, 사유와 함께 처음 나온 순서로 반환한다', async () => {
    // Act
    const catalog = await catalogOf()

    // Assert
    expect(catalog.unlinkedNames).toEqual([
      {
        name: 'Omega 7B',
        note: '모델 단가표에 없다.',
        sourceRefs: ['Cost!G3:H3'],
        tokenPrices: [
          {
            source: 'cost_analysis',
            recordedName: 'Omega 7B',
            inputPerMillion: usd('0.02'),
            outputPerMillion: usd('0.04'),
            sourceRef: 'Cost!G3:H3',
          },
        ],
        options: [
          { id: 'api-balanced', name: 'API api-balanced', channel: 'api' },
          { id: 'gpu-rental', name: 'GPU 임대', channel: 'gpu' },
        ],
      },
      {
        name: 'Alpha and Beta',
        sourceRefs: ['Research!C3:O3'],
        tokenPrices: [],
        options: [],
      },
    ])
  })
})

describe('ListModelCatalog 릴리스와 오류', () => {
  it('릴리스를 지정하지 않으면 기본 릴리스의 모델 목록을 반환한다', async () => {
    // Arrange
    const catalogs = new FakeModelCatalogRepository()

    // Act
    const result = await lister(catalogRelease(), catalogs).execute()

    // Assert
    expect(result.ok).toBe(true)
    expect(catalogs.requestedReleaseIds).toEqual(['synthetic-release'])
  })

  it('모델 목록이 없는 릴리스는 RELEASE_NOT_FOUND 결과를 반환한다', async () => {
    // Arrange
    const catalogs = new FakeModelCatalogRepository([
      syntheticCatalog({ releaseId: 'other-release' }),
    ])

    // Act
    const result = await lister(catalogRelease(), catalogs).execute({
      releaseId: 'synthetic-release',
    })

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'RELEASE_NOT_FOUND' } })
  })

  it('기준정보에 없는 릴리스는 RELEASE_NOT_FOUND 결과를 반환한다', async () => {
    // Act
    const result = await lister().execute({ releaseId: 'missing-release' })

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'RELEASE_NOT_FOUND' } })
  })

  it('반환한 목록은 변경할 수 없다', async () => {
    // Act
    const catalog = await catalogOf()

    // Assert
    expect(Object.isFrozen(catalog)).toBe(true)
    expect(Object.isFrozen(catalog.models[0]?.tokenPrices[0])).toBe(true)
    expect(Object.isFrozen(catalog.unlinkedNames)).toBe(true)
  })
})

describe('ListModelCatalog 자체 운영 후보', () => {
  const withBenchmarks = () =>
    new ListModelCatalog({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      catalogs: new FakeModelCatalogRepository(),
      benchmarks: new FakeBenchmarkRepository(),
      candidates: new FakeSelfHostCandidateRepository(),
    })

  it('자체 운영 후보 모델을 InferenceX 키, 측정 하드웨어, 측정 시나리오, 정밀도, 최신 측정일과 함께 반환한다', async () => {
    // Act
    const result = await withBenchmarks().execute({ releaseId: 'synthetic-release' })

    // Assert
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.benchmarkSource).toEqual({
      snapshotId: 'inferencex-2026-09-29',
      name: 'SemiAnalysis InferenceX™',
      retrievedAt: '2026-09-29',
    })
    expect(result.value.selfHostCandidates).toEqual([
      {
        benchmarkModelKey: 'alpha-bench',
        name: 'Alpha-Bench',
        company: 'Open Lab',
        qualityTier: 'balanced',
        qualityBasis: '모델 목록의 등급이다.',
        catalogModelId: 'alpha',
        hardwareIds: ['h100', 'b200'],
        scenarioIds: ['1k/1k', '8k/1k'],
        precisions: ['fp8'],
        latestMeasuredAt: '2026-09-20',
      },
      {
        benchmarkModelKey: 'omega-bench',
        name: 'Omega-Bench',
        company: 'Omega Lab',
        qualityTier: 'flagship',
        qualityBasis: '모델 목록에 없으므로 계획 초안의 분류를 유지한다.',
        hardwareIds: ['mi355x'],
        scenarioIds: ['8k/1k'],
        precisions: ['fp4'],
        latestMeasuredAt: '2026-09-25',
      },
    ])
  })

  it('모델 목록의 모델에는 후보가 지정한 목록 ID와 정확히 같을 때만 InferenceX 키와 측정 하드웨어 수를 연결한다', async () => {
    // Act
    const result = await withBenchmarks().execute({ releaseId: 'synthetic-release' })

    // Assert
    if (!result.ok) throw new Error(result.error.code)
    const models = new Map(result.value.models.map((model) => [model.id, model]))
    expect(models.get('alpha')?.benchmark).toEqual({
      modelKey: 'alpha-bench',
      modelName: 'Alpha-Bench',
      hardwareCount: 2,
    })
    expect(models.get('beta')?.benchmark).toBeUndefined()
    expect(models.get('gamma')?.benchmark).toBeUndefined()
  })

  it('이름이 비슷한 모델은 연결하지 않고, 목록에 없는 목록 ID의 후보는 모델 연결 없이 후보 목록에만 둔다', async () => {
    // Arrange: DeepSeek-V4-Flash와 DeepSeek-V4.1-Flash처럼 이름이 비슷한 후보가 목록 ID 없이 들어온다.
    const lister = new ListModelCatalog({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      catalogs: new FakeModelCatalogRepository(),
      benchmarks: new FakeBenchmarkRepository(),
      candidates: new FakeSelfHostCandidateRepository([
        {
          benchmarkModelKey: 'alpha-bench',
          benchmarkModelName: 'Alpha 1.1',
          company: 'Open Lab',
          qualityTier: 'balanced',
          qualityBasis: '근거',
        },
        {
          benchmarkModelKey: 'omega-bench',
          benchmarkModelName: 'Omega-Bench',
          company: 'Omega Lab',
          qualityTier: 'flagship',
          qualityBasis: '근거',
          catalogModelId: 'missing-model',
        },
      ]),
    })

    // Act
    const result = await lister.execute({ releaseId: 'synthetic-release' })

    // Assert
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.models.every(({ benchmark }) => benchmark === undefined)).toBe(true)
    expect(result.value.selfHostCandidates?.map((item) => item.catalogModelId)).toEqual([
      undefined,
      undefined,
    ])
  })

  it('모델 목록은 스냅숏 전체를 불러오지 않고 스냅숏 요약만 조회한다', async () => {
    // Arrange: 스냅숏 전체는 약 270KB이므로, 하드웨어 비교 화면만 불러온다(Task 4.11).
    const benchmarks = new FakeBenchmarkRepository()
    const getSnapshot = vi.spyOn(benchmarks, 'getSnapshot')
    const lister = new ListModelCatalog({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      catalogs: new FakeModelCatalogRepository(),
      benchmarks,
      candidates: new FakeSelfHostCandidateRepository(),
    })

    // Act
    const result = await lister.execute({ releaseId: 'synthetic-release' })

    // Assert
    if (!result.ok) throw new Error(result.error.code)
    expect(getSnapshot).not.toHaveBeenCalled()
    expect(result.value.selfHostCandidates?.map(({ hardwareIds }) => hardwareIds)).toEqual([
      ['h100', 'b200'],
      ['mi355x'],
    ])
  })

  it('요약에 없는 모델 키의 후보는 빈 측정 범위로 반환한다', async () => {
    // Arrange
    const lister = new ListModelCatalog({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      catalogs: new FakeModelCatalogRepository(),
      benchmarks: new FakeBenchmarkRepository(),
      candidates: new FakeSelfHostCandidateRepository([
        {
          benchmarkModelKey: 'missing-bench',
          benchmarkModelName: 'Missing-Bench',
          company: 'Open Lab',
          qualityTier: 'balanced',
          qualityBasis: '근거',
          catalogModelId: 'alpha',
        },
      ]),
    })

    // Act
    const result = await lister.execute({ releaseId: 'synthetic-release' })

    // Assert
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.selfHostCandidates?.[0]).toMatchObject({
      hardwareIds: [],
      scenarioIds: [],
      precisions: [],
    })
    expect(result.value.selfHostCandidates?.[0]).not.toHaveProperty('latestMeasuredAt')
    expect(result.value.models.find(({ id }) => id === 'alpha')?.benchmark?.hardwareCount).toBe(0)
  })

  it('벤치마크 저장소가 없으면, 후보 목록과 연결 정보를 반환하지 않는다', async () => {
    // Act
    const catalog = await catalogOf()

    // Assert
    expect(catalog.selfHostCandidates).toBeUndefined()
    expect(catalog.benchmarkSource).toBeUndefined()
    expect(catalog.models.every(({ benchmark }) => benchmark === undefined)).toBe(true)
  })
})
