import { describe, expect, it, vi } from 'vitest'
import type {
  ModelPerformanceSettings,
  ModelPerformanceViewDto,
} from '@/application/dtos/model-performance-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { CandidateDemandInput } from '@/application/scenario/decision-draft'
import { createDecisionDraft, draftForWorkloadSet } from '@/application/scenario/decision-draft'
import { CompareHardware } from '@/application/use-cases/compare-hardware'
import { CompareModelPerformance } from '@/application/use-cases/compare-model-performance'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeGpuPriceCatalogRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import {
  catalogRelease,
  FakeModelCatalogRepository,
  syntheticCatalog,
} from '../../../support/catalog'
import { releaseWithPrices, price, input as concreteInput } from '../../../support/concrete-api'
import { priceRevisionInput } from '../../../support/price-revision'
import {
  FakeModelPerformanceRepository,
  syntheticPerformanceSnapshot,
} from '../../../support/model-performance'

function comparer(snapshot = syntheticPerformanceSnapshot()) {
  return new CompareModelPerformance({
    referenceData: new FakeReferenceDataRepository(catalogRelease()),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository(),
    candidates: new FakeSelfHostCandidateRepository(),
    catalogs: new FakeModelCatalogRepository(),
    performance: new FakeModelPerformanceRepository(snapshot),
  })
}

