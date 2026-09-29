import { describe, expect, it } from 'vitest'
import { ENGINE_VERSION } from '@/application/engine-version'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  measuredCurve,
  releaseWithPurchaseOption,
  releaseWithSeatOption,
  RESPONSE_TARGET_50,
  SYNTHETIC_SET,
  syntheticRelease,
  syntheticScenario,
  TASK_SET,
  taskScenario,
  twoSetRepository,
  withWorkload,
} from '../../../support/application'
import {
  comparisonCurves,
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'
import { d } from '../../../support/values'
import { priceRevisionInput } from '../../../support/price-revision'

function createUseCase() {
  const referenceData = new FakeReferenceDataRepository()
  const hasher = new FakeHasher()
  return { referenceData, hasher, calculate: new CalculateScenario({ referenceData, hasher }) }
}

async function overviewOf(scenario = syntheticScenario()) {
  const result = await createUseCase().calculate.execute(scenario)
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

async function overviewWith(release: ScopedRelease, scenario = syntheticScenario()) {
  const calculate = new CalculateScenario({
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  })
  const result = await calculate.execute(scenario)
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

describe('CalculateScenario', () => {
  it('선택한 업무의 가격이 미확인일 때 다른 업무의 확인 가격으로 대안을 확인 상태로 표시하지 않는다', async () => {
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
    const conditions = { contextTokens: { from: 0, until: 200000 } }
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.kind === 'api' && option.id === query.optionId
          ? {
              ...option,
              priceSelection: {
                query,
                revisions: [
                  priceRevisionInput({ optionId: query.optionId, conditions }),
                  priceRevisionInput({
                    id: 'output-revision',
                    optionId: query.optionId,
                    dimension: 'output_token',
                    conditions,
                  }),
                ],
              },
            }
          : option,
      ),
    })
    const scenario = withWorkload(syntheticScenario(), 'chat', {
      demand: { inputTokensPerRequest: '200000' },
    })
    const overview = await overviewWith(release, scenario)
    expect(overview.options.find(({ optionId }) => optionId === query.optionId)?.priced).toBe(false)
  })

  it('계산할 때 기준정보 릴리스를 한 번만 조회한다', async () => {
    // Arrange
    const { referenceData, calculate } = createUseCase()

    // Act
    await calculate.execute(syntheticScenario())

    // Assert
    expect(referenceData.requestedReleaseIds).toEqual(['synthetic-release'])
  })

  it('계산 기록에 릴리스 ID, 엔진 버전, 입력 해시, 실행 ID를 기록한다', async () => {
    // Act
    const { record } = await overviewOf()

    // Assert
    expect(record).toMatchObject({
      releaseId: 'synthetic-release',
      releaseTitle: '합성 기준정보',
      priceAsOf: '2026-06',
      verification: 'unverified',
      engineVersion: ENGINE_VERSION,
    })
    expect(record.inputHash).toMatch(/^[0-9a-f]{64}$/)
    expect(record.runId).toBe(`run-${record.inputHash.slice(0, 16)}`)
  })

  it('같은 입력은 수치 표기와 속성 순서가 달라도 같은 해시를 만든다', async () => {
    // Arrange
    const reordered = withWorkload(
      {
        ...syntheticScenario(),
        selection: { agent: 'api-flagship', analysis: 'gpu-rental', chat: 'api-basic' },
      },
      'chat',
      { participationRates: { Y2: '0.50', Y1: '0.5' } },
    )

    // Act
    const [first, second] = await Promise.all([overviewOf(), overviewOf(reordered)])

    // Assert
    expect(second.record.inputHash).toBe(first.record.inputHash)
  })

  it('입력이 다르면 해시가 다르다', async () => {
    // Act
    const [first, second] = await Promise.all([
      overviewOf(),
      overviewOf(syntheticScenario({ pricingCondition: 'on_demand' })),
    ])

    // Assert
    expect(second.record.inputHash).not.toBe(first.record.inputHash)
  })

  it('업무별 기간 수요와 수요 근거의 원본 위치를 반환한다', async () => {
    // Act
    const { workloads } = await overviewOf()

    // Assert
    const chat = workloads.find((workload) => workload.workloadId === 'chat')
    expect(
      chat?.demand.map((item) => [item.periodId, item.users, item.monthlyTotalTokens]),
    ).toEqual([
      ['Y1', '500', '200000000'],
      ['Y2', '1000', '400000000'],
    ])
    expect(chat?.demand[0]?.evidence.inputs.slice(0, 2)).toEqual([
      { name: 'employees', value: '1000', unit: 'persons', sourceRef: 'Sheet!E1' },
      { name: 'participationRate', value: '0.5', unit: 'ratio', sourceRef: 'Sheet!chat-Y1' },
    ])
  })

  it('사용자가 바꾼 값의 근거에는 원본 위치 대신 사용자 입력 표시를 기록한다', async () => {
    // Arrange
    const scenario = syntheticScenario({
      periods: [
        { periodId: 'Y1', employees: '1200' },
        { periodId: 'Y2', employees: '2000' },
      ],
    })

    // Act
    const { workloads } = await overviewOf(scenario)

    // Assert
    expect(workloads[0]?.demand[0]?.evidence.inputs[0]?.sourceRef).toBe('user-input')
    expect(workloads[0]?.demand[1]?.evidence.inputs[0]?.sourceRef).toBe('Sheet!E2')
  })

  it('대안별 단가 조건, 단가 확인 여부, 비용 포함 범위를 반환한다', async () => {
    // Act
    const { options, pricingCondition } = await overviewOf()

    // Assert
    expect(pricingCondition).toBe('reserved_1_year')
    const byId = Object.fromEntries(options.map((option) => [option.optionId, option]))
    expect(byId['gpu-rental']).toMatchObject({
      kind: 'gpu',
      pricingCondition: 'reserved_1_year',
      priced: true,
    })
    expect(byId['gpu-instance']).toMatchObject({ priced: false })
    expect(byId['api-basic']).toMatchObject({ kind: 'api', priced: true })
    expect(byId['api-basic']?.boundary).toEqual({
      compute: 'calculated',
      personnel: 'excluded',
      software: 'excluded',
      facility: 'bundled',
      maintenance: 'bundled',
    })
  })

  it('좌석형 대안은 적용한 결제 방식, 결제 방식별 좌석 단가, 최소 좌석 수를 반환한다', async () => {
    // Act
    const { options } = await overviewWith(releaseWithSeatOption())

    // Assert
    const seat = options.find(({ optionId }) => optionId === 'seat-team')
    expect(seat).toMatchObject({
      kind: 'seat',
      priced: true,
      subscription: {
        billing: 'annual',
        pricingCondition: 'reserved_1_year',
        prices: [
          {
            billing: 'monthly',
            pricePerSeatPerMonth: { amount: '30', currency: 'USD' },
            sourceRef: 'Seat!M',
          },
          {
            billing: 'annual',
            pricePerSeatPerMonth: { amount: '25', currency: 'USD' },
            sourceRef: 'Seat!A',
          },
        ],
        minimumSeats: { value: '5', sourceRef: 'Seat!MIN' },
      },
    })
    expect(seat?.readiness.commitmentMonths).toEqual({
      status: 'known',
      value: '12',
      sourceRef: 'Seat!A',
    })
    expect(seat?.responseSpeed).toEqual({ status: 'unknown' })
  })

  it('업무마다 사용 방식과 분류 사유를 반환한다', async () => {
    // Act
    const { workloads } = await overviewOf()

    // Assert
    expect(workloads.map(({ workloadId, usageMode }) => [workloadId, usageMode])).toEqual([
      ['chat', { value: 'interactive', note: 'chat 사용 방식' }],
      ['analysis', { value: 'interactive', note: 'analysis 사용 방식' }],
      ['agent', { value: 'automated', note: 'agent 사용 방식' }],
    ])
  })

  it('대안별 운영 준비 조건을 값, 원본 위치, 미확인 사유와 함께 반환한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'api-basic'
          ? {
              ...option,
              readiness: {
                staffFte: { value: d('0.5'), sourceRef: 'Ops!F1' },
                leadTimeWeeks: { note: '도입 기간 자료가 없다' },
              },
            }
          : option,
      ),
    })

    // Act
    const { options } = await overviewWith(release)

    // Assert
    const byId = Object.fromEntries(options.map((option) => [option.optionId, option]))
    expect(byId['api-basic']?.readiness).toEqual({
      staffFte: { status: 'known', value: '0.5', sourceRef: 'Ops!F1' },
      leadTimeWeeks: { status: 'unknown', note: '도입 기간 자료가 없다' },
      commitmentMonths: { status: 'unknown' },
    })
    expect(byId['gpu-rental']?.readiness.commitmentMonths).toEqual({
      status: 'known',
      value: '12',
      sourceRef: 'Gpu!R1',
    })
  })

  it('값이 없는 운영 준비 조건도 관련 자료의 원본 위치를 함께 반환한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'gpu-rental'
          ? { ...option, readiness: { staffFte: { sourceRef: 'Ops!P1', note: '인원 수가 없다' } } }
          : option,
      ),
    })

    // Act
    const { options } = await overviewWith(release)

    // Assert
    expect(options.find((option) => option.optionId === 'gpu-rental')?.readiness.staffFte).toEqual({
      status: 'unknown',
      sourceRef: 'Ops!P1',
      note: '인원 수가 없다',
    })
  })

  it('업무의 응답 속도 목표와 대안의 최대 응답 속도를 원본 위치, 미확인 사유와 함께 반환한다', async () => {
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
    const scenario = withWorkload(syntheticScenario({ throughput: measuredCurve('40') }), 'chat', {
      responseTarget: RESPONSE_TARGET_50,
    })

    // Act
    const overview = await overviewWith(release, scenario)

    // Assert
    const workload = (id: string) => overview.workloads.find(({ workloadId }) => workloadId === id)
    expect(workload('chat')?.responseTarget).toEqual({
      outputTokens: '500',
      completionSeconds: '10',
      interactivity: '50',
    })
    expect(workload('analysis')?.responseTarget).toBeUndefined()
    const byId = Object.fromEntries(overview.options.map((option) => [option.optionId, option]))
    expect(byId['api-basic']?.responseSpeed).toEqual({
      status: 'known',
      value: '80',
      sourceRef: 'Api!S1',
    })
    expect(byId['api-balanced']?.responseSpeed).toEqual({
      status: 'unknown',
      note: '응답 속도 자료가 없다',
    })
    expect(byId['gpu-rental']?.responseSpeed).toEqual({
      status: 'known',
      value: '40',
      sourceRef: 'bench.csv',
    })
    expect(overview.throughput.curve).toEqual([
      { interactivity: '10', tokensPerGpuPerMonth: '1000000000' },
      { interactivity: '40', tokensPerGpuPerMonth: '200000000' },
    ])
  })

  it('처리량 곡선이 없으면 GPU 대안의 최대 응답 속도는 미확인이다', async () => {
    // Act
    const { options, throughput } = await overviewOf()

    // Assert
    expect(options.find(({ optionId }) => optionId === 'gpu-rental')?.responseSpeed).toEqual({
      status: 'unknown',
    })
    expect(throughput.curve).toBeUndefined()
  })

  it('업무별 수요 가정의 현재 값, 기준값, 원본 위치, 사용자 입력 여부를 반환한다', async () => {
    // Act
    const { workloads } = await overviewOf(
      withWorkload(syntheticScenario(), 'chat', { demand: { requestsPerUserPerDay: '12' } }),
    )

    // Assert
    const chat = workloads.find((workload) => workload.workloadId === 'chat')
    expect(chat?.demandProfile.requestsPerUserPerDay).toEqual({
      value: '12',
      defaultValue: '10',
      userInput: true,
    })
    expect(chat?.demandProfile.inputTokensPerRequest).toEqual({
      value: '1000',
      defaultValue: '1000',
      userInput: false,
    })
  })

  it('품질 조건을 설정하지 않은 업무는 요구 등급이 null이고 기본 등급을 함께 반환한다', async () => {
    // Act
    const { workloads } = await overviewOf(
      withWorkload(syntheticScenario(), 'chat', { requiredTier: null }),
    )

    // Assert
    expect(workloads[0]).toMatchObject({ requiredTier: null, defaultRequiredTier: 'basic' })
  })

  it.each<[string, Parameters<typeof withWorkload>[2] | null, string, string]>([
    [
      '참여율 범위',
      { participationRates: { Y1: '1.5', Y2: '0.5' } },
      'workloads.chat.participationRates.Y1',
      'OUT_OF_RANGE',
    ],
    [
      '참여율 형식',
      { participationRates: { Y1: 'abc', Y2: '0.5' } },
      'workloads.chat.participationRates.Y1',
      'INVALID_DECIMAL',
    ],
    [
      '참여율 누락',
      { participationRates: { Y1: '0.5' } },
      'workloads.chat.participationRates.Y2',
      'MISSING',
    ],
  ])(
    '입력 오류는 필드 경로와 함께 INVALID_SCENARIO로 반환한다: %s',
    async (_label, change, path, code) => {
      // Arrange
      const scenario = withWorkload(syntheticScenario(), 'chat', change ?? {})

      // Act
      const result = await createUseCase().calculate.execute(scenario)

      // Assert
      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.error.code).toBe('INVALID_SCENARIO')
      expect(result.error.issues.map((issue) => [issue.path, issue.code])).toEqual([[path, code]])
    },
  )

  it.each<[string, Partial<ReturnType<typeof syntheticScenario>>, string, string]>([
    [
      '음수 직원 수',
      {
        periods: [
          { periodId: 'Y1', employees: '-1' },
          { periodId: 'Y2', employees: '2000' },
        ],
      },
      'periods.Y1.employees',
      'OUT_OF_RANGE',
    ],
    [
      '조건을 충족하지 않는 선택',
      { selection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'api-basic' } },
      'selection.agent',
      'INELIGIBLE_OPTION',
    ],
    [
      '정의되지 않은 대안',
      { baselineSelection: { chat: 'api-basic', analysis: 'ghost', agent: 'api-flagship' } },
      'baselineSelection.analysis',
      'UNKNOWN_OPTION',
    ],
    [
      '처리량 범위',
      { throughput: { tokensPerGpuPerMonth: '0', source: 'estimated' } },
      'throughput.tokensPerGpuPerMonth',
      'OUT_OF_RANGE',
    ],
    [
      'GPU당 월 1토큰 미만의 처리량',
      { throughput: { tokensPerGpuPerMonth: '0.5', source: 'estimated' } },
      'throughput.tokensPerGpuPerMonth',
      'OUT_OF_RANGE',
    ],
    [
      '너무 긴 직원 수',
      {
        periods: [
          { periodId: 'Y1', employees: '1'.repeat(41) },
          { periodId: 'Y2', employees: '2000' },
        ],
      },
      'periods.Y1.employees',
      'TOO_LONG',
    ],
  ])('시나리오 규칙을 위반하면 경로와 함께 거부한다: %s', async (_label, overrides, path, code) => {
    // Act
    const result = await createUseCase().calculate.execute(syntheticScenario(overrides))

    // Assert
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.issues.map((issue) => [issue.path, issue.code])).toEqual([[path, code]])
  })

  it('없는 릴리스는 RELEASE_NOT_FOUND 결과를 반환한다', async () => {
    // Act
    const result = await createUseCase().calculate.execute(
      syntheticScenario({ releaseId: 'missing' }),
    )

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'RELEASE_NOT_FOUND' } })
  })

  it('구매 대안의 단가 조건은 purchase이고 하드웨어 정보를 함께 반환한다', async () => {
    // Arrange
    const calculate = new CalculateScenario({
      referenceData: new FakeReferenceDataRepository(releaseWithPurchaseOption()),
      hasher: new FakeHasher(),
    })

    // Act
    const result = await calculate.execute(syntheticScenario())

    // Assert
    if (!result.ok) throw new Error(result.error.message)
    expect(result.value.options.find((option) => option.optionId === 'gpu-owned')).toMatchObject({
      kind: 'gpu',
      hosting: 'on_premise',
      hardware: 'A100 × 8',
      pricingCondition: 'purchase',
      priced: true,
    })
  })

  it('계산 결과는 변경할 수 없다', async () => {
    // Act
    const overview = await overviewOf()

    // Assert
    expect(Object.isFrozen(overview)).toBe(true)
    expect(Object.isFrozen(overview.workloads[0]?.demand[0]?.evidence.inputs)).toBe(true)
  })
})

