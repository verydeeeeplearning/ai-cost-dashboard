import { describe, expect, it } from 'vitest'
import type { ExperimentResultDto, ExperimentsViewDto } from '@/application/dtos/experiments-view'
import type { ExperimentSettingsInput, ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { RunOptimizationExperiments } from '@/application/use-cases/run-optimization-experiments'
import type { ExperimentKind } from '@/domain/services/experiment'
import {
  convertedToKrw,
  FakeHasher,
  FakeReferenceDataRepository,
  releaseWithDiscounts,
  RESPONSE_TARGET_50,
  syntheticRelease,
  syntheticScenario,
  withoutRecord,
  withWorkload,
} from '../../../support/application'
import { d } from '../../../support/values'

const usd = (amount: string) => ({ status: 'calculated', value: { amount, currency: 'USD' } })

function dependencies(release: ScopedRelease = releaseWithDiscounts()) {
  return { referenceData: new FakeReferenceDataRepository(release), hasher: new FakeHasher() }
}

async function viewOf(
  experiments: ExperimentSettingsInput | undefined,
  scenario: ScenarioInput = syntheticScenario(),
): Promise<ExperimentsViewDto> {
  const input = experiments === undefined ? scenario : { ...scenario, experiments }
  const result = await new RunOptimizationExperiments(dependencies()).execute(input)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

function experimentOf(view: ExperimentsViewDto, kind: ExperimentKind): ExperimentResultDto {
  const experiment = view.experiments.find((item) => item.kind === kind)
  if (experiment === undefined) throw new Error(`실험 결과가 없다: ${kind}`)
  return experiment
}

// 합성 기준정보의 선택 조합: chat은 api-basic, analysis는 gpu-rental, agent는 api-flagship이다.
// 기간별 합계는 1년차 $14,760, 2년차 $20,760이고 누적 $35,520이다.
// 업무별 누적 금액은 chat $10,800, analysis $17,520, agent $7,200이다.
const CACHE_CHAT: ExperimentSettingsInput = {
  promptCaching: { enabled: true, workloadIds: ['chat'], readShare: '0.5', writeShare: '0.1' },
}
const BATCH_AGENT: ExperimentSettingsInput = {
  batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
}

describe('RunOptimizationExperiments', () => {
  it('실험 6종을 정해진 순서로 반환하고, 켠 실험이 없으면 기준 시나리오의 합계만 계산한다', async () => {
    // Act
    const view = await viewOf(undefined)

    // Assert
    expect(view.experiments.map(({ kind, status }) => [kind, status])).toEqual([
      ['model_routing', 'disabled'],
      ['context_reduction', 'disabled'],
      ['prompt_caching', 'disabled'],
      ['batch_processing', 'disabled'],
      ['commitment', 'disabled'],
      ['gpu_operations', 'disabled'],
    ])
    expect(view.base.periods).toEqual([
      { periodId: 'Y1', total: usd('14760') },
      { periodId: 'Y2', total: usd('20760') },
    ])
    expect(view.base.cumulative).toEqual(usd('35520'))
    expect(view.combined).toBeUndefined()
    expect(view.workloads).toEqual([
      { workloadId: 'chat', base: usd('10800'), experiments: [] },
      { workloadId: 'analysis', base: usd('17520'), experiments: [] },
      { workloadId: 'agent', base: usd('7200'), experiments: [] },
    ])
  })

  it('실험마다 기준 시나리오의 복사본에 적용해 다시 계산하고 기준 대비 차이를 계산한다', async () => {
    // Act
    const view = await viewOf({ ...CACHE_CHAT, ...BATCH_AGENT })

    // Assert
    // 캐시: chat 월 입력 비용 $100 → $57.5, 월 $257.5 → 누적 $9,270
    expect(experimentOf(view, 'prompt_caching').outcome).toMatchObject({
      periods: [
        { periodId: 'Y1', total: usd('14250') },
        { periodId: 'Y2', total: usd('19740') },
      ],
      cumulative: usd('33990'),
      difference: usd('-1530'),
    })
    // 배치: agent 월 $200 × (1 − 0.5 × 0.5) = $150 → 누적 $5,400
    expect(experimentOf(view, 'batch_processing').outcome).toMatchObject({
      cumulative: usd('33720'),
      difference: usd('-1800'),
      changeRate: { status: 'calculated', value: '-0.050675675676' },
    })
  })

  it('켠 실험을 모두 한 복사본에 적용한 결합 결과를 계산하고, 대상 업무가 겹치지 않으면 중복 효과가 0이다', async () => {
    // Act
    const view = await viewOf({ ...CACHE_CHAT, ...BATCH_AGENT })

    // Assert
    expect(view.combined).toMatchObject({
      kinds: ['prompt_caching', 'batch_processing'],
      cumulative: usd('32190'),
      difference: usd('-3330'),
      sumOfIndividual: usd('-3330'),
      overlap: usd('0'),
    })
  })

  it('같은 업무에 적용한 실험의 절감액을 더하지 않고 결합 결과로 다시 계산하며, 차이를 실험 간 중복 효과로 표시한다', async () => {
    // Act
    const view = await viewOf({
      promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0.1' },
      ...BATCH_AGENT,
    })

    // Assert
    // 캐시: agent 월 $157.5 → 절감 $1,530, 배치: 절감 $1,800, 결합: 월 $118.125 → 절감 $2,947.5
    expect(experimentOf(view, 'prompt_caching').outcome?.difference).toEqual(usd('-1530'))
    expect(view.combined).toMatchObject({
      cumulative: usd('32572.5'),
      difference: usd('-2947.5'),
      sumOfIndividual: usd('-3330'),
      overlap: usd('382.5'),
    })
  })

  it('업무별로 기준 누적 금액, 실험별 금액, 결합 금액과 차이를 계산한다', async () => {
    // Act
    const view = await viewOf({ ...CACHE_CHAT, ...BATCH_AGENT })

    // Assert
    expect(view.workloads).toEqual([
      {
        workloadId: 'chat',
        base: usd('10800'),
        experiments: [
          { kind: 'prompt_caching', cumulative: usd('9270'), difference: usd('-1530') },
          { kind: 'batch_processing', cumulative: usd('10800'), difference: usd('0') },
        ],
        combined: { cumulative: usd('9270'), difference: usd('-1530') },
      },
      {
        workloadId: 'analysis',
        base: usd('17520'),
        experiments: [
          { kind: 'prompt_caching', cumulative: usd('17520'), difference: usd('0') },
          { kind: 'batch_processing', cumulative: usd('17520'), difference: usd('0') },
        ],
        combined: { cumulative: usd('17520'), difference: usd('0') },
      },
      {
        workloadId: 'agent',
        base: usd('7200'),
        experiments: [
          { kind: 'prompt_caching', cumulative: usd('7200'), difference: usd('0') },
          { kind: 'batch_processing', cumulative: usd('5400'), difference: usd('-1800') },
        ],
        combined: { cumulative: usd('5400'), difference: usd('-1800') },
      },
    ])
  })

  it('모델 구성 실험은 나눈 요청의 금액을 원래 업무에 합산하고, 적용하지 않은 업무와 품질 영향을 표시한다', async () => {
    // Act
    const view = await viewOf({
      modelRouting: {
        enabled: true,
        workloadIds: ['chat', 'analysis', 'agent'],
        topShare: '0.3',
        routedOptionId: 'api-balanced',
      },
    })

    // Assert
    // agent 월 $200 중 30%는 $60, 나머지 70%는 api-balanced로 $14 → 월 $74, 누적 $2,664
    const routing = experimentOf(view, 'model_routing')
    expect(routing.outcome).toMatchObject({ cumulative: usd('30984'), difference: usd('-4536') })
    expect(routing.outcome?.scopes).toEqual([
      {
        kind: 'model_routing',
        applied: [{ workloadId: 'agent', routed: false }],
        skipped: [
          { workloadId: 'chat', routed: false, reason: 'NOT_LOWER_TIER', violations: [] },
          { workloadId: 'analysis', routed: false, reason: 'NOT_LOWER_TIER', violations: [] },
        ],
        impacts: [
          {
            code: 'QUALITY_TIER_BELOW_REQUIRED',
            workloadId: 'agent',
            share: '0.7',
            required: 'flagship',
            offered: 'balanced',
          },
        ],
      },
    ])
    expect(view.workloads.find(({ workloadId }) => workloadId === 'agent')?.combined).toEqual({
      cumulative: usd('2664'),
      difference: usd('-4536'),
    })
  })

  it('결합 결과에서는 모델 구성 실험으로 나눈 요청에도 다음 실험을 적용하고, 나눈 요청을 표시한다', async () => {
    // Act
    const view = await viewOf({
      modelRouting: {
        enabled: true,
        workloadIds: ['agent'],
        topShare: '0.3',
        routedOptionId: 'api-balanced',
      },
      promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0' },
    })

    // Assert
    const caching = view.combined?.scopes.find(({ kind }) => kind === 'prompt_caching')
    expect(caching).toEqual({
      kind: 'prompt_caching',
      applied: [{ workloadId: 'agent', routed: false }],
      skipped: [{ workloadId: 'agent', routed: true, reason: 'NO_CACHE_PRICING', violations: [] }],
      impacts: [],
    })
  })

  it('약정 조건 실험은 새 단가 조건의 기준정보 단가로 다시 계산하고 약정 기간을 영향으로 표시한다', async () => {
    // Act
    const view = await viewOf(
      { commitment: { enabled: true, pricingCondition: 'reserved_1_year' } },
      syntheticScenario({ pricingCondition: 'on_demand' }),
    )

    // Assert
    // 온디맨드 $2/시간 → 1년 예약 $1/시간, GPU 1개 × 730시간 × 12개월 × 2년
    expect(view.base.cumulative).toEqual(usd('53040'))
    expect(experimentOf(view, 'commitment').outcome).toMatchObject({
      cumulative: usd('35520'),
      difference: usd('-17520'),
      scopes: [
        {
          kind: 'commitment',
          applied: [{ workloadId: 'analysis', routed: false }],
          skipped: [
            { workloadId: 'chat', routed: false, reason: 'API_OPTION', violations: [] },
            { workloadId: 'agent', routed: false, reason: 'API_OPTION', violations: [] },
          ],
          impacts: [{ code: 'COMMITMENT_MONTHS', optionId: 'gpu-rental', months: '12' }],
        },
      ],
    })
  })

  it('GPU 운영 조건 실험은 기준정보 가동률에 대한 비율로 처리량을 바꾸고 가동률 영향을 표시한다', async () => {
    // Arrange
    // GPU당 월 처리량 30M: 2년차 analysis 월 100M 토큰은 GPU 4개, 가동률 90%(처리량 36M)이면 3개다.
    const scenario = syntheticScenario({
      throughput: { tokensPerGpuPerMonth: '30000000', source: 'estimated' },
    })

    // Act
    const view = await viewOf(
      { gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' } },
      scenario,
    )

    // Assert
    expect(view.gpuBase).toEqual({
      utilization: { value: '0.75', sourceRef: 'Sheet!U1' },
      headroomFactor: { value: '1', sourceRef: 'Sheet!H1' },
    })
    expect(experimentOf(view, 'gpu_operations').outcome).toMatchObject({
      difference: usd('-8760'),
      scopes: [
        {
          kind: 'gpu_operations',
          applied: [{ workloadId: 'analysis', routed: false }],
          impacts: [{ code: 'UTILIZATION_INCREASED', from: '0.75', to: '0.9' }],
        },
      ],
    })
  })

  it('여유율을 기준정보보다 낮추면 선택한 GPU 대안별로 여유율 영향을 표시한다', async () => {
    // Arrange
    const release = releaseWithDiscounts(
      syntheticRelease({
        gpuSizing: {
          ...syntheticRelease().gpuSizing,
          headroomFactor: { value: d('1.2'), sourceRef: 'Sheet!H1' },
        },
      }),
    )

    // Act
    const result = await new RunOptimizationExperiments(dependencies(release)).execute({
      ...syntheticScenario(),
      experiments: { gpuOperations: { enabled: true, utilization: '', headroomFactor: '1' } },
    })

    // Assert
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    expect(result.value.gpuBase.headroomFactor).toEqual({ value: '1.2', sourceRef: 'Sheet!H1' })
    expect(experimentOf(result.value, 'gpu_operations').outcome?.scopes[0]?.impacts).toEqual([
      { code: 'HEADROOM_REDUCED', optionId: 'gpu-rental', from: '1.2', to: '1' },
    ])
  })

  it('응답 속도 목표가 있는 업무를 응답 속도 자료가 없는 하위 대안으로 나누면 응답 속도 영향을 표시한다', async () => {
    // Arrange
    const scenario = withWorkload(syntheticScenario(), 'agent', {
      responseTarget: RESPONSE_TARGET_50,
    })

    // Act
    const view = await viewOf(
      {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.3',
          routedOptionId: 'api-balanced',
        },
      },
      scenario,
    )

    // Assert
    expect(experimentOf(view, 'model_routing').outcome?.scopes[0]?.impacts).toEqual([
      {
        code: 'QUALITY_TIER_BELOW_REQUIRED',
        workloadId: 'agent',
        share: '0.7',
        required: 'flagship',
        offered: 'balanced',
      },
      { code: 'RESPONSE_SPEED_UNCONFIRMED', workloadId: 'agent' },
    ])
  })

  it('실험 설정 전에도 업무별 적용 가능 여부와 사유를 표시한다', async () => {
    // Act
    const view = await viewOf(undefined)

    // Assert
    expect(experimentOf(view, 'prompt_caching').applicability).toEqual([
      { workloadId: 'chat' },
      { workloadId: 'analysis', skip: { reason: 'GPU_OPTION', violations: [] } },
      { workloadId: 'agent' },
    ])
    expect(experimentOf(view, 'batch_processing').applicability).toEqual([
      { workloadId: 'chat', skip: { reason: 'INTERACTIVE_WORKLOAD', violations: [] } },
      { workloadId: 'analysis', skip: { reason: 'INTERACTIVE_WORKLOAD', violations: [] } },
      { workloadId: 'agent' },
    ])
  })

  it('입력이 필요하거나 잘못된 실험은 계산하지 않고, 계산할 수 있는 실험은 계속 계산한다', async () => {
    // Act
    const view = await viewOf({
      ...CACHE_CHAT,
      contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '' },
      batchProcessing: { enabled: true, workloadIds: ['agent'], share: '2' },
    })

    // Assert
    expect(experimentOf(view, 'context_reduction')).toMatchObject({
      status: 'needs_input',
      missing: ['experiments.contextReduction.reduction'],
    })
    expect(experimentOf(view, 'context_reduction').outcome).toBeUndefined()
    expect(experimentOf(view, 'batch_processing')).toMatchObject({
      status: 'invalid',
      issues: [{ path: 'experiments.batchProcessing.share', code: 'OUT_OF_RANGE' }],
    })
    expect(view.combined).toMatchObject({ kinds: ['prompt_caching'], overlap: usd('0') })
  })

  it('켠 실험이 없으면 다른 화면과 같은 실행 ID를 사용하고, 계산한 실험은 실행 ID에 반영한다', async () => {
    // Arrange
    const mix = await new BuildDeploymentMix(dependencies()).execute(syntheticScenario())
    if (!mix.ok) throw new Error('조합 계산 실패')

    // Act
    const [plain, pending, calculated, same] = await Promise.all([
      viewOf(undefined),
      viewOf({ contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '' } }),
      viewOf(CACHE_CHAT),
      viewOf({
        promptCaching: {
          enabled: true,
          workloadIds: ['chat'],
          readShare: '0.50',
          writeShare: '0.10',
        },
      }),
    ])

    // Assert
    expect(plain.record.runId).toBe(mix.value.record.runId)
    expect(pending.record.runId).toBe(mix.value.record.runId)
    expect(calculated.record.runId).not.toBe(mix.value.record.runId)
    expect(same.record.runId).toBe(calculated.record.runId)
  })

  it('실험 설정은 다른 화면의 실행 ID에 영향을 주지 않는다', async () => {
    // Act
    const [plain, withExperiments] = await Promise.all([
      new BuildDeploymentMix(dependencies()).execute(syntheticScenario()),
      new BuildDeploymentMix(dependencies()).execute({
        ...syntheticScenario(),
        experiments: CACHE_CHAT,
      }),
    ])

    // Assert
    if (!plain.ok || !withExperiments.ok) throw new Error('조합 계산 실패')
    expect(withExperiments.value.record.runId).toBe(plain.value.record.runId)
  })

  it('결과 금액을 표시 통화로 환산한다', async () => {
    // Act
    const [source, krw] = await Promise.all([
      viewOf({ ...CACHE_CHAT, ...BATCH_AGENT }),
      viewOf({ ...CACHE_CHAT, ...BATCH_AGENT }, syntheticScenario({ displayCurrency: 'KRW' })),
    ])

    // Assert
    expect(withoutRecord(krw)).toEqual(convertedToKrw(withoutRecord(source)))
  })

  it('기준 시나리오 입력이 잘못되면 다른 화면과 같이 INVALID_SCENARIO로 거부한다', async () => {
    // Act
    const result = await new RunOptimizationExperiments(dependencies()).execute(
      syntheticScenario({ periods: [{ periodId: 'Y1', employees: '-1' }] }),
    )

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
  })
})