async function compare(
  settings: ModelPerformanceSettings = { workloadId: 'analysis' },
  scenario: ScenarioInput = syntheticScenario(),
): Promise<ModelPerformanceViewDto> {
  const result = await comparer().execute(scenario, settings)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

const idsOf = (view: ModelPerformanceViewDto) => view.points.map(({ modelId }) => modelId)

describe('CompareModelPerformance', () => {
  it.each([
    ['정상 가격', {}, 'applicable', []],
    [
      '적용일 미확인',
      { effectiveFrom: null, effectiveDateStatus: 'unknown' as const },
      'evidence_needed',
      ['PRICE_EFFECTIVE_DATE_UNKNOWN'],
    ],
    [
      '컨텍스트 조건 미충족',
      { conditions: { contextTokens: { from: 1000000, until: null } } },
      'evidence_needed',
      ['PRICE_MISSING'],
    ],
  ])('%s 경로의 상태는 실제 가격 해석 결과와 일치한다', async (_name, changes, status, reasons) => {
    const base = releaseWithPrices([
      price('base-input', 'OpenAI', 'input_token', '1'),
      { ...price('base-output', 'OpenAI', 'output_token', '2'), ...changes },
    ])
    const release = {
      ...base,
      options: base.options.map((row) =>
        row.id === 'api-balanced' ? { ...row, model: 'Alpha' } : row,
      ),
    }
    const service = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(release),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository([syntheticCatalog({ schemaVersion: 3 })]),
      performance: new FakeModelPerformanceRepository(),
    })
    const input = syntheticScenario(),
      before = structuredClone(input)
    const result = await service.execute(input, { workloadId: 'chat' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const row = result.value.candidates?.find(({ id }) => id === 'alpha')
    expect(row?.application).toMatchObject({ status, routes: [{ status, reasons }] })
    expect(row?.applicableOptions?.length).toBe(status === 'applicable' ? 1 : 0)
    expect(input).toEqual(before)
  })

  it('가능한 공급 경로가 있으면 다른 경로의 가격 누락으로 전체를 차단하지 않는다', async () => {
    const base = releaseWithPrices([
      price('base-input', 'OpenAI', 'input_token', '1'),
      price('base-output', 'OpenAI', 'output_token', '2'),
      price('groq-input', 'Groq', 'input_token', '0.05'),
    ])
    const release = {
      ...base,
      options: base.options.map((row) =>
        row.id === 'api-balanced' ? { ...row, model: 'Alpha', responseSpeed: undefined } : row,
      ),
    }
    const service = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(release),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository([syntheticCatalog({ schemaVersion: 3 })]),
      performance: new FakeModelPerformanceRepository(),
    })
    const result = await service.execute(syntheticScenario(), { workloadId: 'chat' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const row = result.value.candidates?.find(({ id }) => id === 'alpha')
    expect(row?.application?.status).toBe('applicable')
    expect(row?.application?.routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ priceRevisionId: 'base-input', status: 'applicable' }),
        expect.objectContaining({
          priceRevisionId: 'groq-input',
          status: 'evidence_needed',
          reasons: ['PRICE_MISSING'],
        }),
      ]),
    )
    expect(row?.applicableOptions).toHaveLength(1)
  })

  it('업무 조건의 복수 위반을 보존하고 미검사 가격 사유를 만들지 않는다', async () => {
    const input = syntheticScenario({
      baselineSelection: { ...syntheticScenario().baselineSelection!, analysis: 'gpu-rental' },
      workloads: syntheticScenario().workloads.map((row) => ({
        ...row,
        dataRequirement:
          row.workloadId === 'analysis' ? ('self_managed_only' as const) : row.dataRequirement,
      })),
    })
    const result = await comparer().execute(input, { workloadId: 'analysis' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.candidates?.find(({ id }) => id === 'gamma')).toMatchObject({
      application: {
        status: 'blocked',
        routes: [{ reasons: ['TIER_INSUFFICIENT', 'DATA_CONSTRAINT'] }],
      },
    })
    expect(result.value.candidates?.find(({ id }) => id === 'alpha')).toMatchObject({
      application: {
        status: 'blocked',
        routes: [{ reasons: ['DATA_CONSTRAINT'] }],
      },
    })
  })

  it('응답 속도 근거가 없어도 적용 가능 상태를 유지하고 확인할 조건만 표시한다', async () => {
    const scenario = syntheticScenario({
      workloads: syntheticScenario().workloads.map((row) =>
        row.workloadId === 'chat'
          ? { ...row, responseTarget: { outputTokens: '20', completionSeconds: '2' } }
          : row,
      ),
    })
    const view = await compare({ workloadId: 'chat' }, scenario)
    expect(view.candidates?.find(({ id }) => id === 'alpha')).toMatchObject({
      application: {
        status: 'applicable',
        routes: [{ status: 'applicable', reasons: ['RESPONSE_SPEED_UNCONFIRMED'] }],
      },
      applicableOptions: [{ optionId: 'api-balanced', name: 'API api-balanced' }],
    })
  })

  it('이미 선택한 구체 대안과 원본 공급 경로가 같으면 설명을 중복 표시하지 않는다', async () => {
    const base = releaseWithPrices()
    const release = {
      ...base,
      options: base.options.map((row) =>
        row.id === 'api-balanced' ? { ...row, model: 'Alpha' } : row,
      ),
    }
    const service = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(release),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository([syntheticCatalog({ schemaVersion: 3 })]),
      performance: new FakeModelPerformanceRepository(),
    })
    const result = await service.execute(concreteInput(), { workloadId: 'chat' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const candidate = result.value.candidates?.find(({ id }) => id === 'alpha')
    expect(candidate?.application?.routes).toHaveLength(2)
    expect(candidate?.applicableOptions).toHaveLength(2)
  })

  it.each([
    ['업무 조건 불충족', false, 'agent', 'blocked', ['TIER_INSUFFICIENT']],
    ['입력 가격 근거 부족', true, 'chat', 'evidence_needed', ['PRICE_MISSING']],
  ])(
    '%s에서도 원본과 구체 대안의 표시 이름 차이로 같은 설명을 중복하지 않는다',
    async (_name, missingInput, workloadId, status, reasons) => {
      const base = missingInput
        ? releaseWithPrices([price('base-output', 'OpenAI', 'output_token', '2')])
        : releaseWithPrices()
      const release = {
        ...base,
        options: base.options.map((row) =>
          row.id === 'api-balanced' ? { ...row, model: 'Alpha' } : row,
        ),
      }
      const service = new CompareModelPerformance({
        referenceData: new FakeReferenceDataRepository(release),
        hasher: new FakeHasher(),
        catalogs: new FakeModelCatalogRepository([syntheticCatalog({ schemaVersion: 3 })]),
        performance: new FakeModelPerformanceRepository(),
      })
      const original = concreteInput()
      const input = missingInput
        ? concreteInput({ references: { ...original.references!, vendorPriceSelections: [] } })
        : original
      const before = structuredClone(input)
      const result = await service.execute(input, { workloadId })
      expect(result.ok).toBe(true)
      if (!result.ok) return
      const candidate = result.value.candidates?.find(({ id }) => id === 'alpha')
      expect(candidate?.application).toMatchObject({
        status,
        routes: [{ optionId: 'api-balanced', status, reasons }],
      })
      expect(candidate?.application?.routes).toHaveLength(1)
      expect(candidate?.applicableOptions).toEqual([])
      expect(input).toEqual(before)
    },
  )

  it('근거 부족 사유가 같아도 서로 다른 공급 가격 개정의 설명은 보존한다', async () => {
    const base = releaseWithPrices([
      price('base-input', 'OpenAI', 'input_token', '1'),
      price('groq-input', 'Groq', 'input_token', '0.05'),
    ])
    const release = {
      ...base,
      options: base.options.map((row) =>
        row.id === 'api-balanced' ? { ...row, model: 'Alpha' } : row,
      ),
    }
    const service = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(release),
      hasher: new FakeHasher(),
      catalogs: new FakeModelCatalogRepository([syntheticCatalog({ schemaVersion: 3 })]),
      performance: new FakeModelPerformanceRepository(),
    })
    const result = await service.execute(concreteInput(), { workloadId: 'chat' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const candidate = result.value.candidates?.find(({ id }) => id === 'alpha')
    expect(candidate?.application?.routes).toMatchObject([
      { priceRevisionId: 'base-input', status: 'evidence_needed', reasons: ['PRICE_MISSING'] },
      { priceRevisionId: 'groq-input', status: 'evidence_needed', reasons: ['PRICE_MISSING'] },
    ])
    expect(candidate?.application?.routes).toHaveLength(2)
    expect(candidate?.applicableOptions).toEqual([])
  })

  it('부분 초안은 비용 없는 목록이며 완료한 업무만 비교하고 다른 업무의 미입력과 이름은 유지한다', async () => {
    const release = catalogRelease(),
      empty = draftForWorkloadSet(createDecisionDraft(release.releaseId), release)
    const partial = await comparer().executeDraft(empty)
    expect(partial).toMatchObject({
      ok: true,
      value: { costBasis: 'model_listing', points: [], workloadId: 'chat' },
    })
    if (partial.ok) expect(partial.value.inputIssues!.length).toBeGreaterThan(0)
    const base = syntheticScenario()
    const draft = {
      ...empty,
      periods: base.periods,
      workloads: [
        {
          ...base.workloads[0]!,
          requiredTier: null,
          demand: {
            requestsPerUserPerDay: '1',
            inputTokensPerRequest: '100',
            outputTokensPerRequest: '50',
            multiplier: '1',
            workingDaysPerMonth: '20',
          },
        },
        ...empty.workloads.slice(1),
      ],
    }
    const result = await comparer().executeDraft(draft, { workloadId: 'chat' })
    expect(result).toMatchObject({
      ok: true,
      value: { costBasis: 'workload_reference', workloadId: 'chat' },
    })
    if (!result.ok) return
    expect(result.value.workloads.map((row) => row.name)).toEqual(
      release.workloads.map((row) => row.name),
    )
    expect(result.value.workloads[1]?.inputTokens).toBe('')
    expect(
      result.value.points.every((row) => row.periodCosts!.length === release.periods.length),
    ).toBe(true)
    expect(draft.baselineSelection).toBeNull()
    expect(draft.selection).toEqual({})
    expect(await comparer().executeDraft(empty, { workloadId: 'outside' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO' },
    })
    expect(await comparer().executeDraft({ ...empty, workloadSetId: 'outside' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO' },
    })
  })
  it('빈 초안의 전체 후보에는 가격·선택 지표 누락 행을 남기고 요청 비용과 견적 실행을 만들지 않는다', async () => {
    const result = await comparer().executeDraft(createDecisionDraft('synthetic-release'), {
      metric: 'gpqa_diamond',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toMatchObject({ costBasis: 'model_listing', workloadId: null, points: [] })
    expect(result.value.candidates?.map((row) => row.id)).toEqual([
      'alpha',
      'beta',
      'gamma',
      'delta',
    ])
    expect(result.value.candidates?.find((row) => row.id === 'beta')).toMatchObject({
      reasons: ['metric_missing'],
      price: { inputPerMillion: { amount: '5' } },
    })
    expect(result.value.candidates?.find((row) => row.id === 'delta')?.reasons).toEqual([
      'not_mapped',
      'price_missing',
    ])
    expect(result.value).not.toHaveProperty('record')
    expect(result.value.candidates?.every((row) => row.application === undefined)).toBe(true)
    expect(result.value.candidates?.some((row) => 'requestCost' in row)).toBe(false)
  })
  it('가격이 없는 후보도 실제 성능 점수를 보존하고 null 품질 조건과 필터 밖 현재 선택을 구분한다', async () => {
    const snapshot = syntheticPerformanceSnapshot()
    const delta = {
      ...snapshot.models[0]!,
      subject: { kind: 'catalog', catalogModelId: 'delta' } as const,
    }
    const result = await comparer({
      ...snapshot,
      models: [...snapshot.models, delta],
      excluded: [],
    }).execute(
      syntheticScenario({
        workloads: syntheticScenario().workloads.map((row) => ({ ...row, requiredTier: null })),
      }),
      { workloadId: 'analysis', weights: 'closed' },
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.candidates?.find((row) => row.id === 'delta')).toMatchObject({
      score: { value: '140' },
      reasons: ['price_missing'],
    })
    expect(result.value.points.every((row) => !row.meetsRequiredTier)).toBe(true)
    expect(result.value.currentSelection).toMatchObject({
      optionId: 'gpu-rental',
      model: 'Alpha, Omega 7B',
      inCandidates: false,
    })
  })
  it('다른 탐색 릴리스의 모델과 가격은 견적 입력·선택·원래 기준자료를 바꾸지 않는다', async () => {
    const original = catalogRelease(),
      latest = { ...original, releaseId: 'latest-release', title: '최신 후보', options: [] }
    const source = syntheticCatalog({
      releaseId: latest.releaseId,
      models: [syntheticCatalog().models[0]!],
      aliases: [],
    })
    const service = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(original, latest),
      hasher: new FakeHasher(),
      catalogs: { getCatalog: async () => source },
      performance: new FakeModelPerformanceRepository(),
    })
    const input = syntheticScenario(),
      before = JSON.stringify(input)
    const result = await service.execute(input, {
      workloadId: 'analysis',
      explorationReleaseId: latest.releaseId,
    })
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    expect(result).toMatchObject({ ok: true })
    expect(result.value).toMatchObject({
      estimateReleaseId: input.releaseId,
      price: { releaseId: latest.releaseId, title: latest.title },
    })
    expect(result.value.candidates?.map((row) => row.id)).toEqual(['alpha'])
    expect(JSON.stringify(input)).toBe(before)
    expect(result.value.points.every((row) => row.applicableOptions.length === 0)).toBe(true)
  })
  it('수요 없는 목록 탐색은 유지하고, 후보의 명시적인 0과 품질 미설정을 전체 견적이나 품질 충족으로 바꾸지 않는다', async () => {
    const listing = await new ListModelCatalog({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      catalogs: new FakeModelCatalogRepository(),
    }).execute({ releaseId: 'synthetic-release' })
    expect(listing.ok && listing.value.models.length).toBe(4)
    const base = syntheticScenario(),
      demand = {
        requestsPerUserPerDay: '0',
        inputTokensPerRequest: '0',
        outputTokensPerRequest: '0',
        multiplier: '1',
        workingDaysPerMonth: '20',
      }
    const hasher = {
      sha256Hex: vi.fn().mockRejectedValue(new Error('후보 비교는 견적 실행을 만들지 않는다')),
    }
    const service = new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher,
      catalogs: new FakeModelCatalogRepository(),
      performance: new FakeModelPerformanceRepository(syntheticPerformanceSnapshot()),
    })
    const result = await service.executeCandidates({
      releaseId: base.releaseId,
      workloadSetId: base.workloadSetId,
      periods: base.periods,
      workloads: [{ ...base.workloads[0]!, requiredTier: null, demand }],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.workloads[0]?.requiredTier).toBeNull()
    expect(
      result.value.points.every(
        (row) =>
          !row.meetsRequiredTier &&
          row.requestCost.amount === '0' &&
          row.periodCosts?.every(
            (cost) => cost.monthlyCost.amount === '0' && cost.periodCost.amount === '0',
          ),
      ),
    ).toBe(true)
    expect(hasher.sha256Hex).not.toHaveBeenCalled()
    expect(result.value).not.toHaveProperty('record')
  })
  it('선택·기준 조합 없는 업무 수요로 요청당·월·기간 참고 비용을 계산하며 반복 배수를 두 번 적용하지 않는다', async () => {
    const base = syntheticScenario(),
      workload = {
        ...base.workloads.find((row) => row.workloadId === 'analysis')!,
        participationRates: { Y1: '0.5', Y2: '0.5' },
        demand: {
          requestsPerUserPerDay: '2',
          inputTokensPerRequest: '2000',
          outputTokensPerRequest: '500',
          multiplier: '2',
          workingDaysPerMonth: '10',
        },
      }
    const demand: CandidateDemandInput = {
      releaseId: base.releaseId,
      workloadSetId: base.workloadSetId,
      periods: base.periods,
      workloads: [workload],
    }
    const result = await comparer().executeCandidates(demand, { workloadId: 'analysis' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const alpha = result.value.points.find((row) => row.modelId === 'alpha')!
    expect(result.value).toMatchObject({ costBasis: 'workload_reference', workloadId: 'analysis' })
    expect(result.value).not.toHaveProperty('selectedOptionId')
    expect(alpha).toMatchObject({
      selected: false,
      requestCost: { amount: '0.0007', currency: 'USD' },
      periodCosts: [
        {
          periodId: 'Y1',
          monthlyCost: { amount: '7', currency: 'USD' },
          periodCost: { amount: '84', currency: 'USD' },
        },
        {
          periodId: 'Y2',
          monthlyCost: { amount: '14', currency: 'USD' },
          periodCost: { amount: '168', currency: 'USD' },
        },
      ],
    })
    expect(result.value).not.toHaveProperty('baselineCost')
    expect(result.value).not.toHaveProperty('savingsRate')
    const legacy = await comparer().execute(
      {
        ...base,
        workloads: base.workloads.map((row) => (row.workloadId === 'analysis' ? workload : row)),
      },
      { workloadId: 'analysis' },
    )
    expect(
      legacy.ok && legacy.value.points.find((row) => row.modelId === 'alpha')?.requestCost,
    ).toEqual(alpha.requestCost)
  })
  it('후보 수요에 빠진 가정·빈칸·응답 목표 한쪽 누락이 있으면 예시 수요를 사용하지 않는다', async () => {
    const base = syntheticScenario(),
      row = base.workloads[0]!
    const input: CandidateDemandInput = {
      releaseId: base.releaseId,
      workloadSetId: base.workloadSetId,
      periods: base.periods,
      workloads: [row],
    }
    expect(await comparer().executeCandidates(input, { workloadId: row.workloadId })).toMatchObject(
      { ok: false, error: { code: 'INVALID_SCENARIO' } },
    )
    const demand = {
      requestsPerUserPerDay: '1',
      inputTokensPerRequest: '100',
      outputTokensPerRequest: '50',
      multiplier: '1',
      workingDaysPerMonth: '20',
    }
    expect(
      await comparer().executeCandidates(
        {
          ...input,
          workloads: [
            { ...row, demand, responseTarget: { outputTokens: '50', completionSeconds: '' } },
          ],
        },
        { workloadId: row.workloadId },
      ),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
    expect(
      await comparer().executeCandidates(
        { ...input, workloads: [{ ...row, demand }] },
        { workloadId: 'outside' },
      ),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
    const invalidVendor = await comparer().executeCandidates({
      ...input,
      workloads: [{ ...row, demand }],
      references: {
        publicReleaseId: base.releaseId,
        contractReleaseId: null,
        contractPolicy: 'public_only',
        valuationDate: '2026-10-01',
        exchangeRateRevisionId: null,
        throughputSelections: [],
        vendorPriceSelections: [{ optionId: 'outside', priceRevisionId: 'outside' }],
      },
    })
    expect(invalidVendor).toMatchObject({
      ok: false,
      error: {
        issues: expect.arrayContaining([
          expect.objectContaining({ code: 'VENDOR_PRICE_NOT_FOUND' }),
        ]),
      },
    })
  })
  it('지정한 과거 성능을 읽고 AA의 기본 지표를 ECI로 생성하지 않는다', async () => {
    const snapshot = syntheticPerformanceSnapshot({
      snapshotId: 'epoch-2026-10-01',
      metrics: [
        {
          id: 'artificial_analysis_intelligence_index',
          name: 'AA Intelligence Index',
          kind: 'index',
        },
      ],
      models: [],
    })
    const value = await comparer(snapshot).execute(syntheticScenario(), {
      snapshotId: snapshot.snapshotId,
    })
    expect(value).toMatchObject({
      ok: true,
      value: {
        source: { snapshotId: snapshot.snapshotId },
        metric: 'artificial_analysis_intelligence_index',
      },
    })
    const absent = await comparer(snapshot).execute(syntheticScenario(), {
      snapshotId: 'epoch-2026-09-30',
    })
    expect(absent).toMatchObject({
      ok: false,
      error: { code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND' },
    })
  })
  it('미분류 모델의 지표는 표시하지만 요구 등급 충족과 적용 가능한 대안으로 표시하지 않는다', async () => {
    const catalog = syntheticCatalog()
    const result = await new CompareModelPerformance({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(),
      candidates: new FakeSelfHostCandidateRepository(),
      catalogs: new FakeModelCatalogRepository([
        {
          ...catalog,
          models: catalog.models.map((model) => ({ ...model, qualityTier: null, weights: null })),
        },
      ]),
      performance: new FakeModelPerformanceRepository(syntheticPerformanceSnapshot()),
    }).execute(syntheticScenario(), { workloadId: 'analysis' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.points).toHaveLength(3)
    expect(
      result.value.points.every(
        (point) =>
          point.qualityTier === null &&
          !point.meetsRequiredTier &&
          !point.onEligibleFrontier &&
          point.applicableOptions.length === 0,
      ),
    ).toBe(true)
    expect(result.value.tierInversions).toEqual([])
    expect(result.value.candidates?.find((row) => row.id === 'alpha')).toMatchObject({
      application: {
        status: 'evidence_needed',
        reasons: ['QUALITY_TIER_UNCLASSIFIED'],
        routes: [{ status: 'evidence_needed', reasons: ['QUALITY_TIER_UNCLASSIFIED'] }],
      },
    })
  })

  it('선택한 업무의 요청당 토큰으로 모델별 혼합 단가, 요청 1건 비용, 품질 대비 비용을 계산하고, 지수가 높은 순서로 반환한다', async () => {
    // Act
    const view = await compare()

    // Assert
    expect(view.workloadId).toBe('analysis')
    expect(view.workloads.find(({ id }) => id === 'analysis')).toMatchObject({
      inputTokens: '2000',
      outputTokens: '500',
      multiplier: '1',
    })
    expect(view.metric).toBe('eci')
    expect(idsOf(view)).toEqual(['beta', 'gamma', 'alpha'])
    // Alpha: (2000 × 0.1 + 500 × 0.3) ÷ 2500 = 0.14, 요청 1건 = 350 ÷ 1,000,000
    expect(view.points.find(({ modelId }) => modelId === 'alpha')).toMatchObject({
      name: 'Alpha',
      qualityTier: 'balanced',
      weights: 'open',
      sourceModel: 'Alpha Epoch',
      score: { value: '140', low: '138', high: '142' },
      blendedPricePerMillion: { amount: '0.14', currency: 'USD' },
      requestCost: { amount: '0.00035', currency: 'USD' },
      qualityPerCost: '1000',
      price: { inputPerMillion: { amount: '0.1', currency: 'USD' }, sourceRef: 'Models!H1:I1' },
    })
  })

  it('파레토 선에 있는 모델을 표시한다', async () => {
    const view = await compare()

    expect(
      view.points.filter(({ onFrontier }) => onFrontier).map(({ modelId }) => modelId),
    ).toEqual(['beta', 'gamma'])
  })

  it('업무 요구 등급 충족 여부와, 요구 등급 이상 모델만으로 계산한 파레토 선을 표시한다', async () => {
    // Act
    const view = await compare()

    // Assert: Alpha는 Basic 모델 Gamma에 지배되지만, Balanced 이상 모델 중에서는 파레토 선에 있다.
    const byId = new Map(view.points.map((point) => [point.modelId, point]))
    expect(byId.get('gamma')).toMatchObject({ meetsRequiredTier: false, onEligibleFrontier: false })
    expect(byId.get('alpha')).toMatchObject({ meetsRequiredTier: true, onEligibleFrontier: true })
    expect(byId.get('beta')).toMatchObject({ meetsRequiredTier: true, onEligibleFrontier: true })
  })

  it('업무에 선택한 대안이 사용하는 모델과, 업무 조건을 충족하는 API 대안 중 그 모델을 사용하는 대안을 반환한다', async () => {
    // Act
    const view = await compare()

    // Assert
    expect(view.selectedOptionId).toBe('gpu-rental')
    const byId = new Map(view.points.map((point) => [point.modelId, point]))
    expect(byId.get('alpha')?.selected).toBe(true)
    expect(byId.get('beta')?.selected).toBe(false)
    expect(byId.get('alpha')?.applicableOptions).toEqual([
      { optionId: 'api-balanced', name: 'API api-balanced' },
    ])
    expect(byId.get('beta')?.applicableOptions).toEqual([
      { optionId: 'api-flagship', name: 'API api-flagship' },
    ])
    // Gamma의 대안(api-basic)은 Basic 등급이므로 Balanced 업무 조건을 충족하지 않는다.
    expect(byId.get('gamma')?.applicableOptions).toEqual([])
    expect(view.candidates?.find((row) => row.id === 'gamma')).toMatchObject({
      application: {
        status: 'blocked',
        routes: [{ optionId: 'api-basic', reasons: ['TIER_INSUFFICIENT'] }],
      },
    })
    expect(view.candidates?.find((row) => row.id === 'alpha')).toMatchObject({
      application: { status: 'applicable' },
    })
    expect(view.candidates?.find((row) => row.id === 'delta')).toMatchObject({
      application: { status: 'evidence_needed', reasons: ['API_SUPPLY_MISSING'] },
    })
  })

  it('대응하지 않은 모델, 선택한 지표가 없는 모델, 단가가 없는 모델을 사유와 함께 성능 자료 없음 목록에 반환한다', async () => {
    // Act
    const view = await compare({ workloadId: 'analysis', metric: 'gpqa_diamond' })

    // Assert
    expect(idsOf(view)).toEqual(['alpha', 'gamma'])
    expect(view.missing).toEqual([
      { modelId: 'beta', name: 'Beta', reason: 'metric_missing' },
      { modelId: 'delta', name: 'Delta', reason: 'not_mapped', note: '같은 이름이 없다.' },
    ])
  })

  it('시나리오가 API 대안에 공급업체 가격을 선택했으면 그 모델의 혼합 단가와 요청 비용을 선택한 가격으로 계산한다(2D 7-5)', async () => {
    // Arrange: api-balanced(Alpha)의 가격 선택에 기본 공급업체(OpenAI)와 Groq 가격을 둔다.
    const query = {
      scope: { kind: 'public' as const },
      modelId: 'alpha',
      optionId: 'api-balanced',
      provider: 'OpenAI',
      channel: 'native_api',
      region: null,
      valuationDate: '2026-09-28',
    }
    const perMillion = (
      id: string,
      provider: string,
      dimension: 'input_token' | 'output_token',
      rate: string,
    ) => priceRevisionInput({ ...query, id, provider, dimension, rate, unitQuantity: '1000000' })
    const base = catalogRelease()
    const release = {
      ...base,
      options: base.options.map((option) =>
        option.kind === 'api' && option.id === 'api-balanced'
          ? {
              ...option,
              priceSelection: {
                query,
                revisions: [
                  perMillion('openai-input', 'OpenAI', 'input_token', '0.1'),
                  perMillion('openai-output', 'OpenAI', 'output_token', '0.3'),
                  perMillion('groq-input', 'Groq', 'input_token', '0.05'),
                  perMillion('groq-output', 'Groq', 'output_token', '0.2'),
                ],
              },
            }
          : option,
      ),
    }
    const scenarioBase = syntheticScenario()
    const scenario: ScenarioInput = {
      ...scenarioBase,
      schemaVersion: 5,
      references: {
        publicReleaseId: scenarioBase.releaseId,
        contractReleaseId: null,
        contractPolicy: 'public_only',
        valuationDate: '2026-09-28',
        exchangeRateRevisionId: null,
        throughputSelections: [],
        vendorPriceSelections: [{ optionId: 'api-balanced', priceRevisionId: 'groq-input' }],
      },
    }
    const comparerOf = (target = release) =>
      new CompareModelPerformance({
        referenceData: new FakeReferenceDataRepository(target),
        hasher: new FakeHasher(),
        benchmarks: new FakeBenchmarkRepository(),
        candidates: new FakeSelfHostCandidateRepository(),
        catalogs: new FakeModelCatalogRepository(),
        performance: new FakeModelPerformanceRepository(syntheticPerformanceSnapshot()),
      })

    // Act
    const chosen = await comparerOf().execute(scenario, { workloadId: 'analysis' })
    const defaults = await comparerOf().execute(
      { ...scenario, references: { ...scenario.references!, vendorPriceSelections: [] } },
      { workloadId: 'analysis' },
    )

    // Groq 출력 단가가 없으면 선택한 공급업체 가격을 해석할 수 없으므로 가격 누락으로 남긴다.
    const withoutGroqOutput = {
      ...release,
      options: release.options.map((option) =>
        option.kind === 'api' && option.priceSelection !== undefined
          ? {
              ...option,
              priceSelection: {
                ...option.priceSelection,
                revisions: option.priceSelection.revisions.filter(({ id }) => id !== 'groq-output'),
              },
            }
          : option,
      ),
    }
    const unresolved = await comparerOf(withoutGroqOutput).execute(scenario, {
      workloadId: 'analysis',
    })

    // Assert: (2000 × 0.05 + 500 × 0.2) ÷ 2500 = 0.08이고, 선택이 없으면 대표 단가(0.1, 0.3)의 0.14다.
    const alphaOf = (result: typeof chosen) =>
      result.ok ? result.value.points.find(({ modelId }) => modelId === 'alpha') : undefined
    expect(alphaOf(chosen)).toMatchObject({
      price: {
        inputPerMillion: { amount: '0.05', currency: 'USD' },
        outputPerMillion: { amount: '0.2', currency: 'USD' },
        sourceRef: 'groq-input',
      },
      blendedPricePerMillion: { amount: '0.08', currency: 'USD' },
    })
    expect(alphaOf(defaults)).toMatchObject({
      blendedPricePerMillion: { amount: '0.14', currency: 'USD' },
    })
    expect(alphaOf(unresolved)).toBeUndefined()
    expect(unresolved.ok && unresolved.value.missing).toContainEqual({
      modelId: 'alpha',
      name: 'Alpha',
      reason: 'price_missing',
    })
    expect(
      unresolved.ok && unresolved.value.candidates?.find(({ id }) => id === 'alpha'),
    ).toMatchObject({
      reasons: ['price_missing'],
    })
    expect(
      unresolved.ok && unresolved.value.candidates?.find(({ id }) => id === 'alpha'),
    ).not.toHaveProperty('price')
  })

  it('성능 자료가 있어도 대표 단가가 없는 모델은 단가 없음으로 반환한다', async () => {
    // Arrange
    const base = syntheticPerformanceSnapshot()
    const delta = {
      ...base.models[0]!,
      subject: { kind: 'catalog', catalogModelId: 'delta' } as const,
    }
    const snapshot = syntheticPerformanceSnapshot({ models: [...base.models, delta], excluded: [] })

    // Act
    const result = await comparer(snapshot).execute(syntheticScenario(), { workloadId: 'analysis' })

    // Assert
    expect(result.ok && result.value.missing).toEqual([
      { modelId: 'delta', name: 'Delta', reason: 'price_missing' },
    ])
  })

  it('낮은 등급 모델의 지수가 높은 등급 모델보다 신뢰 구간을 넘어 높으면 등급 역전으로 반환한다', async () => {
    const view = await compare()

    expect(view.tierInversions).toEqual([
      {
        lowerTier: { modelId: 'gamma', name: 'Gamma', qualityTier: 'basic' },
        higherTier: { modelId: 'alpha', name: 'Alpha', qualityTier: 'balanced' },
      },
    ])
  })

  it('가중치 공개 조건을 지정하면 조건을 만족하는 모델만 비교하고, 파레토 선을 다시 계산한다', async () => {
    // Act
    const view = await compare({ workloadId: 'analysis', weights: 'open' })

    // Assert: 공개 가중치 모델은 Alpha, Gamma이고, Gamma가 Alpha보다 싸고 지수가 높다.
    expect(view.weights).toBe('open')
    expect(idsOf(view)).toEqual(['gamma', 'alpha'])
    expect(
      view.points.filter(({ onFrontier }) => onFrontier).map(({ modelId }) => modelId),
    ).toEqual(['gamma'])
    expect(view.missing).toEqual([])
  })

  it('출처, 사용 허가 조건, 조회일과 가격 기준을 반환한다', async () => {
    const view = await compare()

    expect(view.source).toMatchObject({
      snapshotId: 'epoch-2026-09-30',
      name: 'Epoch AI',
      license: 'CC BY 4.0',
      retrievedAt: '2026-09-30',
    })
    expect(view.price).toEqual({
      releaseId: 'synthetic-release',
      title: '합성 기준정보',
      priceAsOf: '2026-06',
      currency: 'USD',
    })
  })

  it('업무를 지정하지 않으면 첫 업무를 사용하고, 없는 업무나 지표는 입력 오류로 거부한다', async () => {
    // Act
    const view = await compare({})
    const unknownWorkload = await comparer().execute(syntheticScenario(), { workloadId: 'nope' })
    const unknownMetric = await comparer().execute(syntheticScenario(), {
      metric: 'mmlu' as ModelPerformanceSettings['metric'],
    })

    // Assert
    expect(view.workloadId).toBe('chat')
    expect(unknownWorkload).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
    expect(unknownMetric).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
  })

  it('공개 가중치 모델이면서 공개 벤치마크 측정이 있으면, 하드웨어 비교의 운영점 월 비용으로 자체 운영 100만 토큰당 비용과 품질 대비 비용을 계산한다', async () => {
    // Arrange
    const dependencies = {
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
      prices: new FakeGpuPriceCatalogRepository(),
    }
    const scenario = syntheticScenario()
    const hardware = await new CompareHardware(dependencies).execute(scenario, {
      workloadId: 'analysis',
      modelKey: 'alpha-bench',
    })
    if (!hardware.ok) throw new Error(JSON.stringify(hardware.error))
    const cheapest = hardware.value.hardware
      .flatMap((row) =>
        row.measurement === 'curve' &&
        row.operating.status === 'calculated' &&
        row.operating.monthlyTotal !== undefined
          ? [{ name: row.name, total: Decimal.parse(row.operating.monthlyTotal.amount) }]
          : [],
      )
      .toSorted((left, right) => left.total.compare(right.total))[0]!
    const perMillion = cheapest.total
      .times(Decimal.fromInteger(1_000_000))
      .dividedBy(Decimal.parse(hardware.value.monthlyTokens))

    // Act
    const result = await new CompareModelPerformance({
      ...dependencies,
      catalogs: new FakeModelCatalogRepository(),
      performance: new FakeModelPerformanceRepository(),
    }).execute(scenario, { workloadId: 'analysis' })

    // Assert
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    const alpha = result.value.points.find(({ modelId }) => modelId === 'alpha')
    expect(alpha?.selfHost).toEqual({
      hardwareName: cheapest.name,
      operatingPoint: hardware.value.operatingPoint,
      costPerMillion: { amount: perMillion.toString(), currency: 'USD' },
      qualityPerCost: Decimal.parse('140').dividedBy(perMillion).toString(),
      snapshotId: 'inferencex-2026-09-29',
    })
    expect(result.value.points.find(({ modelId }) => modelId === 'beta')?.selfHost).toBeUndefined()
  })
})