describe('CalculateScenario 업무 묶음', () => {
  async function taskOverview() {
    const result = await new CalculateScenario({
      referenceData: twoSetRepository(),
      hasher: new FakeHasher(),
    }).execute(taskScenario())
    if (!result.ok) throw new Error(result.error.message)
    return result.value
  }

  it('적용한 업무 묶음과 릴리스의 모든 업무 묶음을 반환한다', async () => {
    // Act
    const overview = await taskOverview()

    // Assert
    expect(overview.workloadSet).toEqual(TASK_SET)
    expect(overview.workloadSets).toEqual([SYNTHETIC_SET, TASK_SET])
    expect(overview.periods.map(({ periodId, employees }) => [periodId, employees])).toEqual([
      ['annual', '500'],
    ])
  })

  it('업무마다 사용자 수 산정 기준을 반환하고, 업무별 사용자 수 업무의 수요에는 참여율이 없다', async () => {
    // Act
    const overview = await taskOverview()

    // Assert
    const draft = overview.workloads.find(({ workloadId }) => workloadId === 'draft')
    expect(draft?.userBasis).toBe('users')
    expect(draft?.demand[0]).toMatchObject({ periodId: 'annual', employees: '500', users: '400' })
    expect(draft?.demand[0]).not.toHaveProperty('participationRate')
    const chat = (await overviewOf()).workloads.find(({ workloadId }) => workloadId === 'chat')
    expect(chat?.userBasis).toBe('participation')
    expect(chat?.demand[0]?.participationRate).toBe('0.5')
  })
})

