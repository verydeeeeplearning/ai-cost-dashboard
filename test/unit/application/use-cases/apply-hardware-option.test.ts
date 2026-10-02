import { describe, expect, it } from 'vitest'
import type { HardwareComparisonSettings } from '@/application/dtos/hardware-comparison-view'
import {
  MAX_HARDWARE_OPTIONS,
  type HardwareOptionInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import { ApplyHardwareOption } from '@/application/use-cases/apply-hardware-option'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { SetDecisionBaseline } from '@/application/use-cases/set-decision-baseline'
import { decisionDraft } from '../../../support/decision-input'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  RESPONSE_TARGET_50,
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
  syntheticPriceCatalog,
} from '../../../support/benchmarks'

const snapshot = comparisonSnapshot()

function dependencies(prices = syntheticPriceCatalog()) {
  return {
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository(snapshot),
    candidates: new FakeSelfHostCandidateRepository(),
    prices: new FakeGpuPriceCatalogRepository(prices),
  }
}

async function applyResult(
  hardwareId: string,
  settings: HardwareComparisonSettings = { workloadId: 'analysis' },
  scenario: ScenarioInput = syntheticScenario(),
  prices = syntheticPriceCatalog(),
) {
  const result = await new ApplyHardwareOption(dependencies(prices)).execute(scenario, {
    hardwareId,
    settings,
  })
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

async function apply(...args: Parameters<typeof applyResult>): Promise<ScenarioInput> {
  return (await applyResult(...args)).scenario
}

/** 비교 화면의 기본 운영점(H100과 B200의 공통 범위에서 가장 낮은 20)에서 처리량이 가장 높은 B200 곡선이다. */
const plainAt20 = { curveId: comparisonCurves.plainB200.id, operatingPoint: '20' }

const lambdaPrice = {
  hourlyPerGpu: '4',
  source: 'public_list',
  pricingCondition: 'on_demand',
  entryId: 'lambda-b200',
  sourceRef: 'https://prices.example.com/lambda-b200',
  asOf: '2026-09-29',
}

describe('ApplyHardwareOption', () => {
  it('부분 초안에도 업무 품질 요구보다 낮은 측정 모델을 적용하지 않는다', async () => {
    const draft = decisionDraft()
    const result = await new ApplyHardwareOption(dependencies()).executeDraft(
      {
        ...draft,
        workloads: draft.workloads.map((row) =>
          row.workloadId === 'analysis' ? { ...row, requiredTier: 'flagship' } : row,
        ),
      },
      { hardwareId: 'b200', settings: { workloadId: 'analysis', modelKey: 'alpha-bench' } },
    )
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: expect.arrayContaining([expect.objectContaining({ code: 'INELIGIBLE_OPTION' })]),
      },
    })
  })
  it('부분 초안에 같은 GPU 근거를 적용하고 최초 기준 설정 후 전체 계산에서도 곡선·운영점·가격을 유지한다', async () => {
    const deps = dependencies()
    const draft = decisionDraft({ selection: syntheticScenario().selection })
    const before = structuredClone(draft)
    const result = await new ApplyHardwareOption(deps).executeDraft(draft, {
      hardwareId: 'b200',
      settings: { workloadId: 'analysis', modelKey: 'alpha-bench', operatingPoint: '30' },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(draft).toEqual(before)
    expect(result.value.scenario).not.toHaveProperty('schemaVersion')
    expect(result.value.scenario.baselineSelection).toBeNull()
    expect(result.value.scenario.selection).toEqual({
      ...draft.selection,
      analysis: result.value.optionId,
    })
    const baseline = await new SetDecisionBaseline(deps).execute(result.value.scenario)
    expect(baseline.ok).toBe(true)
    if (!baseline.ok) return
    expect(baseline.value.hardwareOptions).toEqual(result.value.scenario.hardwareOptions)
    expect(baseline.value.baselineSelection).toEqual(baseline.value.selection)
    expect((await new BuildDeploymentMix(deps).execute(baseline.value)).ok).toBe(true)
  })
  it('비교 화면의 하드웨어를 대상 업무에 적용하면, 형식 4의 하드웨어 대안을 추가하고, 대상 업무의 선택을 바꾼다', async () => {
    // Arrange
    const scenario = syntheticScenario()

    // Act
    const applied = await apply('b200', { workloadId: 'analysis' }, scenario)

    // Assert
    expect(applied).toEqual({
      ...scenario,
      schemaVersion: 4,
      selection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' },
      hardwareOptions: [
        {
          optionId: 'hw-b200',
          hardwareId: 'b200',
          hosting: 'neocloud',
          modelKey: 'alpha-bench',
          precision: 'fp8',
          snapshotId: snapshot.snapshotId,
          snapshotHash: snapshot.contentHash,
          gpusPerUnit: '1',
          price: lambdaPrice,
          workloads: { analysis: plainAt20 },
        },
      ],
    })
  })

  it('적용한 대안의 ID와 이름, 대상 업무를 함께 반환한다', async () => {
    // Act
    const result = await applyResult('b200')

    // Assert
    expect(result).toMatchObject({
      optionId: 'hw-b200',
      optionName: 'NeoCloud GPU · B200',
      workloadId: 'analysis',
    })
  })

  it('응답 속도 목표가 없는 업무는 화면의 운영점으로 적용하고, 사용한 운영점을 반환한다', async () => {
    // Act
    const result = await applyResult('b200', { workloadId: 'analysis', operatingPoint: '30' })

    // Assert
    expect(result).toMatchObject({ operatingPoint: '30', operatingPointSource: 'input' })
    expect(result.scenario.hardwareOptions?.[0]?.workloads.analysis?.operatingPoint).toBe('30')
  })

  it('대상 업무에 응답 속도 목표가 있으면, 화면의 운영점 대신 목표 응답 속도로 곡선과 운영점을 정하고, 사용한 운영점을 반환한다', async () => {
    // Arrange: 시나리오 계산은 응답 속도 목표가 있는 업무에서 목표 응답 속도(50토큰/초)를 운영점으로 사용한다.
    const scenario = withWorkload(syntheticScenario(), 'analysis', {
      responseTarget: RESPONSE_TARGET_50,
    })
    const atTarget = await applyResult('b200', { workloadId: 'analysis' }, scenario)

    // Act
    const result = await applyResult(
      'b200',
      { workloadId: 'analysis', operatingPoint: '30' },
      scenario,
    )

    // Assert
    expect(result).toMatchObject({ operatingPoint: '50', operatingPointSource: 'workload_target' })
    expect(result.scenario.hardwareOptions?.[0]?.workloads.analysis).toEqual({
      curveId: atTarget.scenario.hardwareOptions?.[0]?.workloads.analysis?.curveId,
      operatingPoint: '50',
    })
  })

  it('대상 업무의 응답 속도 목표가 하드웨어의 측정 범위 밖이면, 화면의 운영점이 측정 범위 안이어도, 목표를 사유로 거부한다', async () => {
    // Arrange: 목표 응답 속도는 100토큰/초(1,000토큰, 10초)이고, B200 곡선은 100토큰/초를 측정하지 않았다.
    const scenario = withWorkload(syntheticScenario(), 'analysis', {
      responseTarget: { outputTokens: '1000', completionSeconds: '10' },
    })

    // Act
    const result = await new ApplyHardwareOption(dependencies()).execute(scenario, {
      hardwareId: 'b200',
      settings: { workloadId: 'analysis', operatingPoint: '30' },
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: {
        issues: [
          {
            path: 'hardwareComparison.hardware.b200',
            code: 'OUT_OF_RANGE',
            message: '업무의 응답 속도 목표가 하드웨어의 측정 범위 밖이다',
          },
        ],
      },
    })
  })

  it('가격의 단가 조건이 시나리오의 단가 조건과 다르면, 결과에 단가 조건 2개를 함께 반환한다', async () => {
    // Act: 공개 가격(Lambda)은 온디맨드이고, 시나리오의 단가 조건은 1년 예약이다.
    const result = await applyResult('b200')

    // Assert
    expect(result.pricingConditionMismatch).toEqual({
      price: 'on_demand',
      scenario: 'reserved_1_year',
    })
  })

  it('조직 견적처럼 시나리오의 단가 조건을 사용하는 가격은 단가 조건 불일치를 반환하지 않는다', async () => {
    // Act
    const result = await applyResult('b200', {
      workloadId: 'analysis',
      hardware: { b200: { orgQuote: '3.5' } },
    })

    // Assert
    expect(result).not.toHaveProperty('pricingConditionMismatch')
  })

  it('적용한 시나리오는 조합 화면에서 하드웨어 대안을 선택한 합계로 계산한다', async () => {
    // Arrange
    const applied = await apply('b200')

    // Act
    const mix = await new BuildDeploymentMix(dependencies()).execute(applied)

    // Assert
    expect(mix.ok && mix.value.selected.selection).toEqual({
      chat: 'api-basic',
      analysis: 'hw-b200',
      agent: 'api-flagship',
    })
  })

  it('하드웨어, 호스팅, 가격, 임대 단위, 모델, 스냅숏이 같은 대안이 있으면, 기존 대안에 업무 곡선을 추가한다', async () => {
    // Arrange
    const first = await apply('b200', { workloadId: 'analysis' })

    // Act
    const second = await apply('b200', { workloadId: 'chat' }, first)

    // Assert
    expect(second.hardwareOptions?.map(({ optionId }) => optionId)).toEqual(['hw-b200'])
    expect(second.hardwareOptions?.[0]?.workloads).toEqual({
      analysis: plainAt20,
      chat: plainAt20,
    })
    expect(second.selection).toEqual({
      chat: 'hw-b200',
      analysis: 'hw-b200',
      agent: 'api-flagship',
    })
  })

  it('같은 업무에 다시 적용하면, 해당 업무의 곡선과 운영점을 바꾼다', async () => {
    // Arrange
    const first = await apply('b200', { workloadId: 'analysis' })

    // Act: 운영점 40에서는 MTP 구성(1,080토큰/초)이 추측 디코딩 없는 구성(약 833토큰/초)보다 빠르다.
    const second = await apply('b200', { workloadId: 'analysis', operatingPoint: '40' }, first)

    // Assert
    expect(second.hardwareOptions?.[0]?.workloads).toEqual({
      analysis: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '40' },
    })
  })

  it('가격이 다른 같은 하드웨어는 순번을 붙인 새 대안이고, 조직 견적은 시나리오의 단가 조건과 NeoCloud 호스팅을 사용한다', async () => {
    // Arrange
    const first = await apply('b200', { workloadId: 'analysis' })

    // Act
    const second = await apply(
      'b200',
      { workloadId: 'chat', hardware: { b200: { orgQuote: '3.5' } } },
      first,
    )

    // Assert
    expect(second.hardwareOptions?.map(({ optionId }) => optionId)).toEqual([
      'hw-b200',
      'hw-b200-2',
    ])
    expect(second.hardwareOptions?.[1]).toMatchObject({
      hosting: 'neocloud',
      price: { hourlyPerGpu: '3.5', source: 'org_quote', pricingCondition: 'reserved_1_year' },
      workloads: { chat: plainAt20 },
    })
    expect(second.hardwareOptions?.[1]?.price).not.toHaveProperty('entryId')
    expect(second.selection.chat).toBe('hw-b200-2')
  })

  it('가격 항목의 공급업체가 AWS, Google Cloud, Microsoft Azure, Oracle OCI이면, Hyperscaler로 적용한다', async () => {
    // Arrange
    const prices = syntheticPriceCatalog([
      priceEntry('lambda-b200', 'b200', '4', '1', 'Lambda'),
      priceEntry('aws-b200', 'b200', '5', '8', 'AWS'),
    ])

    // Act
    const applied = await apply(
      'b200',
      { workloadId: 'analysis', hardware: { b200: { entryId: 'aws-b200' } } },
      syntheticScenario(),
      prices,
    )

    // Assert
    expect(applied.hardwareOptions?.[0]).toMatchObject({
      optionId: 'hw-b200',
      hosting: 'hyperscaler',
      gpusPerUnit: '8',
      price: { hourlyPerGpu: '5', source: 'public_list', entryId: 'aws-b200' },
    })
  })

  it('가격 지역이 아시아이면, 아시아 범위 중앙값 가격을 시나리오에 고정한다(아시아 가격 4단계)', async () => {
    // Arrange: 기본 범위 중앙값은 Lambda 4이고, 아시아 범위 중앙값은 AWS 도쿄 7이다.
    const prices = syntheticPriceCatalog([
      priceEntry('lambda-b200', 'b200', '4', '1', 'Lambda'),
      { ...priceEntry('aws-b200-asia', 'b200', '7', '8', 'AWS'), region: 'ap-northeast-1' },
    ])

    // Act
    const applied = await apply(
      'b200',
      { workloadId: 'analysis', priceRegion: 'asia' },
      syntheticScenario(),
      prices,
    )

    // Assert
    expect(applied.hardwareOptions?.[0]).toMatchObject({
      hosting: 'hyperscaler',
      gpusPerUnit: '8',
      price: { hourlyPerGpu: '7', source: 'public_list', entryId: 'aws-b200-asia' },
    })
  })

  it('하드웨어 대안이 20개인 시나리오에 조건이 다른 대안을 적용하면, 대안 수 한도로 거부한다', async () => {
    // Arrange: 가격만 다른 B200 대안 20개를 만든다. 저장과 공유의 입력 스키마는 21번째 대안을 거부한다.
    const first = await apply('b200', { workloadId: 'analysis' })
    const option = first.hardwareOptions?.[0] as HardwareOptionInput
    const full: ScenarioInput = {
      ...first,
      hardwareOptions: Array.from({ length: MAX_HARDWARE_OPTIONS }, (_, index) => ({
        ...option,
        optionId: index === 0 ? 'hw-b200' : `hw-b200-${index + 1}`,
        price: { ...option.price, hourlyPerGpu: String(4 + index) },
      })),
    }

    // Act
    const result = await new ApplyHardwareOption(dependencies()).execute(full, {
      hardwareId: 'b200',
      settings: { workloadId: 'chat', hardware: { b200: { orgQuote: '3.5' } } },
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: [{ path: 'hardwareOptions', code: 'TOO_MANY_OPTIONS' }],
      },
    })
  })

  it.each<[string, string, HardwareComparisonSettings, string]>([
    ['추정 처리량 하드웨어', 'a100', { workloadId: 'analysis' }, 'ESTIMATE_NOT_APPLICABLE'],
    ['가격이 없는 하드웨어', 'h100', { workloadId: 'analysis' }, 'PRICE_REQUIRED'],
    [
      '운영점이 측정 범위 밖인 하드웨어',
      'b200',
      { workloadId: 'analysis', operatingPoint: '100' },
      'OUT_OF_RANGE',
    ],
    ['비교 결과에 없는 하드웨어', 'b300', { workloadId: 'analysis' }, 'UNKNOWN_HARDWARE'],
  ])('%s는 적용하지 않는다', async (_label, hardwareId, settings, code) => {
    // Act
    const result = await new ApplyHardwareOption(dependencies()).execute(syntheticScenario(), {
      hardwareId,
      settings,
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: [{ path: `hardwareComparison.hardware.${hardwareId}`, code }],
      },
    })
  })
})