describe('CalculateScenario 표시 통화', () => {
  it('입력 화면이 다시 보여주는 기준정보 단가는 원화로 표시해도 기준정보 통화를 유지한다', async () => {
    // Act
    const overview = await overviewWith(
      releaseWithSeatOption(),
      syntheticScenario({ displayCurrency: 'KRW' }),
    )

    // Assert
    expect(overview.currency).toBe('USD')
    const seat = overview.options.find(({ optionId }) => optionId === 'seat-team')
    expect(
      seat?.subscription?.prices.map(({ pricePerSeatPerMonth }) => pricePerSeatPerMonth.currency),
    ).toEqual(['USD', 'USD'])
  })

  it('기준정보에 기록한 환율을 표시 통화 선택지로 반환한다', async () => {
    // Act
    const overview = await overviewOf()

    // Assert
    expect(overview.exchangeRates).toEqual([
      { currency: 'KRW', rate: '1300', asOf: '2026-09-25', sourceRef: 'Rates!KRW' },
    ])
  })
})

describe('CalculateScenario 하드웨어 대안', () => {
  const curveSource =
    'SemiAnalysis InferenceX™ · inferencex-2026-09-29 · b200 sglang mtp fp8 · 1024/1024 · 2026-09-18'

  async function hardwareOverviewOf(scenario = hardwareScenario()) {
    const calculate = new CalculateScenario({
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
      benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
      candidates: new FakeSelfHostCandidateRepository(),
    })
    const result = await calculate.execute(scenario)
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    return result.value
  }

  it('하드웨어 대안을 기준정보 대안 뒤에 두고, 하드웨어, 호스팅, 입력한 가격의 단가 조건을 반환한다', async () => {
    // Act
    const { options, pricingCondition } = await hardwareOverviewOf()

    // Assert
    expect(options.map(({ optionId }) => optionId)).toEqual([
      'api-basic',
      'api-balanced',
      'api-flagship',
      'gpu-rental',
      'gpu-instance',
      'hw-b200',
    ])
    expect(pricingCondition).toBe('reserved_1_year')
    const hardware = options.at(-1)
    expect(hardware).toMatchObject({
      optionId: 'hw-b200',
      name: 'NeoCloud GPU · B200',
      model: 'Alpha-Bench',
      kind: 'gpu',
      hosting: 'neocloud',
      hardware: 'B200',
      qualityTier: 'balanced',
      dataEnvironment: 'self_managed',
      pricingCondition: 'on_demand',
      priced: true,
      responseSpeed: { status: 'unknown' },
    })
    expect(hardware?.boundary).toEqual(
      options.find(({ optionId }) => optionId === 'gpu-rental')?.boundary,
    )
    expect(options.find(({ optionId }) => optionId === 'gpu-rental')).not.toHaveProperty(
      'hardwareOption',
    )
  })

  it('하드웨어 대안의 가격 출처와 업무별 측정 곡선의 출처, 운영점, 측정 범위, 근사 여부를 반환한다', async () => {
    // Arrange
    const scenario = withWorkload(hardwareScenario(), 'analysis', {
      responseTarget: RESPONSE_TARGET_50,
    })

    // Act
    const { options } = await hardwareOverviewOf(scenario)

    // Assert
    const curve = {
      curveId: comparisonCurves.mtpB200.id,
      range: { min: '25', max: '90' },
      measuredLength: { isl: 1024, osl: 1024 },
      approximated: true,
      measuredAt: '2026-09-18',
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
      sourceRef: curveSource,
    }
    expect(options.find(({ optionId }) => optionId === 'hw-b200')?.hardwareOption).toEqual({
      hardwareId: 'b200',
      vendor: 'nvidia',
      modelKey: 'alpha-bench',
      precision: 'fp8',
      gpusPerUnit: '1',
      price: {
        hourlyPerGpu: { amount: '4', currency: 'USD' },
        source: 'public_list',
        pricingCondition: 'on_demand',
        entryId: 'lambda-b200',
        sourceRef: 'https://prices.example.com/lambda-b200',
        asOf: '2026-09-29',
      },
      snapshot: {
        name: 'SemiAnalysis InferenceX™',
        snapshotId: 'inferencex-2026-09-29',
        contentHash: comparisonSnapshot().contentHash,
        retrievedAt: '2026-09-29',
      },
      workloads: [
        { workloadId: 'chat', operatingPoint: '30', operatingPointSource: 'input', ...curve },
        {
          workloadId: 'analysis',
          operatingPoint: '50',
          operatingPointSource: 'workload_target',
          ...curve,
        },
      ],
    })
  })

  it('업무 길이와 측정 길이가 같은 곡선은 근사값이 아니고, 조직 견적은 가격 출처와 조회일이 없다', async () => {
    // Arrange
    const scenario = withWorkload(
      hardwareScenario([
        hardwareOptionInput({
          price: { hourlyPerGpu: '3.5', source: 'org_quote', pricingCondition: 'reserved_1_year' },
          workloads: { chat: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '30' } },
        }),
      ]),
      'chat',
      { demand: { inputTokensPerRequest: '1024', outputTokensPerRequest: '1024' } },
    )

    // Act
    const { options } = await hardwareOverviewOf(scenario)

    // Assert
    const hardware = options.find(({ optionId }) => optionId === 'hw-b200')
    expect(hardware?.pricingCondition).toBe('reserved_1_year')
    expect(hardware?.hardwareOption?.price).toEqual({
      hourlyPerGpu: { amount: '3.5', currency: 'USD' },
      source: 'org_quote',
      pricingCondition: 'reserved_1_year',
    })
    expect(
      hardware?.hardwareOption?.workloads.map(({ workloadId, approximated }) => [
        workloadId,
        approximated,
      ]),
    ).toEqual([['chat', false]])
  })
})
